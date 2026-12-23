import type { FastifyRequest } from 'fastify'
import { z } from 'zod'

import { db } from '../../db/client.js'
import type { ApplicationDecision, ApplicationStatus, Prisma } from '../../db/generated/client.js'
import { conflict, notFound } from '../../lib/errors.js'
import { givenName } from '../../lib/names.js'
import { endOfVnDay, formatVnDay } from '../../lib/vnTime.js'
import { AUDIT_ACTIONS, audit, auditMany, type AuditActionName, AuditCategory, AuditResult } from '../audit/service.js'
import { fieldError } from '../auth/password-policy.js'
import { currentUser } from '../auth/rbac.js'
import { MissingDataError, vnMoment } from '../email/messages.js'
import { enqueueEmail } from '../email/service.js'
import { decidedResultText, DECISION_STATUS, departmentLabel, LOOKUP_URL } from '../email/templates.js'
import { STALE_APPLICATION } from './service.js'

// Chốt khác báo (REC-18): chốt chỉ ghi `decision`, ứng viên chưa thấy gì; lúc báo `status` mới đổi và thư mới gửi.

type Tx = Prisma.TransactionClient

const decision = z.enum(['ACCEPT', 'WAITLIST', 'REJECT'])
const seen = z.object({ updatedAt: z.iso.datetime() })
const departmentId = z.string().min(1).nullish()
const offerDates = { firstMeetingAt: z.iso.datetime().optional(), replyDueAt: z.iso.datetime().optional() }

const decisionsSchema = z.object({
  items: z
    .array(seen.extend({ applicationId: z.string().min(1), decision, departmentId }))
    .min(1, 'Bạn chọn ít nhất một bạn nhé.')
    .max(100, 'Mỗi lần chốt tối đa 100 bạn thôi nhé.')
    .refine((items) => new Set(items.map((item) => item.applicationId)).size === items.length, 'Có bạn đang được chọn hai lần. Bạn chọn lại giúp tụi mình nhé.'),
  ...offerDates,
})

const roundDates = { id: true, firstMeetingAt: true, replyDueAt: true } satisfies Prisma.RecruitmentRoundSelect
type RoundDates = Prisma.RecruitmentRoundGetPayload<{ select: typeof roundDates }>

/** Tin báo nhận có buổi đầu tiên và hạn trả lời, nên cả hai phải có và còn ở phía trước. */
function datesProblem({ firstMeetingAt, replyDueAt }: Omit<RoundDates, 'id'>, now: Date) {
  if (!firstMeetingAt || firstMeetingAt <= now) return fieldError('firstMeetingAt', 'Bạn chọn buổi đầu tiên còn ở phía trước nhé.')
  if (!replyDueAt || replyDueAt <= now) return fieldError('replyDueAt', 'Bạn chọn hạn trả lời còn ở phía trước nhé.')
  return null
}

/** Lưu buổi đầu tiên, hạn trả lời của đợt nếu có đổi, rồi kiểm là báo nhận được. */
async function saveOfferDates(tx: Tx, round: RoundDates, input: { firstMeetingAt?: string | undefined; replyDueAt?: string | undefined }, now: Date) {
  const next = {
    firstMeetingAt: input.firstMeetingAt ? new Date(input.firstMeetingAt) : round.firstMeetingAt,
    replyDueAt: input.replyDueAt ? endOfVnDay(input.replyDueAt) : round.replyDueAt,
  }
  const problem = datesProblem(next, now)
  if (problem) throw problem
  if (next.firstMeetingAt?.getTime() !== round.firstMeetingAt?.getTime() || next.replyDueAt?.getTime() !== round.replyDueAt?.getTime()) {
    await tx.recruitmentRound.update({ where: { id: round.id }, data: next })
  }
  return next
}

async function assertRoundDepartment(tx: Tx, roundId: string, ids: string[]) {
  const wanted = [...new Set(ids)]
  const found = await tx.department.count({ where: { id: { in: wanted }, status: 'ACTIVE', recruitmentRounds: { some: { id: roundId } } } })
  if (found !== wanted.length) throw fieldError('departmentId', 'Ban này không nằm trong đợt tuyển hoặc đã ngừng hoạt động.')
}

function auditApplication(request: FastifyRequest, tx: Tx, action: AuditActionName, id: string, metadata: Record<string, unknown>, reason?: string) {
  return audit(request, applicationAudit(action, id, metadata, reason), tx)
}

const applicationAudit = (action: AuditActionName, id: string, metadata: Record<string, unknown>, reason?: string) => ({
  action, category: AuditCategory.BUSINESS, result: AuditResult.SUCCESS, targetType: 'APPLICATION', targetId: id, reason: reason ?? null, metadata,
})

