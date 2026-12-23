import type { FastifyBaseLogger } from 'fastify'
import { z } from 'zod'

import { db } from '../../db/client.js'
import type { MemberStatus, MemberStatusAction, Prisma } from '../../db/generated/client.js'
import { schoolYearOf } from '../../lib/clubYear.js'
import { conflict, forbidden, notFound } from '../../lib/errors.js'
import { startOfVnDay, vnDay } from '../../lib/vnTime.js'
import { assertPrivilegedMinimum, lockPrivilegedRoles } from '../accounts/privileged.js'
import { deactivateAccount, endAccess } from '../accounts/service.js'
import { AUDIT_ACTIONS, audit, AuditCategory, AuditResult } from '../audit/service.js'
import { fieldError } from '../auth/password-policy.js'
import { recordConsent, revokeConsent } from '../consent/service.js'
import { applyWebLevel, lockUser, webConsents } from '../privacy/consents.service.js'
import { shiftYears } from '../retention/service.js'
import { currentYear } from '../years/clubYears.js'
import { handOver, type HandoverActor } from './handover.js'

// Tạm nghỉ, nghỉ thêm, đi lại, ra trường, rời CLB, xóa tư cách. Mỗi lần đổi là một dòng `member_status_changes`; ngày còn ở
// tương lai thì `appliedAt` trống và tác vụ `member-status` thực hiện khi tới ngày.

type Tx = Prisma.TransactionClient
type Options = { enforcePrivilegedMinimum: boolean; now?: Date }

/** Một lần nghỉ dài nhất một học kỳ. */
const MAX_PAUSE_MONTHS = 6
/** Hẹn trước, hoặc ghi lùi, xa nhất từng này. */
const MAX_SHIFT_MONTHS = 6

const day = z.iso.date({ error: 'Bạn chọn ngày giúp nhé.' })
const note = z.string().trim().max(500, 'Ghi chú dài tối đa 500 ký tự.').default('')
const base = { updatedAt: z.iso.datetime({ error: 'Tụi mình chưa rõ bạn đang sửa bản nào. Bạn tải lại trang rồi thử lại nhé.' }) }
const handover = z.record(z.string().max(80), z.string().min(1).max(80)).default({})
const reasonError = { error: 'Bạn chọn một lý do giúp nhé.' }

const statusSchema = z.discriminatedUnion('action', [
  z.strictObject({ ...base, action: z.literal('PAUSE'), reasonKind: z.enum(['BUSY', 'INTERNSHIP', 'HEALTH', 'OTHER'], reasonError), note, effectiveOn: day, returnOn: day }),
  z.strictObject({ ...base, action: z.literal('EXTEND'), returnOn: day }),
  z.strictObject({ ...base, action: z.literal('RESUME') }),
  z.strictObject({
    ...base,
    action: z.literal('GRADUATE'),
    effectiveOn: day,
    handover,
    publicProfile: z.enum(['KEEP', 'REMOVE', 'NOT_ASKED']).default('NOT_ASKED'),
    keepContact: z.enum(['YES', 'NO', 'NOT_ASKED']).default('NOT_ASKED'),
  }),
  z.strictObject({
    ...base,
    action: z.literal('LEAVE'),
    reasonKind: z.enum(['BUSY', 'TRANSFER', 'NOT_FIT', 'OTHER'], reasonError),
    note,
    handover,
    publicProfile: z.enum(['KEEP', 'REMOVE']).default('REMOVE'),
  }),
  z.strictObject({
    ...base,
    action: z.literal('EXPEL'),
    note: z.string({ error: 'Bạn ghi lý do giúp nhé.' }).trim().min(10, 'Bạn ghi rõ hơn giúp nhé, ít nhất 10 ký tự.').max(500, 'Lý do dài tối đa 500 ký tự.'),
    handover,
  }),
])

/** Phần của hộp Ra trường, Rời CLB cần nhớ tới ngày thực hiện. */
const planSchema = z.object({
  to: handover,
  publicProfile: z.enum(['KEEP', 'REMOVE', 'NOT_ASKED']),
  keepContact: z.enum(['YES', 'NO', 'NOT_ASKED']),
})
type Plan = z.infer<typeof planSchema>

