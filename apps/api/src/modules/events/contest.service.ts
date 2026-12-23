import { isDeepStrictEqual } from 'node:util'

import type { FastifyRequest } from 'fastify'
import { z } from 'zod'

import { db } from '../../db/client.js'
import type { ContestRound, Prisma } from '../../db/generated/client.js'
import { conflict, forbidden, notFound } from '../../lib/errors.js'
import { publicCode } from '../../lib/ids.js'
import { AUDIT_ACTIONS, audit, type AuditActionName, AuditCategory, AuditResult } from '../audit/service.js'
import { type AuthUser, currentUser, hasRole } from '../auth/rbac.js'
import { enqueueEmail } from '../email/service.js'
import { notify } from '../notices/notify.js'
import { CONTEST_TYPE, currentSigner } from './certificates.js'
import { finishedAllRounds, judgeAccount, rankContestants, releaseJudgeAccounts, standingSelect } from './contest.js'
import { readScores } from './contestScores.js'
import { phoneFor } from './registrations.service.js'
import { transitionDenied } from './service.js'

// Quản trị cuộc thi: thí sinh, điểm, giải, báo kết quả, cấp giấy. Phạm vi ban đã chặn ở route.

const NOT_A_CONTEST = 'Tụi mình không tìm thấy cuộc thi này.'
const DEFAULT_PRIZES = ['Nhất', 'Nhì', 'Ba']

const contestSelect = {
  id: true, title: true, status: true, startAt: true, location: true, eventType: true, qualifierStartAt: true, resultsPublishedAt: true,
} satisfies Prisma.EventSelect

async function findContest(client: Prisma.TransactionClient, id: string) {
  const event = await client.event.findUnique({ where: { id }, select: contestSelect })
  if (!event || event.eventType !== CONTEST_TYPE) throw notFound(NOT_A_CONTEST)
  return event
}

/** Khóa dòng cuộc thi để hai người sửa cùng lúc xếp hàng, rồi đọc lại. */
async function lockContest(tx: Prisma.TransactionClient, id: string) {
  await tx.$queryRaw`SELECT id FROM events WHERE id = ${id} FOR UPDATE`
  return findContest(tx, id)
}
type Contest = Awaited<ReturnType<typeof findContest>>

/** Điểm và giải chỉ sửa khi cuộc thi đã đăng; báo kết quả rồi thì chỉ Ban Chủ nhiệm sửa. */
async function assertCanScore(request: FastifyRequest, contest: Contest, action: AuditActionName) {
  if (contest.status === 'DRAFT') throw conflict('Cuộc thi này còn là bản nháp. Bạn công bố trước rồi nhập điểm nhé.')
  if (contest.status === 'CANCELLED') throw conflict('Cuộc thi này đã hủy nên không sửa điểm và giải được.')
  if (contest.status === 'ARCHIVED') throw conflict('Cuộc thi này đã lưu trữ nên không sửa điểm và giải được nữa.')
  if (!contest.resultsPublishedAt || hasRole(currentUser(request), 'BOARD')) return
  await transitionDenied(request, action, contest.id, 'Đã báo kết quả, quản lý ban không sửa được điểm và giải')
  throw forbidden('Kết quả đã báo rồi nên chỉ Ban Chủ nhiệm sửa được. Bạn nhắn Ban Chủ nhiệm giúp nhé.')
}

const log = (request: FastifyRequest, tx: Prisma.TransactionClient, action: AuditActionName, eventId: string, metadata: Record<string, unknown>) =>
  audit(request, { action, targetType: 'EVENT', targetId: eventId, category: AuditCategory.BUSINESS, result: AuditResult.SUCCESS, metadata }, tx)

const registered = (eventId: string) => ({ eventId, status: 'REGISTERED' as const })

// ─── THÍ SINH ───────────────────────────────────────────────────────────────