/** Đi qua các bước của sơ đồ trạng thái, mỗi bước một dòng lịch sử, giờ lệch nhau 1ms để giữ thứ tự. */
function writeSteps(tx: Tx, applicationId: string, steps: ApplicationStatus[], changedById: string, now: Date, reason: string | null = null) {
  return tx.applicationStatusHistory.createMany({
    data: steps.slice(1).map((toStatus, index) => ({
      applicationId,
      fromStatus: steps[index]!,
      toStatus,
      reason,
      changedById,
      changedAt: new Date(now.getTime() - (steps.length - 2 - index)),
    })),
  })
}

/** Chốt được không: chưa báo kết quả, hoặc đang dự bị thì nhận hay không nhận tiếp được. */
function canDecide(app: { status: ApplicationStatus; resultNotifiedAt: Date | null }, next: ApplicationDecision) {
  if (app.status === 'WAITLISTED') return true
  if (app.resultNotifiedAt) return false
  // Đơn chưa ai mở ra xem thì chỉ có thể không nhận.
  return app.status === 'INTERVIEW' || app.status === 'REVIEWING' || (app.status === 'NEW' && next === 'REJECT')
}

/** Chốt kết quả một hoặc nhiều bạn: tất cả hoặc không ai. */
export async function decideApplications(request: FastifyRequest, roundId: string, rawBody: unknown) {
  const body = decisionsSchema.parse(rawBody)
  const user = currentUser(request)
  const now = new Date()
  const missing = body.items.find((item) => item.decision === 'ACCEPT' && !item.departmentId)
  if (missing) throw fieldError('departmentId', 'Bạn chọn ban cho từng bạn được nhận nhé.')

  return db.$transaction(async (tx) => {
    const round = await tx.recruitmentRound.findUnique({ where: { id: roundId }, select: roundDates })
    if (!round) throw notFound()
    // Khóa các đơn theo thứ tự id trước khi đọc: hai người chốt cùng lúc không khóa chéo nhau, và kết quả kiểm bên dưới còn đúng lúc ghi.
    await tx.$queryRaw`SELECT id FROM membership_applications WHERE id = ANY(${body.items.map((item) => item.applicationId)}) ORDER BY id FOR UPDATE`
    const apps = await tx.membershipApplication.findMany({
      where: { recruitmentRoundId: roundId, id: { in: body.items.map((item) => item.applicationId) } },
      select: {
        id: true,
        applicantName: true,
        status: true,
        decision: true,
        decidedAt: true,
        decidedById: true,
        resultNotifiedAt: true,
        updatedAt: true,
        statusHistories: { where: { toStatus: 'WAITLISTED' }, orderBy: { changedAt: 'desc' }, take: 1, select: { changedAt: true, changedById: true } },
      },
    })
    if (apps.length !== body.items.length) throw notFound()

    const departments = body.items.flatMap((item) => (item.decision !== 'REJECT' && item.departmentId ? [item.departmentId] : []))
    if (departments.length > 0) await assertRoundDepartment(tx, roundId, departments)
    if (body.items.some((item) => item.decision === 'ACCEPT')) await saveOfferDates(tx, round, body, now)

    const nobody = body.items.length > 1 ? ' Tụi mình chưa chốt bạn nào cả.' : ''
    const items = new Map(body.items.map((item) => [item.applicationId, item]))
    const changes = apps.map((app) => {
      const item = items.get(app.id)!
      if (app.updatedAt.getTime() !== new Date(item.updatedAt).getTime()) throw conflict(`Đơn của ${app.applicantName} vừa có người khác sửa.${nobody} Bạn tải lại để xem bản mới nhé.`)
      if (!canDecide(app, item.decision)) throw conflict(`Đơn của ${app.applicantName} đang ở bước chưa chốt được kết quả này.${nobody} Bạn tải lại để xem bản mới nhé.`)

      const same = app.decision === item.decision
      // Bạn dự bị đã được báo, chốt sang kết quả khác rồi đổi lại dự bị: tin cũ vẫn đúng nên không phải báo lần nữa.
      const waited = app.status === 'WAITLISTED' && item.decision === 'WAITLIST' ? app.statusHistories[0] : undefined
      return {
        id: app.id,
        data: {
          decision: item.decision,
          decidedDepartmentId: item.decision === 'REJECT' ? null : (item.departmentId ?? null),
          // Giờ chốt cũng là thứ tự dự bị, nên chốt lại y như cũ thì giữ nguyên.
          decidedAt: same ? app.decidedAt : now,
          decidedById: same ? app.decidedById : user.id,
          resultNotifiedAt: waited?.changedAt ?? null,
          resultNotifiedById: waited?.changedById ?? null,
          replyDueAt: null,
        },
        audited: { stage: 'decided', from: app.decision, decision: item.decision, departmentId: item.departmentId ?? null },
      }
    })
    // Các bạn chốt giống nhau thì chung một câu lệnh.
    for (const group of Map.groupBy(changes, ({ data }) => JSON.stringify(data)).values()) {
      await tx.membershipApplication.updateMany({ where: { id: { in: group.map(({ id }) => id) } }, data: group[0]!.data })
    }
    await auditMany(request, changes.map(({ id, audited }) => applicationAudit(AUDIT_ACTIONS.RECRUITMENT_FINALIZE, id, audited)), tx)

    const waitlisted = await tx.membershipApplication.findMany({
      where: { recruitmentRoundId: roundId, decision: 'WAITLIST', status: { not: 'WITHDRAWN' } },
      orderBy: [{ decidedAt: 'asc' }, { id: 'asc' }],
      select: { applicantName: true },
    })
    return { waitlisted: waitlisted.map(({ applicantName }) => applicantName) }
  })
}