const STEPS: Record<MemberStatusAction, { from: readonly MemberStatus[]; to: MemberStatus; wrong: string }> = {
  PAUSE: { from: ['ACTIVE'], to: 'PAUSED', wrong: 'Chỉ bạn đang hoạt động mới chuyển tạm nghỉ được.' },
  EXTEND: { from: ['PAUSED'], to: 'PAUSED', wrong: 'Bạn này không còn tạm nghỉ nên không nghỉ thêm được.' },
  RESUME: { from: ['PAUSED'], to: 'ACTIVE', wrong: 'Bạn này không còn tạm nghỉ nên không cần chuyển lại nữa.' },
  GRADUATE: { from: ['ACTIVE', 'PAUSED'], to: 'ALUMNI', wrong: 'Bạn này đã ra trường hoặc đã rời CLB rồi. Bạn tải lại trang để xem hồ sơ mới nhất nhé.' },
  LEAVE: { from: ['ACTIVE', 'PAUSED'], to: 'LEFT', wrong: 'Bạn này đã ra trường hoặc đã rời CLB rồi. Bạn tải lại trang để xem hồ sơ mới nhất nhé.' },
  EXPEL: { from: ['ACTIVE', 'PAUSED'], to: 'LEFT', wrong: 'Bạn này đã ra trường hoặc đã rời CLB rồi. Bạn tải lại trang để xem hồ sơ mới nhất nhé.' },
}
/** Lý do ghi ở vai và nhật ký: chỉ tên việc, không chép lời kể hay chuyện sức khỏe. */
const REASON = { GRADUATE: 'Ra trường', LEAVE: 'Rời CLB', EXPEL: 'Ban Chủ nhiệm xóa tư cách thành viên' } as const
const isLast = (action: MemberStatusAction): action is keyof typeof REASON => action in REASON

/** Cùng ngày của tháng cách `months` tháng; tháng ngắn hơn thì lấy ngày cuối tháng. */
function addMonths(value: string, months: number): string {
  const [year, month, date] = value.split('-').map(Number) as [number, number, number]
  const last = new Date(Date.UTC(year, month + months, 0)).getUTCDate()
  return new Date(Date.UTC(year, month - 1 + months, Math.min(date, last))).toISOString().slice(0, 10)
}
const shortDate = (value: string) => value.split('-').reverse().join('/')

/** Ngày bắt đầu: trong tầm cho phép, và sau lần đổi gần nhất để lịch sử không bị đảo. Trùng ngày với lần đó thì tính từ bây giờ. */
function startingAt(effectiveOn: string, last: Date | undefined, now: Date) {
  const today = vnDay(now)
  if (effectiveOn > addMonths(today, MAX_SHIFT_MONTHS) || effectiveOn < addMonths(today, -MAX_SHIFT_MONTHS)) {
    throw fieldError('effectiveOn', `Bạn chọn một ngày cách hôm nay không quá ${MAX_SHIFT_MONTHS} tháng nhé.`)
  }
  const at = startOfVnDay(effectiveOn)
  if (!last || at > last) return at
  if (effectiveOn === vnDay(last)) return effectiveOn === today ? now : new Date(last.getTime() + 1)
  throw fieldError('effectiveOn', `Bạn ấy vừa đổi tình trạng ngày ${shortDate(vnDay(last))}, bạn chọn từ ngày đó trở đi nhé.`)
}

function assertReturn(returnOn: string, from: string) {
  if (returnOn <= from) throw fieldError('returnOn', `Bạn chọn một ngày sau ngày ${shortDate(from)} nhé.`)
  const latest = addMonths(from, MAX_PAUSE_MONTHS)
  if (returnOn > latest) throw fieldError('returnOn', `Mỗi lần nghỉ dài nhất một học kỳ, tức là tới ngày ${shortDate(latest)}.`)
}

async function setContactKeeping(tx: Tx, actor: HandoverActor, userId: string, answer: Plan['keepContact'], now: Date) {
  const key = { subjectType: 'USER', subjectId: userId, purpose: 'CONTACT_KEEP' } as const
  if (answer === 'NO') await revokeConsent(tx, key)
  if (answer !== 'YES' || (await tx.consentRecord.count({ where: { ...key, targetType: null, revokedAt: null } })) > 0) return
  await recordConsent(tx, key, { askedById: actor.user!.id, askedAt: now, evidence: 'Ban Chủ nhiệm hỏi khi bạn ấy ra trường' })
}