/** Thí sinh còn trong danh sách, bạn chưa có tài khoản máy chấm đứng trước. */
export async function listContestants(eventId: string, viewer: AuthUser) {
  await findContest(db, eventId)
  const rows = await db.eventRegistration.findMany({
    where: registered(eventId),
    orderBy: [{ registeredAt: 'desc' }, { id: 'desc' }],
    select: {
      id: true, userId: true, registeredAt: true, judgeAccount: true, notForPrize: true, noPhoto: true,
      guestFullName: true, guestEmail: true, guestStudentId: true, guestPhone: true, guestCohort: true, guestFaculty: true, guestSchool: true,
      user: { select: { fullName: true, email: true, studentId: true, cohort: true, faculty: true, phoneNumber: true, showZalo: true, departmentId: true, avatarUrl: true } },
    },
  })
  const consents = await db.consentRecord.findMany({
    where: {
      purpose: 'EVENT_MEDIA', targetType: null, revokedAt: null,
      OR: [
        { subjectType: 'EVENT_REGISTRATION', subjectId: { in: rows.map(({ id }) => id) } },
        { subjectType: 'USER', subjectId: { in: rows.flatMap(({ userId }) => userId ?? []) } },
      ],
    },
    select: { subjectId: true },
  })
  const allowed = new Set(consents.map(({ subjectId }) => subjectId))
  const items = rows.map((row) => ({
    id: row.id,
    isMember: row.userId !== null,
    fullName: row.user?.fullName ?? row.guestFullName ?? 'Khách',
    avatarUrl: row.user?.avatarUrl ?? null,
    email: row.user ? row.user.email : row.guestEmail,
    phone: phoneFor(viewer, row),
    studentId: row.user ? row.user.studentId : row.guestStudentId,
    cohort: row.user ? row.user.cohort : row.guestCohort,
    faculty: row.user ? row.user.faculty : row.guestFaculty,
    school: row.guestSchool,
    registeredAt: row.registeredAt,
    judgeAccount: row.judgeAccount,
    notForPrize: row.notForPrize,
    allowsPhoto: !row.noPhoto && allowed.has(row.userId ?? row.id),
  }))
  return { items: items.sort((a, b) => Number(a.judgeAccount !== null) - Number(b.judgeAccount !== null)) }
}

const accountsSchema = z.strictObject({
  items: z.array(z.strictObject({ registrationId: z.string().min(1), judgeAccount })).min(1, 'Bạn điền ít nhất một tài khoản nhé.').max(500),
})

/** Điền tài khoản cho một hoặc nhiều bạn cùng lúc. Trùng thì báo ngay ở dòng của bạn đó và không lưu dòng nào. */
export async function saveJudgeAccounts(request: FastifyRequest, eventId: string, rawBody: unknown) {
  const { items } = accountsSchema.parse(rawBody)
  const ids = items.map(({ registrationId }) => registrationId)
  await db.$transaction(async (tx) => {
    const contest = await lockContest(tx, eventId)
    if (contest.status === 'ARCHIVED') throw conflict('Cuộc thi này đã lưu trữ nên không sửa tài khoản được nữa.')
    const people = await tx.eventRegistration.findMany({ where: registered(eventId), select: { id: true, judgeAccount: true, guestFullName: true, user: { select: { fullName: true } } } })
    const known = new Set(people.map(({ id }) => id))
    if (ids.some((id) => !known.has(id))) throw notFound('Có bạn không còn trong danh sách thi. Bạn tải lại trang giúp nhé.')

    const owner = new Map(people.filter(({ id, judgeAccount: account }) => account && !ids.includes(id)).map((person) => [person.judgeAccount!, person.user?.fullName ?? person.guestFullName ?? 'một bạn khác']))
    const taken = new Map<string, true>()
    const issues = items.flatMap(({ judgeAccount: account }, index) => {
      if (!account) return []
      const message = owner.has(account) ? `Tài khoản này đang là của ${owner.get(account)}.` : taken.has(account) ? 'Tài khoản này bạn vừa điền cho người khác rồi.' : null
      taken.set(account, true)
      return message ? [{ code: 'custom' as const, path: ['items', index, 'judgeAccount'], message, input: undefined }] : []
    })
    if (issues.length > 0) throw new z.ZodError(issues)

    await releaseJudgeAccounts(tx, eventId, [...taken.keys()])
    // Bỏ trống trước rồi mới ghi, để hai bạn đổi tài khoản cho nhau không vướng ràng buộc trùng.
    await tx.eventRegistration.updateMany({ where: { id: { in: ids } }, data: { judgeAccount: null } })
    for (const { registrationId, judgeAccount: account } of items) {
      if (account) await tx.eventRegistration.update({ where: { id: registrationId }, data: { judgeAccount: account } })
    }
    await log(request, tx, AUDIT_ACTIONS.CONTEST_ACCOUNT, eventId, { count: items.length })
  })
  return listContestants(eventId, currentUser(request))
}