const resultSelect = {
  id: true,
  applicantName: true,
  applicantEmail: true,
  profileCode: true,
  status: true,
  decision: true,
  decidedDepartmentId: true,
  decidedDepartment: { select: { name: true } },
  desiredDepartmentId: true,
  resultNotifiedAt: true,
  replyDueAt: true,
  offerReply: true,
  convertedUserId: true,
  updatedAt: true,
  recruitmentRound: { select: roundDates },
} satisfies Prisma.MembershipApplicationSelect

async function findApplication(client: Tx, roundId: string, id: string) {
  const app = await client.membershipApplication.findFirst({ where: { id, recruitmentRoundId: roundId }, select: resultSelect })
  if (!app) throw notFound()
  return app
}

/** Ghi có điều kiện: đơn còn đúng như lúc đọc thì mới đổi. */
async function updateSeen(tx: Tx, app: { id: string; status: ApplicationStatus; updatedAt: Date }, data: Prisma.MembershipApplicationUncheckedUpdateManyInput) {
  const { count } = await tx.membershipApplication.updateMany({ where: { id: app.id, status: app.status, updatedAt: app.updatedAt, convertedUserId: null }, data })
  if (count === 0) throw conflict(STALE_APPLICATION)
}

function assertSeen(app: { updatedAt: Date }, updatedAt: string) {
  if (app.updatedAt.getTime() !== new Date(updatedAt).getTime()) throw conflict(STALE_APPLICATION)
}

const DATES_PASSED = 'Buổi đầu tiên hoặc hạn trả lời còn trống hay đã qua. Bạn chốt lại bạn này và chọn ngày mới trước khi báo nhé.'

/** Đánh dấu đã báo: đổi trạng thái theo kết quả đã chốt và gửi thư. Gọi lại thì không gửi thư lần hai. */
export async function notifyResult(request: FastifyRequest, roundId: string, applicationId: string, rawBody: unknown) {
  const { updatedAt } = seen.parse(rawBody)
  const user = currentUser(request)
  const now = new Date()
  return db.$transaction(async (tx) => {
    const app = await findApplication(tx, roundId, applicationId)
    if (app.resultNotifiedAt) return { status: app.status, resultNotifiedAt: app.resultNotifiedAt }
    if (!app.decision || app.status === 'WITHDRAWN') throw conflict('Đơn này chưa có kết quả để báo. Bạn tải lại để xem bản mới nhé.')
    assertSeen(app, updatedAt)
    const accepted = app.decision === 'ACCEPT'
    if (accepted && datesProblem(app.recruitmentRound, now)) throw conflict(DATES_PASSED)

    const status = DECISION_STATUS[app.decision]
    await updateSeen(tx, app, {
      status,
      resultNotifiedAt: now,
      resultNotifiedById: user.id,
      replyDueAt: accepted ? app.recruitmentRound.replyDueAt : null,
      offerReply: null,
      offerRepliedAt: null,
      offerRepliedById: null,
    })
    await writeSteps(tx, app.id, app.status === 'NEW' ? ['NEW', 'REVIEWING', status] : [app.status, status], user.id, now)
    await enqueueEmail(tx, {
      type: 'APPLICATION_RESULT',
      to: app.applicantEmail,
      refType: 'APPLICATION',
      refId: app.id,
      // Theo ban mong muốn như phạm vi xem đơn, không theo ban nhận.
      departmentId: app.desiredDepartmentId ?? undefined,
    })
    await auditApplication(request, tx, AUDIT_ACTIONS.RECRUITMENT_FINALIZE, app.id, { stage: 'notified', fromStatus: app.status, toStatus: status })
    return { status, resultNotifiedAt: now }
  })
}