/** Cựu thành viên có một dòng ở danh bạ liên hệ; tên, số và email vẫn đọc từ tài khoản. */
async function saveAlumnus(tx: Tx, userId: string, pastRole: string | null, keepContact: Plan['keepContact'], effectiveAt: Date, now: Date) {
  const user = await tx.user.findUniqueOrThrow({ where: { id: userId }, select: { fullName: true, cohort: true, major: true, contact: { select: { groups: true, pastRole: true } } } })
  const data = {
    cohort: user.cohort,
    major: user.major,
    // Từ tháng 9 tới lúc sang năm, CLB vẫn đang khép năm cũ nên tính là ra trường cuối năm đó.
    graduatedYear: Math.min(schoolYearOf(effectiveAt), await currentYear(tx, now)) + 1,
    pastRole: user.contact?.pastRole ?? pastRole,
    ...(keepContact === 'NOT_ASKED' ? {} : { doNotContactAt: keepContact === 'NO' ? now : null }),
  }
  const groups = [...new Set([...(user.contact?.groups ?? []), 'ALUMNI' as const])]
  await tx.contact.upsert({ where: { userId }, update: { ...data, groups }, create: { ...data, userId, fullName: user.fullName, groups } })
}

/** Vai gần nhất để ghi "từng làm gì ở APC": "Trưởng ban Chuyên môn", không giữ vai nào thì là ban. */
async function roleBeforeLeaving(tx: Tx, userId: string) {
  const { roles, department } = await tx.user.findUniqueOrThrow({
    where: { id: userId },
    select: { department: { select: { name: true } }, roles: { where: { status: 'ACTIVE', role: { in: ['BOARD', 'DEPARTMENT_MANAGER'] } }, orderBy: { role: 'desc' }, take: 1, select: { role: true, department: { select: { name: true } } } } },
  })
  const bare = (name: string | undefined) => (name ?? '').replace(/^ban /i, '')
  if (roles[0]) return roles[0].role === 'BOARD' ? 'Ban Chủ nhiệm' : `Trưởng ban ${bare(roles[0].department?.name)}`
  return department && `Ban ${bare(department.name)}`
}

/** Đổi tình trạng ngay trong transaction đang mở. Gọi sau khi đã khóa dòng user. */
async function apply(tx: Tx, actor: HandoverActor, userId: string, action: MemberStatusAction, plan: Plan, effectiveAt: Date, options: Options, now: Date) {
  const step = STEPS[action]
  const { memberStatus, status } = await tx.user.findUniqueOrThrow({ where: { id: userId }, select: { memberStatus: true, status: true } })
  if (!step.from.includes(memberStatus)) throw conflict(step.wrong)

  let handedOver: number | undefined
  if (isLast(action)) {
    const pastRole = await roleBeforeLeaving(tx, userId)
    handedOver = await handOver(tx, actor, userId, plan.to, options, now)
    if (action === 'GRADUATE') {
      if (options.enforcePrivilegedMinimum) await assertPrivilegedMinimum(tx, userId, undefined, now)
      await endAccess(tx, actor, userId, REASON[action], now)
      await setContactKeeping(tx, actor, userId, plan.keepContact, now)
      await saveAlumnus(tx, userId, pastRole, plan.keepContact, effectiveAt, now)
    } else if (status === 'INACTIVE') {
      // Tài khoản đã ngừng từ trước thì không ngừng lần nữa; hạn giữ liên hệ tính từ lúc rời.
      await endAccess(tx, actor, userId, REASON[action], now)
      await tx.user.update({ where: { id: userId }, data: { deactivatedAt: now } })
    } else {
      await deactivateAccount(tx, actor, userId, { reason: REASON[action], enforcePrivilegedMinimum: options.enforcePrivilegedMinimum }, now)
    }
    if (plan.publicProfile === 'REMOVE') await applyWebLevel(tx, userId, 'OFF')
    // Đã đi rồi thì các lịch hẹn trước không còn nghĩa.
    await tx.memberStatusChange.deleteMany({ where: { userId, appliedAt: null } })
  }
  await tx.user.update({ where: { id: userId }, data: { memberStatus: step.to } })
  await audit(
    actor,
    {
      action: AUDIT_ACTIONS.MEMBER_CHANGE_STATUS,
      targetType: 'USER',
      targetId: userId,
      category: AuditCategory.BUSINESS,
      result: AuditResult.SUCCESS,
      reason: isLast(action) ? REASON[action] : null,
      metadata: { change: action, oldStatus: memberStatus, newStatus: step.to, ...(handedOver === undefined ? {} : { handedOver }) },
    },
    tx,
  )
}

class DryRun extends Error {}