const contestantSchema = z.strictObject({ notForPrize: z.boolean() })

/** Khách mời không xét giải: vẫn thi, vẫn có điểm; đang giữ giải thì bỏ khỏi giải. */
export async function updateContestant(request: FastifyRequest, eventId: string, registrationId: string, rawBody: unknown) {
  const { notForPrize } = contestantSchema.parse(rawBody)
  await db.$transaction(async (tx) => {
    const contest = await lockContest(tx, eventId)
    await assertCanScore(request, contest, AUDIT_ACTIONS.CONTEST_PRIZE)
    const { count } = await tx.eventRegistration.updateMany({ where: { id: registrationId, ...registered(eventId) }, data: { notForPrize, ...(notForPrize ? { prizeId: null } : {}) } })
    if (count === 0) throw notFound('Bạn này không còn trong danh sách thi.')
    await log(request, tx, AUDIT_ACTIONS.CONTEST_PRIZE, eventId, { registrationId, notForPrize })
  })
  return { id: registrationId, notForPrize }
}

// ─── ĐIỂM ───────────────────────────────────────────────────────────────────

/** Bảng xếp hạng, giải và những việc còn lại sau cuộc thi. */
export async function getResults(eventId: string) {
  const contest = await findContest(db, eventId)
  const [people, savedPrizes, issuedCount] = await Promise.all([
    db.eventRegistration.findMany({
      where: registered(eventId),
      orderBy: { registeredAt: 'asc' },
      select: { ...standingSelect, prizeId: true, guestFullName: true, guestStudentId: true, guestCohort: true, guestSchool: true, user: { select: { fullName: true, studentId: true, cohort: true } } },
    }),
    db.eventPrize.findMany({ where: { eventId }, orderBy: [{ order: 'asc' }, { id: 'asc' }], select: { id: true, name: true, quantity: true, archivedAt: true } }),
    db.certificate.count({ where: { kind: 'CONTEST', revokedAt: null, registration: { eventId } } }),
  ])
  const hasQualifier = contest.qualifierStartAt !== null
  const standings = rankContestants(people)
  const finished = standings.filter((row) => finishedAllRounds(row, hasQualifier))
  return {
    hasQualifier,
    scoredRounds: (['QUALIFIER', 'FINAL'] as const).filter((round) => people.some(({ scores }) => scores.some((score) => score.round === round))),
    contestantCount: people.length,
    publishedAt: contest.resultsPublishedAt,
    papers: { prizes: finished.filter(({ prizeId }) => prizeId).length, participation: finished.filter(({ prizeId }) => !prizeId).length, issued: issuedCount },
    // Chưa ai đặt giải thì gợi ý ba giải quen thuộc; ba dòng này chỉ được lưu khi nhập điểm lần đầu.
    prizes: savedPrizes.length > 0 ? savedPrizes.filter(({ archivedAt }) => !archivedAt).map(({ id, name, quantity }) => ({ id, name, quantity })) : DEFAULT_PRIZES.map((name) => ({ id: null, name, quantity: 1 })),
    standings: standings.map((row) => ({
      id: row.id,
      fullName: row.user?.fullName ?? row.guestFullName ?? 'Khách',
      studentId: row.user ? row.user.studentId : row.guestStudentId,
      cohort: row.user ? row.user.cohort : row.guestCohort,
      school: row.guestSchool,
      notForPrize: row.notForPrize,
      prizeId: row.prizeId,
      qualifier: row.qualifier,
      final: row.final,
      points: row.points,
      seconds: row.seconds,
      rank: row.rank,
    })),
  }
}