const replySchema = seen.extend({ reply: z.enum(['JOIN', 'DECLINE']).nullable() })

/** Ghi hộ câu trả lời của bạn được nhận; `null` là gỡ câu ghi nhầm. */
export async function recordOfferReply(request: FastifyRequest, roundId: string, applicationId: string, rawBody: unknown) {
  const { reply, updatedAt } = replySchema.parse(rawBody)
  const user = currentUser(request)
  return db.$transaction(async (tx) => {
    const app = await findApplication(tx, roundId, applicationId)
    if (app.convertedUserId) throw conflict('Bạn ấy đã có tài khoản rồi nên câu trả lời không đổi được nữa.')
    if (app.status !== 'ACCEPTED') throw conflict('Bạn báo nhận cho bạn ấy trước, rồi mới ghi câu trả lời nhé.')
    assertSeen(app, updatedAt)
    await updateSeen(tx, app, { offerReply: reply, offerRepliedAt: reply && new Date(), offerRepliedById: reply && user.id })
    await auditApplication(request, tx, AUDIT_ACTIONS.APPLICATION_OFFER_REPLY, app.id, { from: app.offerReply, reply })
    return { offerReply: reply }
  })
}

type ResultApplication = Awaited<ReturnType<typeof findApplication>>

const lookupLine = (app: ResultApplication, purpose: string) => `${purpose} tại ${LOOKUP_URL}, mã đơn ${app.profileCode}.`

/** Tin Zalo soạn sẵn: báo kết quả đã chốt, hoặc nhắc bạn chưa trả lời. */
export async function resultMessage(roundId: string, applicationId: string, rawQuery: unknown) {
  const { kind } = z.object({ kind: z.enum(['result', 'reminder']) }).parse(rawQuery)
  const app = await findApplication(db, roundId, applicationId)
  if (kind === 'reminder') {
    if (app.status !== 'ACCEPTED' || app.offerReply) throw conflict('Bạn ấy đã trả lời rồi nên không cần nhắc nữa.')
    const due = app.replyDueAt ?? app.recruitmentRound.replyDueAt
    const wait = !due ? 'Tụi mình đang chờ câu trả lời của bạn.' : due > new Date() ? `Bạn trả lời giúp tụi mình trước ${formatVnDay(due)} nhé.` : `Hạn trả lời là ${formatVnDay(due)}, bạn còn muốn tham gia thì nhắn tụi mình sớm nhé.`
    return { text: `Chào ${givenName(app.applicantName)}, tụi mình đã báo bạn được nhận vào APC${inDepartment(app.decidedDepartment)}. ${wait}\n\n${lookupLine(app, 'Bạn trả lời')}` }
  }
  if (!app.decision || app.status === 'WITHDRAWN') throw conflict('Đơn này chưa có kết quả để báo. Bạn tải lại để xem bản mới nhé.')
  const wrongAt = await wrongResultAt(app)
  if (wrongAt) {
    if (app.decision === 'ACCEPT' && datesProblem(app.recruitmentRound, new Date())) throw conflict(DATES_PASSED)
    return { text: correctionText({ ...app, resultNotifiedAt: wrongAt }, app.decision, app.decidedDepartment, app.recruitmentRound) }
  }
  try {
    const text = await decidedResultText(app.id)
    if (!text) throw notFound()
    if (app.decision === 'REJECT') return { text }
    return { text: `${text}\n\n${lookupLine(app, app.decision === 'ACCEPT' ? 'Bạn trả lời' : 'Bạn xem lại đơn')}` }
  } catch (error) {
    if (error instanceof MissingDataError) throw conflict(DATES_PASSED)
    throw error
  }
}

const inDepartment = (department: { name: string } | null) => (department ? `, ${departmentLabel(department.name)}` : '')