/** Đổi tình trạng của một bạn từ hồ sơ. Ngày còn ở tương lai thì chạy thử để báo lỗi sớm, rồi ghi lịch hẹn. Chỉ BOARD. */
export async function changeMemberStatus(actor: HandoverActor, id: string, rawInput: unknown, options: Options) {
  const input = statusSchema.parse(rawInput)
  const { action } = input
  const now = options.now ?? new Date()
  const plan: Plan = {
    to: 'handover' in input ? input.handover : {},
    publicProfile: 'publicProfile' in input ? input.publicProfile : 'REMOVE',
    keepContact: 'keepContact' in input ? input.keepContact : 'NOT_ASKED',
  }

  const run = (dry: boolean) =>
    db.$transaction(async (tx) => {
      // Cùng thứ tự khóa với các thao tác về vai: khóa chung trước, dòng user sau.
      if (isLast(action)) await lockPrivilegedRoles(tx)
      await lockUser(tx, id)
      const user = await tx.user.findUnique({
        where: { id },
        select: { memberStatus: true, updatedAt: true, statusChanges: { where: { appliedAt: { not: null } }, orderBy: [{ effectiveAt: 'desc' }, { createdAt: 'desc' }], take: 1, select: { effectiveAt: true, returnAt: true } } },
      })
      if (!user) throw notFound()
      // RP-05: không tự thao tác trên tài khoản của chính mình.
      if (actor.user?.id === id) throw forbidden('Bạn không tự đổi tình trạng của mình được. Bạn nhờ một bạn khác trong Ban Chủ nhiệm giúp nhé.')
      if (new Date(input.updatedAt).getTime() !== user.updatedAt.getTime()) throw conflict('Có người vừa sửa hồ sơ này. Bạn tải lại để xem bản mới nhất nhé.')
      if (!STEPS[action].from.includes(user.memberStatus)) throw conflict(STEPS[action].wrong)

      const last = user.statusChanges[0]
      const effectiveAt = 'effectiveOn' in input ? startingAt(input.effectiveOn, last?.effectiveAt, now) : now
      if (action === 'PAUSE') assertReturn(input.returnOn, vnDay(effectiveAt))
      // Nghỉ thêm tính từ ngày dự kiến quay lại, đã quá ngày đó thì tính từ hôm nay.
      if (action === 'EXTEND') assertReturn(input.returnOn, vnDay(last?.returnAt && last.returnAt > now ? last.returnAt : now))
      if (plan.publicProfile === 'KEEP' && !(await webConsents(id)).name) throw fieldError('publicProfile', 'Bạn ấy chưa bật trang Gương mặt nên chưa giữ lại được.')

      const later = effectiveAt > now
      if (!later || dry) await apply(tx, actor, id, action, plan, effectiveAt, options, now)
      if (dry) throw new DryRun()

      // Hẹn lại, hay làm luôn, thì lịch cũ của cùng việc đó không còn: để lại thì tới ngày bạn ấy bị chuyển thêm lần nữa.
      await tx.memberStatusChange.deleteMany({ where: { userId: id, action, appliedAt: null } })
      if (later) {
        // Dòng user đổi theo để bản đang mở ở máy khác biết là cũ.
        await tx.user.update({ where: { id }, data: { updatedAt: now } })
        await audit(
          actor,
          { action: AUDIT_ACTIONS.MEMBER_CHANGE_STATUS, targetType: 'USER', targetId: id, category: AuditCategory.BUSINESS, result: AuditResult.SUCCESS, metadata: { change: action, stage: 'scheduled', effectiveAt } },
          tx,
        )
      }
      await tx.memberStatusChange.create({
        data: {
          userId: id,
          action,
          reasonKind: 'reasonKind' in input ? input.reasonKind : null,
          note: ('note' in input && input.note) || null,
          effectiveAt,
          returnAt: 'returnOn' in input ? startOfVnDay(input.returnOn) : null,
          ...(isLast(action) ? { handover: plan } : {}),
          appliedAt: later ? null : now,
          createdById: actor.user!.id,
        },
      })
      return { applied: !later, effectiveAt }
    })

  // Chạy thử rồi hoàn lại hết: người nhận không nhận được vai, hay thiếu người giữ quyền, thì báo từ bây giờ.
  if (isLast(action) && 'effectiveOn' in input && startOfVnDay(input.effectiveOn) > now) {
    await run(true).catch((error: unknown) => {
      if (!(error instanceof DryRun)) throw error
    })
  }
  return run(false)
}