const inspectSchema = z.strictObject({ text: z.string().max(500_000, 'Tệp này lớn quá. Bạn chia ra giúp tụi mình nhé.').refine((value) => value.trim() !== '', 'Bạn chọn tệp hoặc dán bảng điểm vào nhé.') })

/** Đọc thử tệp điểm và ghép với thí sinh theo tài khoản, chưa lưu gì. */
export async function inspectScores(eventId: string, rawBody: unknown) {
  await findContest(db, eventId)
  const lines = readScores(inspectSchema.parse(rawBody).text)
  const people = await db.eventRegistration.findMany({ where: { ...registered(eventId), judgeAccount: { not: null } }, select: { id: true, judgeAccount: true } })
  const byAccount = new Map(people.map(({ id, judgeAccount: account }) => [account!, id]))
  return { rows: lines.map((line) => ({ ...line, registrationId: line.problem ? null : (byAccount.get(line.account.toLowerCase()) ?? null) })) }
}

const roundSchema = z.enum(['QUALIFIER', 'FINAL'], 'Bạn chọn vòng Sơ loại hoặc Chung kết nhé.')
const scoresSchema = z.strictObject({
  rows: z
    .array(z.strictObject({ registrationId: z.string().min(1), points: z.number().int().min(0).max(9_999_999), seconds: z.number().int().min(0).max(3_600_000) }))
    .min(1, 'Bảng điểm chưa có dòng nào khớp với thí sinh.')
    .max(1000),
})

/** Ghi điểm của một vòng, thay toàn bộ điểm vòng đó. Bạn nào không còn điểm nào thì cũng không giữ giải. */
export async function saveScores(request: FastifyRequest, eventId: string, rawRound: unknown, rawBody: unknown) {
  const round: ContestRound = roundSchema.parse(String(rawRound).toUpperCase())
  const { rows } = scoresSchema.parse(rawBody)
  const ids = rows.map(({ registrationId }) => registrationId)
  if (new Set(ids).size !== ids.length) throw new z.ZodError([{ code: 'custom', path: ['rows'], message: 'Có bạn được ghép với hai dòng điểm. Bạn xem lại giúp nhé.', input: undefined }])

  await db.$transaction(async (tx) => {
    const contest = await lockContest(tx, eventId)
    await assertCanScore(request, contest, AUDIT_ACTIONS.CONTEST_SCORE)
    const roundStart = round === 'FINAL' ? contest.startAt : contest.qualifierStartAt
    if (!roundStart) throw conflict('Cuộc thi này không có vòng sơ loại. Bạn chọn vòng Chung kết nhé.')
    if (roundStart > new Date()) throw conflict('Vòng này chưa diễn ra nên chưa nhập điểm được.')
    const known = await tx.eventRegistration.count({ where: { id: { in: ids }, ...registered(eventId) } })
    if (known !== ids.length) throw notFound('Có bạn không còn trong danh sách thi. Bạn tải lại trang giúp nhé.')

    const { count: replaced } = await tx.contestScore.deleteMany({ where: { round, registration: { eventId } } })
    await tx.contestScore.createMany({ data: rows.map((row) => ({ ...row, round })) })
    await tx.eventRegistration.updateMany({ where: { eventId, prizeId: { not: null }, scores: { none: {} } }, data: { prizeId: null } })
    if ((await tx.eventPrize.count({ where: { eventId } })) === 0) {
      await tx.eventPrize.createMany({ data: DEFAULT_PRIZES.map((name, order) => ({ eventId, name, order })) })
    }
    await log(request, tx, AUDIT_ACTIONS.CONTEST_SCORE, eventId, { round, count: rows.length, replaced })
  })
  return getResults(eventId)
}

