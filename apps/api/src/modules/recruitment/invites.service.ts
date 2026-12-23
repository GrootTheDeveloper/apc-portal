import { createHash, randomBytes } from 'node:crypto'
import type { FastifyRequest } from 'fastify'
import { z } from 'zod'

import { db } from '../../db/client.js'
import type { Prisma } from '../../db/generated/client.js'
import { conflict, notFound } from '../../lib/errors.js'
import { AUDIT_ACTIONS, audit, AuditCategory, AuditResult } from '../audit/service.js'
import { type AuthUser, canAccessDepartment, departmentScope } from '../auth/rbac.js'
import { applicationScope, seesWholeRound } from './scope.js'
import { InviteSchema, InviteTokenSchema } from './validation.js'

type Tx = Prisma.TransactionClient

const DEAD_LINK = 'Link mời này không còn dùng được. Nếu bạn đã gửi đơn rồi, bạn xem lại ở mục Xem lại đơn, vé nhé.'

/** Link gốc chỉ trả về một lần lúc tạo, trong database chỉ có băm. */
const hashToken = (token: string) => createHash('sha256').update(token).digest('hex')

/** Lời mời còn chờ bạn ấy điền đơn. */
const waiting = () => ({ applicationId: null, expiresAt: { gt: new Date() } }) satisfies Prisma.RecruitmentInviteWhereInput

/** Người thấy cả đợt thì thấy mọi lời mời, trưởng ban chỉ thấy lời mời vào ban mình. */
async function inviteScope(user: AuthUser): Promise<Prisma.RecruitmentInviteWhereInput> {
  return seesWholeRound(await applicationScope(user)) ? {} : departmentScope(user)
}

const inviteSelect = {
  id: true,
  fullName: true,
  phoneNumber: true,
  department: { select: { id: true, name: true, code: true } },
  createdBy: { select: { id: true, fullName: true } },
  createdAt: true,
} satisfies Prisma.RecruitmentInviteSelect

/** Các bạn đã được mời mà chưa điền đơn, trong phạm vi người xem. */
export async function listInvites(user: AuthUser, roundId: string) {
  const items = await db.recruitmentInvite.findMany({
    where: { recruitmentRoundId: roundId, recruitmentRound: { status: 'OPEN' }, ...waiting(), AND: await inviteScope(user) },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    take: 200,
    select: inviteSelect,
  })
  return { items }
}

/**
 * Mời thẳng một bạn vào phỏng vấn (REC-22). Mời lại cùng số Zalo khi bạn ấy chưa điền đơn thì đổi link trên lời mời cũ, link
 * cũ hết dùng được. `token` chỉ có trong phản hồi này.
 */