/** Bỏ một lịch hẹn chưa tới ngày. Lịch không còn (vừa thực hiện, hoặc người khác đã bỏ) thì 404. */
export async function cancelScheduledChange(actor: HandoverActor, id: string, changeId: string) {
  if (actor.user?.id === id) throw forbidden('Bạn không tự đổi tình trạng của mình được. Bạn nhờ một bạn khác trong Ban Chủ nhiệm giúp nhé.')
  return db.$transaction(async (tx) => {
    const { count } = await tx.memberStatusChange.deleteMany({ where: { id: changeId, userId: id, appliedAt: null } })
    if (count === 0) throw notFound('Lịch này không còn nữa. Bạn tải lại trang giúp nhé.')
    await audit(
      actor,
      { action: AUDIT_ACTIONS.MEMBER_CHANGE_STATUS, targetType: 'USER', targetId: id, category: AuditCategory.BUSINESS, result: AuditResult.SUCCESS, metadata: { stage: 'cancelled' } },
      tx,
    )
  })
}

/**
 * Thực hiện các lịch hẹn đã tới ngày, cũ trước. Mỗi lịch một transaction: hỏng thì `appliedAt` vẫn trống, hồ sơ hiện lời
 * báo và lượt sau thử lại.
 */
export async function applyDueStatusChanges(options: Options, log?: Pick<FastifyBaseLogger, 'error'>) {
  const now = options.now ?? new Date()
  const due = await db.memberStatusChange.findMany({
    where: { appliedAt: null, effectiveAt: { lte: now } },
    orderBy: [{ effectiveAt: 'asc' }, { id: 'asc' }],
    select: { id: true, userId: true, action: true, handover: true, effectiveAt: true, createdById: true },
  })
  let applied = 0
  for (const change of due) {
    // Nhật ký ghi tên tác vụ; vai và đồng ý vẫn ghi người đã đặt lịch.
    const actor: HandoverActor = { service: 'member-status', user: { id: change.createdById, departmentId: null, roles: [] } }
    try {
      await db.$transaction(async (tx) => {
        if (isLast(change.action)) await lockPrivilegedRoles(tx)
        await lockUser(tx, change.userId)
        const { count } = await tx.memberStatusChange.updateMany({ where: { id: change.id, appliedAt: null }, data: { appliedAt: now } })
        if (count === 0) return
        const plan = change.handover ? planSchema.parse(change.handover) : { to: {}, publicProfile: 'NOT_ASKED' as const, keepContact: 'NOT_ASKED' as const }
        await apply(tx, actor, change.userId, change.action, plan, change.effectiveAt, options, now)
        applied += 1
      })
    } catch (err) {
      log?.error({ err, changeId: change.id }, 'Chưa đổi được tình trạng thành viên theo lịch')
    }
  }
  return applied
}

/** Email liên hệ và số Zalo của người đã rời hoặc ra trường được 12 tháng, trừ khi đã đồng ý cho CLB giữ. Trả số người đã xóa. */
export async function clearExpiredContacts(now = new Date()) {
  const yearAgo = shiftYears(now, -1)
  const gone = await db.user.findMany({
    where: {
      AND: [
        { OR: [{ phoneNumber: { not: null } }, { contactEmail: { not: null } }] },
        {
          OR: [
            { memberStatus: 'LEFT', deactivatedAt: { lte: yearAgo } },
            { memberStatus: 'ALUMNI', statusChanges: { some: { action: 'GRADUATE', appliedAt: { not: null }, effectiveAt: { lte: yearAgo } } } },
          ],
        },
      ],
    },
    select: { id: true },
  })
  const kept = await db.consentRecord.findMany({ where: { subjectType: 'USER', purpose: 'CONTACT_KEEP', revokedAt: null, subjectId: { in: gone.map(({ id }) => id) } }, select: { subjectId: true } })
  const ids = gone.map(({ id }) => id).filter((id) => !kept.some(({ subjectId }) => subjectId === id))
  if (ids.length === 0) return 0
  await db.$transaction(async (tx) => {
    await tx.user.updateMany({ where: { id: { in: ids } }, data: { phoneNumber: null, contactEmail: null, showZalo: false } })
    await tx.contact.updateMany({ where: { userId: { in: ids } }, data: { phoneNumber: null, email: null, otherEmails: [] } })
    await audit(
      { service: 'member-status' },
      { action: AUDIT_ACTIONS.RETENTION_RUN, targetType: 'RETENTION', category: AuditCategory.OPERATIONS, result: AuditResult.SUCCESS, metadata: { formerMemberContacts: ids.length } },
      tx,
    )
  })
  return ids.length
}