// ─── GIẢI ───────────────────────────────────────────────────────────────────

const prizeName = z
  .string('Bạn đặt tên giải giúp tụi mình nhé.')
  .trim()
  .transform((value) => value.replace(/^giải\s+/i, ''))
  .pipe(z.string().min(1, 'Bạn đặt tên giải giúp tụi mình nhé.').max(40, 'Tên giải dài tối đa 40 ký tự.'))
const prizeQuantity = z.number('Bạn nhập một con số nhé.').int('Bạn nhập số nguyên nhé.').min(1, 'Ít nhất là 1 giải.').max(50, 'Nhiều nhất là 50 giải.')
const prizeCreateSchema = z.strictObject({ name: prizeName, quantity: prizeQuantity.default(1) })
const prizeUpdateSchema = z.strictObject({ name: prizeName.optional(), quantity: prizeQuantity.optional(), archived: z.literal(true).optional() })

async function assertFreeName(tx: Prisma.TransactionClient, eventId: string, name: string, exceptId?: string) {
  const same = await tx.eventPrize.count({ where: { eventId, archivedAt: null, name: { equals: name, mode: 'insensitive' }, ...(exceptId ? { id: { not: exceptId } } : {}) } })
  if (same > 0) throw conflict('Cuộc thi này đã có giải tên này rồi.', { field: 'name' })
}

export async function createPrize(request: FastifyRequest, eventId: string, rawBody: unknown) {
  const input = prizeCreateSchema.parse(rawBody)
  await db.$transaction(async (tx) => {
    const contest = await lockContest(tx, eventId)
    await assertCanScore(request, contest, AUDIT_ACTIONS.CONTEST_PRIZE)
    // Ba giải gợi ý đang hiện trên màn cũng được lưu, để thêm giải không làm mất chúng.
    if ((await tx.eventPrize.count({ where: { eventId } })) === 0) await tx.eventPrize.createMany({ data: DEFAULT_PRIZES.map((name, order) => ({ eventId, name, order })) })
    await assertFreeName(tx, eventId, input.name)
    const last = await tx.eventPrize.aggregate({ where: { eventId }, _max: { order: true } })
    const prize = await tx.eventPrize.create({ data: { eventId, ...input, order: (last._max.order ?? -1) + 1 }, select: { id: true } })
    await log(request, tx, AUDIT_ACTIONS.CONTEST_PRIZE, eventId, { prizeId: prize.id, ...input })
  })
  return getResults(eventId)
}

async function findPrize(tx: Prisma.TransactionClient, eventId: string, prizeId: string) {
  const prize = await tx.eventPrize.findFirst({ where: { id: prizeId, eventId, archivedAt: null }, select: { id: true, quantity: true, _count: { select: { winners: { where: { status: 'REGISTERED' } } } } } })
  if (!prize) throw notFound('Giải này không còn nữa. Bạn tải lại trang giúp nhé.')
  return prize
}

/** Đổi tên, số lượng, hoặc bỏ giải. */
export async function updatePrize(request: FastifyRequest, eventId: string, prizeId: string, rawBody: unknown) {
  const { archived, name, quantity } = prizeUpdateSchema.parse(rawBody)
  await db.$transaction(async (tx) => {
    const contest = await lockContest(tx, eventId)
    await assertCanScore(request, contest, AUDIT_ACTIONS.CONTEST_PRIZE)
    const prize = await findPrize(tx, eventId, prizeId)
    if (archived && prize._count.winners > 0) throw conflict('Giải này đang có người đạt. Bạn bỏ chọn trước rồi mới bỏ giải nhé.')
    if (quantity !== undefined && quantity < prize._count.winners) throw conflict(`Giải này đang có ${prize._count.winners} bạn đạt. Bạn bỏ bớt người trước nhé.`, { field: 'quantity' })
    if (name) await assertFreeName(tx, eventId, name, prizeId)
    await tx.eventPrize.update({ where: { id: prizeId }, data: { ...(name ? { name } : {}), ...(quantity ? { quantity } : {}), ...(archived ? { archivedAt: new Date() } : {}) } })
    await log(request, tx, AUDIT_ACTIONS.CONTEST_PRIZE, eventId, { prizeId, ...(name ? { name } : {}), ...(quantity ? { quantity } : {}), ...(archived ? { archived } : {}) })
  })
  return getResults(eventId)
}