export async function createInvite(request: FastifyRequest, user: AuthUser, roundId: string, rawBody: unknown) {
  const { fullName, phoneNumber, departmentId } = InviteSchema.parse(rawBody)
  const scope = await applicationScope(user)
  const wholeRound = seesWholeRound(scope)
  const round = await db.recruitmentRound.findUnique({
    where: { id: roundId },
    select: { status: true, opensAt: true, closesAt: true, allowUndecided: true, departments: { select: { id: true } } },
  })
  if (!round || (!wholeRound && departmentId !== null && !canAccessDepartment(user, departmentId))) throw notFound()
  const inRound = departmentId === null ? wholeRound && round.allowUndecided : round.departments.some(({ id }) => id === departmentId)
  if (!inRound) throw new z.ZodError([{ code: 'custom', path: ['departmentId'], message: 'Bạn chọn một ban đang tuyển trong đợt này nhé.', input: departmentId }])
  const now = new Date()
  if (round.status !== 'OPEN' || now < round.opensAt || now > round.closesAt) throw conflict('Đợt này hiện không nhận đơn nên link mời chưa dùng được. Bạn mở nhận đơn trước rồi mời nhé.')

  const token = randomBytes(16).toString('base64url')
  const invite = await db.$transaction(async (tx) => {
    // Bấm hai lần liền nhau thì lượt sau thấy lời mời của lượt trước, không ra hai lời mời.
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`recruitment-invite:${roundId}:${phoneNumber}`}))`
    const applied = await tx.membershipApplication.findFirst({
      where: { recruitmentRoundId: roundId, phoneNumber, status: { not: 'WITHDRAWN' }, AND: scope },
      select: { applicantName: true },
    })
    if (applied) throw conflict(`Số Zalo này đã có đơn trong đợt, của ${applied.applicantName}. Bạn hẹn phỏng vấn ngay trên đơn đó nhé.`, { field: 'phoneNumber' })

    const current = await tx.recruitmentInvite.findFirst({ where: { recruitmentRoundId: roundId, phoneNumber, ...waiting(), AND: await inviteScope(user) }, select: { id: true } })
    const data = { fullName, departmentId, tokenHash: hashToken(token), expiresAt: round.closesAt }
    const saved = current
      ? await tx.recruitmentInvite.update({ where: { id: current.id }, data, select: inviteSelect })
      : await tx.recruitmentInvite.create({ data: { ...data, phoneNumber, recruitmentRoundId: roundId, createdById: user.id }, select: inviteSelect })
    await audit(
      request,
      {
        action: AUDIT_ACTIONS.RECRUITMENT_INVITE,
        category: AuditCategory.BUSINESS,
        result: AuditResult.SUCCESS,
        targetType: 'RECRUITMENT_INVITE',
        targetId: saved.id,
        metadata: { roundId, departmentId, renewed: !!current },
      },
      tx,
    )
    return saved
  })
  return { invite, token }
}

/** Bỏ lời mời chưa dùng, ví dụ nhập nhầm số: link hết hiệu lực ngay. */
export async function cancelInvite(request: FastifyRequest, user: AuthUser, roundId: string, inviteId: string) {
  const scope = await inviteScope(user)
  await db.$transaction(async (tx) => {
    const invite = await tx.recruitmentInvite.findFirst({ where: { id: inviteId, recruitmentRoundId: roundId, AND: scope }, select: { id: true } })
    if (!invite) throw notFound()
    const { count } = await tx.recruitmentInvite.updateMany({ where: { id: invite.id, ...waiting() }, data: { expiresAt: new Date() } })
    if (count === 0) throw conflict('Bạn ấy vừa gửi đơn, hoặc lời mời đã được bỏ rồi. Bạn tải lại để xem bản mới nhé.')
    await audit(
      request,
      { action: AUDIT_ACTIONS.RECRUITMENT_INVITE_CANCEL, category: AuditCategory.BUSINESS, result: AuditResult.SUCCESS, targetType: 'RECRUITMENT_INVITE', targetId: invite.id, metadata: { roundId } },
      tx,
    )
  })
  return { ok: true }
}

/** Người nhận mở link: phần đã biết để điền sẵn vào đơn. Link hết hạn, đã dùng hay không có thật đều một câu. */
export async function openInvite(rawBody: unknown) {
  const { token } = z.object({ token: z.string().max(200) }).parse(rawBody)
  const invite = await db.recruitmentInvite.findFirst({
    where: { tokenHash: hashToken(token), recruitmentRound: { status: 'OPEN' }, ...waiting() },
    select: { fullName: true, phoneNumber: true, department: { select: { id: true, name: true } } },
  })
  if (!invite) throw notFound(DEAD_LINK)
  return invite
}

/** Lời mời còn dùng được khi gửi đơn, giữ khóa tới hết giao dịch để một link chỉ ra một đơn được mời. */
export async function lockInvite(tx: Tx, roundId: string, token: string | undefined) {
  if (!token || !InviteTokenSchema.safeParse(token).success) return null
  const tokenHash = hashToken(token)
  await tx.$queryRaw`SELECT id FROM "recruitment_invites" WHERE "tokenHash" = ${tokenHash} FOR UPDATE`
  return tx.recruitmentInvite.findFirst({ where: { tokenHash, recruitmentRoundId: roundId, ...waiting() }, select: { id: true, departmentId: true, createdById: true } })
}