function correctionText(app: ResultApplication, next: ApplicationDecision, department: { name: string } | null, dates: Omit<RoundDates, 'id'>) {
  const sorry = `Chào ${givenName(app.applicantName)}, tin hôm ${formatVnDay(app.resultNotifiedAt!).split(' ').at(-1)} tụi mình nhắn nhầm, xin lỗi bạn.`
  if (next === 'WAITLIST') return `${sorry} Hiện bạn đang ở danh sách dự bị, khi có chỗ tụi mình sẽ báo bạn ngay.`
  if (next === 'REJECT') return `${sorry} Lần này tụi mình chưa thể nhận bạn vào CLB. Đợt sau bạn cứ thoải mái nộp đơn lại, còn các sự kiện thì lúc nào cũng mở đón bạn.`
  return `${sorry} Bạn được nhận vào APC${inDepartment(department)}, chúc mừng bạn! Bạn trả lời giúp tụi mình trước ${formatVnDay(dates.replyDueAt!)}, và hẹn gặp bạn ở buổi đầu lúc ${vnMoment(dates.firstMeetingAt!)}.\n\n${lookupLine(app, 'Bạn trả lời')}`
}

/** Lần báo gần nhất là sửa kết quả (REC-19) thì trả về giờ của tin báo nhầm, để lúc nhắn lại vẫn có lời xin lỗi. */
async function wrongResultAt(app: ResultApplication) {
  const [last, ...before] = await db.applicationStatusHistory.findMany({ where: { applicationId: app.id }, orderBy: { changedAt: 'desc' }, select: { toStatus: true, reason: true, changedAt: true } })
  if (!last?.reason || last.changedAt.getTime() !== app.resultNotifiedAt?.getTime()) return undefined
  return before.find(({ toStatus }) => toStatus !== 'INTERVIEW')?.changedAt
}

const correctSchema = seen.extend({
  decision,
  departmentId,
  reason: z.string({ error: 'Bạn ghi lý do sửa nhé.' }).trim().min(3, 'Bạn ghi lý do sửa, ít nhất 3 ký tự nhé.').max(500, 'Lý do tối đa 500 ký tự.'),
  ...offerDates,
})

/**
 * Sửa kết quả đã báo nhầm (REC-19): đưa đơn về Mời phỏng vấn rồi sang kết quả đúng trong cùng giao dịch. Đã có tài khoản
 * thì không sửa nữa. Không tự gửi thư: trả tin đính chính để người sửa xin lỗi trực tiếp.
 */
export async function correctResult(request: FastifyRequest, roundId: string, applicationId: string, rawBody: unknown) {
  const body = correctSchema.parse(rawBody)
  const user = currentUser(request)
  const now = new Date()
  return db.$transaction(async (tx) => {
    const app = await findApplication(tx, roundId, applicationId)
    if (app.convertedUserId) throw conflict('Bạn ấy đã có tài khoản rồi nên kết quả không sửa được nữa.')
    if (!app.resultNotifiedAt || !app.decision || app.status !== DECISION_STATUS[app.decision]) {
      throw conflict('Kết quả này chưa báo nên bạn đổi thẳng ở danh sách là được, không cần sửa ở đây.')
    }
    assertSeen(app, body.updatedAt)

    const accepted = body.decision === 'ACCEPT'
    if (accepted && !body.departmentId) throw fieldError('departmentId', 'Bạn chọn ban nhận bạn ấy nhé.')
    if (body.decision === app.decision && !(accepted && body.departmentId !== app.decidedDepartmentId)) {
      throw fieldError('decision', 'Kết quả này giống kết quả đã báo rồi.')
    }
    const nextDepartmentId = body.decision === 'REJECT' ? null : (body.departmentId ?? app.decidedDepartmentId)
    if (body.departmentId && nextDepartmentId) await assertRoundDepartment(tx, roundId, [nextDepartmentId])
    const dates = accepted ? await saveOfferDates(tx, app.recruitmentRound, body, now) : app.recruitmentRound

    const status = DECISION_STATUS[body.decision]
    await updateSeen(tx, app, {
      status,
      decision: body.decision,
      decidedDepartmentId: nextDepartmentId,
      decidedAt: now,
      decidedById: user.id,
      resultNotifiedAt: now,
      resultNotifiedById: user.id,
      replyDueAt: accepted ? dates.replyDueAt : null,
      offerReply: null,
      offerRepliedAt: null,
      offerRepliedById: null,
    })
    await writeSteps(tx, app.id, app.status === 'WAITLISTED' ? ['WAITLISTED', status] : [app.status, 'INTERVIEW', status], user.id, now, body.reason)
    await auditApplication(
      request,
      tx,
      AUDIT_ACTIONS.APPLICATION_CORRECT_RESULT,
      app.id,
      { from: app.decision, decision: body.decision, fromDepartmentId: app.decidedDepartmentId, departmentId: nextDepartmentId },
      body.reason,
    )
    const department = nextDepartmentId ? await tx.department.findUnique({ where: { id: nextDepartmentId }, select: { name: true } }) : null
    return { text: correctionText(app, body.decision, department, dates) }
  })
}