const winnersSchema = z.strictObject({ registrationIds: z.array(z.string().min(1)).max(50).transform((ids) => [...new Set(ids)]) })

/** Chọn người đạt một giải, thay danh sách cũ của giải đó. Mỗi bạn tối đa một giải. */
export async function setWinners(request: FastifyRequest, eventId: string, prizeId: string, rawBody: unknown) {
  const { registrationIds: ids } = winnersSchema.parse(rawBody)
  await db.$transaction(async (tx) => {
    const contest = await lockContest(tx, eventId)
    await assertCanScore(request, contest, AUDIT_ACTIONS.CONTEST_PRIZE)
    const prize = await findPrize(tx, eventId, prizeId)
    if (ids.length > prize.quantity) {
      throw new z.ZodError([{ code: 'custom', path: ['registrationIds'], message: `Giải này chỉ có ${prize.quantity} suất. Bạn bỏ bớt người nhé.`, input: undefined }])
    }
    const people = await tx.eventRegistration.findMany({ where: { id: { in: ids }, ...registered(eventId) }, select: { notForPrize: true, prizeId: true, _count: { select: { scores: true } } } })
    if (people.length !== ids.length) throw notFound('Có bạn không còn trong danh sách thi. Bạn tải lại trang giúp nhé.')
    if (people.some((person) => person.notForPrize)) throw conflict('Khách không xét giải nên không chọn được.')
    if (people.some((person) => person._count.scores === 0)) throw conflict('Có bạn chưa có điểm nên chưa chọn được.')
    if (people.some((person) => person.prizeId && person.prizeId !== prizeId)) throw conflict('Có bạn vừa được chọn cho giải khác. Bạn tải lại trang giúp nhé.')
    await tx.eventRegistration.updateMany({ where: { eventId, prizeId, id: { notIn: ids } }, data: { prizeId: null } })
    await tx.eventRegistration.updateMany({ where: { id: { in: ids } }, data: { prizeId } })
    await log(request, tx, AUDIT_ACTIONS.CONTEST_PRIZE, eventId, { prizeId, winners: ids })
  })
  return getResults(eventId)
}

// ─── BÁO KẾT QUẢ VÀ CẤP GIẤY ────────────────────────────────────────────────

async function assertBoard(request: FastifyRequest, action: AuditActionName, eventId: string, message: string) {
  if (hasRole(currentUser(request), 'BOARD')) return
  await transitionDenied(request, action, eventId, 'Chỉ Ban Chủ nhiệm làm được việc này')
  throw forbidden(message)
}

const assertFinalScored = async (tx: Prisma.TransactionClient, eventId: string, message: string) => {
  if ((await tx.contestScore.count({ where: { round: 'FINAL', registration: registered(eventId) } })) === 0) throw conflict(message)
}

/** Đưa kết quả lên trang cuộc thi và trang xem điểm của từng bạn. Chỉ Ban Chủ nhiệm, một lần. */
export async function publishResults(request: FastifyRequest, eventId: string) {
  await assertBoard(request, AUDIT_ACTIONS.CONTEST_PUBLISH, eventId, 'Chỉ Ban Chủ nhiệm báo được kết quả. Bạn nhắn Ban Chủ nhiệm giúp nhé.')
  await db.$transaction(async (tx) => {
    const contest = await lockContest(tx, eventId)
    if (contest.resultsPublishedAt) throw conflict('Kết quả cuộc thi này đã được báo rồi.')
    await assertCanScore(request, contest, AUDIT_ACTIONS.CONTEST_PUBLISH)
    await assertFinalScored(tx, eventId, 'Vòng chung kết chưa có điểm nên chưa báo kết quả được.')
    const winners = await tx.eventRegistration.count({ where: { ...registered(eventId), prizeId: { not: null } } })
    if (winners === 0) throw conflict('Chưa có bạn nào được chọn giải. Bạn chọn giải trước rồi báo kết quả nhé.')
    await tx.event.update({ where: { id: eventId }, data: { resultsPublishedAt: new Date() } })
    await log(request, tx, AUDIT_ACTIONS.CONTEST_PUBLISH, eventId, { winners })
  })
  return getResults(eventId)
}

/**
 * Cấp giấy cho bạn thi đủ các vòng, sau khi đã báo kết quả: bạn đạt giải in tên giải, bạn khác in Thí sinh. Bấm lại chỉ cấp phần còn thiếu hoặc vừa
 * đổi giải, giữ mã cũ; ai không còn đủ điều kiện thì thu hồi. Thành viên thấy ở chuông và Hành trình, khách nhận email.
 */
export async function issueContestCertificates(request: FastifyRequest, eventId: string) {
  await assertBoard(request, AUDIT_ACTIONS.CONTEST_CERTIFICATE, eventId, 'Chỉ Ban Chủ nhiệm cấp được giấy. Bạn nhắn Ban Chủ nhiệm giúp nhé.')
  const issued = await db.$transaction(async (tx) => {
    const contest = await lockContest(tx, eventId)
    await assertCanScore(request, contest, AUDIT_ACTIONS.CONTEST_CERTIFICATE)
    if (!contest.resultsPublishedAt) throw conflict('Cuộc thi chưa báo kết quả. Bạn báo kết quả trước rồi cấp giấy nhé.')
    const people = await tx.eventRegistration.findMany({
      where: { eventId },
      select: {
        ...standingSelect, status: true, guestFullName: true, guestEmail: true,
        user: { select: { fullName: true } },
        prize: { select: { name: true } },
        certificates: { where: { kind: 'CONTEST' }, select: { id: true, recipientName: true, roleLabel: true, content: true, revokedAt: true } },
      },
    })
    const due = rankContestants(people.filter(({ status }) => status === 'REGISTERED')).filter((row) => finishedAllRounds(row, contest.qualifierStartAt !== null))
    const dueIds = new Set(due.map(({ id }) => id))
    const now = new Date()
    const { count: revoked } = await tx.certificate.updateMany({
      where: { kind: 'CONTEST', revokedAt: null, registration: { eventId }, registrationId: { notIn: [...dueIds] } },
      data: { revokedAt: now },
    })

    const signerName = await currentSigner(tx)
    const content = { eventTitle: contest.title, startAt: contest.startAt.toISOString(), location: contest.location ?? 'Online' }
    let count = 0
    for (const row of due) {
      const old = row.certificates[0]
      const printed = { recipientName: row.user?.fullName ?? row.guestFullName ?? 'Khách', roleLabel: row.prize ? `Giải ${row.prize.name}` : 'Thí sinh', content }
      if (old && !old.revokedAt && isDeepStrictEqual({ recipientName: old.recipientName, roleLabel: old.roleLabel, content: old.content }, printed)) continue
      const data = { ...printed, signerName, issuedAt: now, issuedById: currentUser(request).id, revokedAt: null }
      const { id } = old
        ? await tx.certificate.update({ where: { id: old.id }, data, select: { id: true } })
        : await tx.certificate.create({ data: { ...data, code: publicCode(), kind: 'CONTEST', userId: row.userId, registrationId: row.id }, select: { id: true } })
      if (row.userId) await notify(tx, { type: 'CERTIFICATE_READY', refId: id, userIds: [row.userId] })
      else if (row.guestEmail) await enqueueEmail(tx, { type: 'CONTEST_CERTIFICATE', to: row.guestEmail, refType: 'EVENT_REGISTRATION', refId: row.id })
      count += 1
    }
    await log(request, tx, AUDIT_ACTIONS.CONTEST_CERTIFICATE, eventId, { count, revoked })
    return count
  }, { timeout: 30_000 })
  return { issued, results: await getResults(eventId) }
}
