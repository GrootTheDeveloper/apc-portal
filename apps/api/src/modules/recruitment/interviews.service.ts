import { randomUUID } from 'node:crypto'
import type { FastifyRequest } from 'fastify'
import { z } from 'zod'

import { db } from '../../db/client.js'
import type { InterviewMode, Prisma } from '../../db/generated/client.js'
import { conflict, forbidden, notFound } from '../../lib/errors.js'
import { activeRoleWhere } from '../accounts/privileged.js'
import { AUDIT_ACTIONS, audit, AuditCategory, AuditResult } from '../audit/service.js'
import type { AuthUser } from '../auth/rbac.js'
import { templateProblem, vnMoment } from '../email/messages.js'
import { enqueueEmail } from '../email/service.js'
import { interviewMessages, interviewTemplate } from '../email/templates.js'
import { applicationScope, PEOPLE_DEPARTMENT, sealAssessments } from './scope.js'
import { interviewSelect, personSelect, STALE_APPLICATION } from './service.js'

type Tx = Prisma.TransactionClient
type InterviewParams = { id: string; interviewId: string }

const STALE_INTERVIEW = 'Lịch hẹn này vừa có người khác sửa. Bạn tải lại để xem bản mới nhé.'
const DECIDED = 'Đơn này đã có kết quả hoặc đã rút, nên lịch phỏng vấn không đổi được nữa.'

/** Đơn còn đang phỏng vấn: chưa chốt kết quả, chưa rút. */
const interviewing = { status: 'INTERVIEW', decision: null } satisfies Prisma.MembershipApplicationWhereInput
const noSheetYet = { assessments: { none: { submittedAt: { not: null } } } } satisfies Prisma.InterviewWhereInput

const futureTime = z.iso
  .datetime()
  .transform((value) => new Date(value))
  .refine((value) => value > new Date(), 'Giờ hẹn này đã qua, bạn chọn giờ khác giúp tụi mình nhé.')

const scheduleSchema = z
  .object({
    items: z
      .array(z.object({ applicationId: z.string().min(1), updatedAt: z.iso.datetime(), startAt: futureTime }))
      .min(1, 'Bạn chọn ít nhất một bạn để hẹn nhé.')
      .max(30, 'Mỗi lần hẹn tối đa 30 bạn, bạn chia ra vài lần giúp tụi mình nhé.')
      .refine((items) => new Set(items.map((item) => item.applicationId)).size === items.length, 'Có bạn đang được chọn hai lần. Bạn chọn lại giúp tụi mình nhé.'),
    durationMinutes: z.number().int().min(10).max(120),
    mode: z.enum(['IN_PERSON', 'ONLINE']),
    location: z.string().trim().max(200).nullish(),
    onlineUrl: z.url({ protocol: /^https?$/, error: 'Link chưa đúng, ví dụ https://meet.google.com/abc.' }).max(500).nullish(),
    interviewerIds: z
      .array(z.string().min(1))
      .min(1, 'Bạn chọn ít nhất một người phỏng vấn nhé.')
      .max(5, 'Mỗi ca tối đa 5 người phỏng vấn.')
      .transform((ids) => [...new Set(ids)]),
    inviteText: z.string().trim().max(4000).nullish(),
    /** đã thấy lời báo trùng giờ, trùng phòng mà vẫn muốn lưu */
    allowOverlap: z.boolean().default(false),
  })
  .superRefine(({ mode, location, onlineUrl, inviteText }, context) => {
    const problem = (path: string, message: string) => context.addIssue({ code: 'custom', path: [path], message })
    if (mode === 'ONLINE' && !onlineUrl) problem('onlineUrl', 'Bạn dán link phòng họp giúp tụi mình nhé.')
    if (mode === 'IN_PERSON' && !location) problem('location', 'Bạn ghi giúp tụi mình gặp ở đâu nhé.')
    const invalid = inviteText && templateProblem('APPLICATION_INTERVIEW', 'body', inviteText)
    if (invalid) problem('inviteText', invalid)
  })

const rescheduleSchema = z.object({
  startAt: futureTime,
  reason: z.string().trim().max(500).nullish(),
  updatedAt: z.iso.datetime(),
  allowOverlap: z.boolean().default(false),
})

const assessmentSchema = z.object({
  answers: z.record(z.string(), z.string().trim().max(2000)).default({}),
  recommendation: z.enum(['YES', 'UNSURE', 'NO'], 'Bạn chọn một trong ba mức giúp tụi mình nhé.'),
  comment: z.string().trim().max(1000).nullish(),
})

// ─── TRÙNG GIỜ, TRÙNG PHÒNG ─────────────────────────────────────────────────

type Slot = { id: string; startAt: Date; endAt: Date; place: string | null; people: { id: string; fullName: string }[] }

const slotSelect = {
  id: true,
  startAt: true,
  endAt: true,
  mode: true,
  location: true,
  onlineUrl: true,
  assessments: { select: { interviewer: { select: { id: true, fullName: true } } } },
} satisfies Prisma.InterviewSelect

const placeOf = ({ mode, location, onlineUrl }: { mode: InterviewMode; location?: string | null | undefined; onlineUrl?: string | null | undefined }) =>
  (mode === 'ONLINE' ? onlineUrl : location)?.trim() || null

/** Mọi ca sắp tới, kể cả của đợt và ban khác: người phỏng vấn hay phòng có thể đang bận ở đó. */
async function busySlots(tx: Tx): Promise<Slot[]> {
  const rows = await tx.interview.findMany({ where: { status: 'SCHEDULED', endAt: { gt: new Date() }, application: interviewing }, select: slotSelect })
  return rows.map(({ assessments, ...row }) => ({ ...row, place: placeOf(row), people: assessments.map(({ interviewer }) => interviewer) }))
}

const samePlace = (a: Slot, b: Slot) => a.place !== null && a.place.toLowerCase() === b.place?.toLowerCase()
const sharedPeople = (a: Slot, b: Slot) => a.people.filter(({ id }) => b.people.some((person) => person.id === id))
const overlaps = (a: { startAt: Date; endAt: Date }, b: { startAt: Date; endAt: Date }) => a.startAt < b.endAt && b.startAt < a.endAt

/** Các ca không thể diễn ra cùng lúc với ca này vì chung người phỏng vấn hoặc chung chỗ. */
const rivals = (slot: Slot, busy: Slot[]) => busy.filter((other) => other.id !== slot.id && (samePlace(slot, other) || sharedPeople(slot, other).length > 0))

function clashOf(slot: Slot, busy: Slot[], visible: ReadonlySet<string>) {
  const others = rivals(slot, busy)
  const hits = others.filter((other) => overlaps(slot, other))
  if (hits.length === 0) return null
  // Dời tới lúc cả người lẫn phòng đều rảnh.
  const length = slot.endAt.getTime() - slot.startAt.getTime()
  const free = { startAt: slot.startAt, endAt: slot.endAt }
  for (let hit = hits[0]; hit; hit = others.find((other) => overlaps(free, other))) {
    free.startAt = hit.endAt
    free.endAt = new Date(hit.endAt.getTime() + length)
  }
  return {
    /** ca trùng mà người xem thấy được; ca ngoài phạm vi chỉ góp vào tên người và chỗ bị trùng */
    with: hits.filter(({ id }) => visible.has(id)).map(({ id }) => id),
    people: [...new Set(hits.flatMap((hit) => sharedPeople(slot, hit).map(({ fullName }) => fullName)))],
    place: hits.some((hit) => samePlace(slot, hit)),
    freeAt: free.startAt,
  }
}

/** Xếp hàng các lần đặt lịch: hai người cùng đặt một giờ thì người sau thấy ca của người trước. */
const lockSchedule = (tx: Tx) => tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('interview-schedule'))`

/** Trùng thì 409 kèm `overlap` (từng câu một) để web hỏi lại. Không nói ca kia của ai, vì có thể ngoài phạm vi người xem. */
function assertNoOverlap(slots: Slot[], busy: Slot[]) {
  const all = [...busy.filter(({ id }) => !slots.some((slot) => slot.id === id)), ...slots]
  const overlap = new Set<string>()
  for (const slot of slots) {
    for (const hit of rivals(slot, all).filter((other) => overlaps(slot, other))) {
      const at = vnMoment(hit.startAt)
      for (const { fullName } of sharedPeople(slot, hit)) overlap.add(`${fullName} đã có ca khác lúc ${at}.`)
      if (samePlace(slot, hit)) overlap.add(slot.place!.startsWith('http') ? `Link phòng họp này đã có ca khác lúc ${at}.` : `${slot.place} đã có ca khác lúc ${at}.`)
    }
  }
  if (overlap.size > 0) throw conflict([...overlap].join(' '), { overlap: [...overlap] })
}

// ─── ĐỌC ────────────────────────────────────────────────────────────────────

async function readInterviews(user: AuthUser, where: Prisma.InterviewWhereInput) {
  const now = new Date()
  const rows = await db.interview.findMany({
    where,
    orderBy: [{ startAt: 'asc' }, { id: 'asc' }],
    take: 1000,
    select: {
      ...interviewSelect,
      application: {
        select: {
          id: true,
          applicantName: true,
          applicantEmail: true,
          phoneNumber: true,
          cohort: true,
          desiredDepartment: { select: { id: true, name: true, code: true } },
          updatedAt: true,
        },
      },
      assessments: {
        orderBy: { interviewer: { fullName: 'asc' } },
        select: { interviewerId: true, interviewer: personSelect, recommendation: true, comment: true, submittedAt: true },
      },
    },
  })
  const upcoming = new Set(rows.filter(({ status, endAt }) => status === 'SCHEDULED' && endAt > now).map(({ id }) => id))
  const [messages, busy] = await Promise.all([interviewMessages([...upcoming]), upcoming.size > 0 ? busySlots(db) : []])
  return rows.map((row) => {
    const slot = busy.find(({ id }) => id === row.id)
    return {
      ...row,
      assessments: sealAssessments(row.assessments, user.id),
      message: messages.get(row.id) ?? null,
      clash: slot ? clashOf(slot, busy, upcoming) : null,
    }
  })
}

async function assertRound(roundId: string) {
  if (!(await db.recruitmentRound.findUnique({ where: { id: roundId }, select: { id: true } }))) throw notFound()
}

/** Lịch của các đơn đang phỏng vấn trong phạm vi người xem, gồm cả ca đã xong và ca không tới. */
export async function listInterviews(user: AuthUser, roundId: string) {
  const [scope] = await Promise.all([applicationScope(user), assertRound(roundId)])
  return { items: await readInterviews(user, { status: { in: ['SCHEDULED', 'NO_SHOW'] }, application: { recruitmentRoundId: roundId, ...interviewing, AND: scope } }) }
}

/** Người đang giữ vai Ban Chủ nhiệm hoặc trưởng ban, và đơn của ban nào thì người đó phỏng vấn được. */
async function interviewerPool(where: Prisma.UserWhereInput = {}) {
  const roles = { ...activeRoleWhere(new Date()), role: { in: ['BOARD', 'DEPARTMENT_MANAGER'] } } satisfies Prisma.UserRoleWhereInput
  const users = await db.user.findMany({
    where: { ...where, status: 'ACTIVE', roles: { some: roles } },
    orderBy: [{ fullName: 'asc' }, { id: 'asc' }],
    select: { id: true, fullName: true, avatarUrl: true, roles: { where: roles, select: { role: true, departmentId: true, department: { select: { code: true } } } } },
  })
  return users.map(({ roles: grants, ...person }) => ({
    ...person,
    wholeRound: grants.some(({ role, department }) => role === 'BOARD' || department?.code === PEOPLE_DEPARTMENT),
    departmentIds: grants.flatMap(({ departmentId }) => (departmentId ? [departmentId] : [])),
  }))
}

/** Ai phỏng vấn được, lời mời đang dùng, và chỗ gặp người này hẹn lần trước, để điền sẵn vào hộp hẹn. */
export async function listInterviewers(user: AuthUser, roundId: string) {
  const [items, invite, round, last] = await Promise.all([
    interviewerPool(),
    interviewTemplate(),
    db.recruitmentRound.findUnique({ where: { id: roundId }, select: { interviewMode: true } }),
    db.interview.findFirst({
      where: { createdById: user.id, application: { recruitmentRoundId: roundId } },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      select: { mode: true, location: true, onlineUrl: true },
    }),
  ])
  if (!round) throw notFound()
  return { items, invite, place: last ?? { mode: round.interviewMode ?? ('IN_PERSON' as const), location: null, onlineUrl: null } }
}

async function assertInterviewers(ids: string[], applications: { applicantName: string; desiredDepartmentId: string | null }[]) {
  const pool = await interviewerPool({ id: { in: ids } })
  const fail = (message: string) => {
    throw new z.ZodError([{ code: 'custom', path: ['interviewerIds'], message, input: ids }])
  }
  if (pool.length !== ids.length) fail('Có người vừa không còn là Ban Chủ nhiệm hay trưởng ban. Bạn chọn lại người phỏng vấn giúp tụi mình nhé.')
  for (const person of pool) {
    const other = applications.find(({ desiredDepartmentId }) => !person.wholeRound && !(desiredDepartmentId && person.departmentIds.includes(desiredDepartmentId)))
    if (other) fail(`${person.fullName} chỉ phỏng vấn được các bạn muốn vào ban của mình, nên chưa xem được đơn của ${other.applicantName}.`)
  }
}

// ─── GHI ────────────────────────────────────────────────────────────────────

const auditInterview = (request: FastifyRequest, applicationId: string, metadata: Prisma.InputJsonObject, tx: Tx, action: 'INTERVIEW_SCHEDULE' | 'INTERVIEW_ASSESS' = 'INTERVIEW_SCHEDULE') =>
  audit(
    request,
    { action: AUDIT_ACTIONS[action], category: AuditCategory.BUSINESS, result: AuditResult.SUCCESS, targetType: 'APPLICATION', targetId: applicationId, metadata },
    tx,
  )

/** Hẹn một hoặc nhiều bạn: tất cả cùng được, hoặc không ai. Đơn mới đi qua Đang xem, đủ hai dòng lịch sử, một email mỗi bạn. */
export async function scheduleInterviews(request: FastifyRequest, user: AuthUser, roundId: string, rawBody: unknown) {
  const body = scheduleSchema.parse(rawBody)
  const applications = await db.membershipApplication.findMany({
    where: { id: { in: body.items.map((item) => item.applicationId) }, recruitmentRoundId: roundId, AND: await applicationScope(user) },
    select: {
      id: true,
      applicantName: true,
      applicantEmail: true,
      status: true,
      decision: true,
      desiredDepartmentId: true,
      updatedAt: true,
      interviews: { where: { status: 'SCHEDULED' }, select: { id: true } },
    },
  })
  if (applications.length !== body.items.length) throw notFound()
  await assertInterviewers(body.interviewerIds, applications)

  const people = await db.user.findMany({ where: { id: { in: body.interviewerIds } }, select: { id: true, fullName: true } })
  const place = { mode: body.mode, location: body.mode === 'IN_PERSON' ? body.location! : null, onlineUrl: body.mode === 'ONLINE' ? body.onlineUrl! : null }
  const plan = body.items.map((item) => {
    const application = applications.find(({ id }) => id === item.applicationId)!
    if (application.decision || !['NEW', 'REVIEWING', 'INTERVIEW'].includes(application.status)) {
      throw conflict(`Đơn của ${application.applicantName} đã có kết quả hoặc đã rút, nên tụi mình chưa hẹn được. Bạn tải lại để xem bản mới nhé.`)
    }
    if (application.interviews.length > 0) throw conflict(`${application.applicantName} đã có lịch phỏng vấn rồi. Bạn đổi giờ ở tab Phỏng vấn nhé.`)
    if (application.updatedAt.getTime() !== new Date(item.updatedAt).getTime()) throw conflict(STALE_APPLICATION)
    return { id: randomUUID() as string, application, startAt: item.startAt, endAt: new Date(item.startAt.getTime() + body.durationMinutes * 60_000) }
  })

  await db.$transaction(
    async (tx) => {
      await lockSchedule(tx)
      if (!body.allowOverlap) assertNoOverlap(plan.map(({ id, startAt, endAt }) => ({ id, startAt, endAt, place: placeOf(place), people })), await busySlots(tx))

      const { count } = await tx.membershipApplication.updateMany({
        where: { OR: applications.map(({ id, status, updatedAt }) => ({ id, status, updatedAt, decision: null })) },
        data: { status: 'INTERVIEW' },
      })
      if (count !== applications.length) throw conflict(STALE_APPLICATION)

      const now = Date.now()
      await tx.applicationStatusHistory.createMany({
        data: applications.flatMap(({ id, status }) => [
          ...(status === 'NEW' ? [{ applicationId: id, fromStatus: 'NEW' as const, toStatus: 'REVIEWING' as const, changedById: user.id, changedAt: new Date(now - 1) }] : []),
          ...(status !== 'INTERVIEW' ? [{ applicationId: id, fromStatus: 'REVIEWING' as const, toStatus: 'INTERVIEW' as const, changedById: user.id, changedAt: new Date(now) }] : []),
        ]),
      })
      await tx.interview.createMany({
        data: plan.map(({ id, application, startAt, endAt }) => ({ id, applicationId: application.id, startAt, endAt, ...place, inviteText: body.inviteText || null, createdById: user.id })),
      })
      await tx.interviewAssessment.createMany({ data: plan.flatMap(({ id }) => body.interviewerIds.map((interviewerId) => ({ interviewId: id, interviewerId }))) })
      for (const { id, application, startAt } of plan) {
        await enqueueInvite(tx, id, application)
        await auditInterview(request, application.id, { change: 'create', interviewId: id, startAt: startAt.toISOString() }, tx)
      }
    },
    { timeout: 15_000 },
  )
  return { items: await readInterviews(user, { id: { in: plan.map(({ id }) => id) } }) }
}

/** Thư đọc giờ hẹn lúc gửi, nên thư trước còn nằm chờ thì không xếp thêm thư nữa. */
async function enqueueInvite(tx: Tx, interviewId: string, application: { applicantEmail: string; desiredDepartmentId: string | null }) {
  const ref = { type: 'APPLICATION_INTERVIEW', refType: 'INTERVIEW', refId: interviewId } as const
  if ((await tx.notificationDelivery.count({ where: { ...ref, status: 'PENDING' } })) > 0) return
  await enqueueEmail(tx, { ...ref, to: application.applicantEmail, departmentId: application.desiredDepartmentId ?? undefined })
}

/** Lịch hẹn của một đơn trong phạm vi người gọi; ngoài phạm vi thì 404 như không tồn tại. */
async function findInterview(user: AuthUser, { id, interviewId }: InterviewParams) {
  const interview = await db.interview.findFirst({
    where: { id: interviewId, application: { recruitmentRoundId: id, AND: await applicationScope(user) } },
    select: {
      ...slotSelect,
      status: true,
      previousStartAt: true,
      invitedAt: true,
      application: { select: { id: true, applicantEmail: true, desiredDepartmentId: true, status: true, decision: true } },
      assessments: { select: { interviewerId: true, submittedAt: true, interviewer: { select: { id: true, fullName: true } } } },
    },
  })
  if (!interview) throw notFound()
  return interview
}

type FoundInterview = Awaited<ReturnType<typeof findInterview>>

/** Ca còn đổi được: đơn chưa có kết quả, ca chưa ghi không tới, chưa ai lưu phiếu. */
function assertOpen({ application, status, assessments }: FoundInterview) {
  if (application.status !== 'INTERVIEW' || application.decision) throw conflict(DECIDED)
  if (status !== 'SCHEDULED') throw conflict('Ca này đã ghi là bạn ấy không tới. Bạn hẹn lại một ca mới nhé.')
  if (assessments.some(({ submittedAt }) => submittedAt)) throw conflict('Ca này đã có phiếu phỏng vấn, nên lịch hẹn không đổi được nữa.')
}

/** Đổi giờ, giữ nguyên thời lượng, chỗ gặp và người phỏng vấn. Bạn ấy cần được nhắn lại. */
export async function rescheduleInterview(request: FastifyRequest, user: AuthUser, params: InterviewParams, rawBody: unknown) {
  const { startAt, reason, updatedAt, allowOverlap } = rescheduleSchema.parse(rawBody)
  const interview = await findInterview(user, params)
  assertOpen(interview)
  if (startAt.getTime() === interview.startAt.getTime()) throw conflict('Giờ mới đang trùng với giờ cũ. Bạn chọn giờ khác giúp tụi mình nhé.', { field: 'startAt' })
  const endAt = new Date(startAt.getTime() + interview.endAt.getTime() - interview.startAt.getTime())
  // Giờ gần nhất bạn ấy đã được nhắn: đổi hai lần liền thì vẫn là giờ đầu, đổi về đúng giờ đó thì không còn gì để nói.
  const told = interview.invitedAt || !interview.previousStartAt ? interview.startAt : interview.previousStartAt

  await db.$transaction(async (tx) => {
    await lockSchedule(tx)
    if (!allowOverlap) {
      const slot = { id: interview.id, startAt, endAt, place: placeOf(interview), people: interview.assessments.map(({ interviewer }) => interviewer) }
      assertNoOverlap([slot], await busySlots(tx))
    }
    const { count } = await tx.interview.updateMany({
      where: { id: interview.id, status: 'SCHEDULED', updatedAt: new Date(updatedAt), application: interviewing, ...noSheetYet },
      data: {
        startAt,
        endAt,
        previousStartAt: told.getTime() === startAt.getTime() ? null : told,
        rescheduleReason: reason || null,
        rescheduleRequest: null,
        invitedAt: null,
        invitedById: null,
      },
    })
    if (count === 0) throw conflict(STALE_INTERVIEW)
    await enqueueInvite(tx, interview.id, interview.application)
    await auditInterview(request, interview.application.id, { change: 'reschedule', interviewId: interview.id, from: interview.startAt.toISOString(), to: startAt.toISOString() }, tx)
  })
  return (await readInterviews(user, { id: interview.id }))[0]
}

/** Ghi lại đã nhắn bạn ấy. `startAt` là giờ nằm trong tin vừa chép: giờ vừa đổi thì 409 để người nhắn biết mà nhắn lại. */
export async function markInvited(user: AuthUser, params: InterviewParams, rawBody: unknown) {
  const { startAt } = z.object({ startAt: z.iso.datetime() }).parse(rawBody)
  const interview = await findInterview(user, params)
  const { count } = await db.interview.updateMany({
    where: { id: interview.id, status: 'SCHEDULED', startAt: new Date(startAt), application: interviewing },
    data: { invitedAt: new Date(), invitedById: user.id },
  })
  if (count === 0) throw conflict('Giờ hẹn này vừa đổi, tin bạn vừa chép còn giờ cũ. Bạn tải lại rồi nhắn giờ mới giúp tụi mình nhé.')
  return db.interview.findUniqueOrThrow({ where: { id: interview.id }, select: { id: true, invitedAt: true, updatedAt: true } })
}

/** Bạn ấy không tới: đóng ca này, đơn quay về nhóm chưa có lịch để hẹn lại. */
export async function markNoShow(request: FastifyRequest, user: AuthUser, params: InterviewParams, rawBody: unknown) {
  const { updatedAt } = z.object({ updatedAt: z.iso.datetime() }).parse(rawBody)
  const interview = await findInterview(user, params)
  assertOpen(interview)
  if (interview.startAt > new Date()) throw conflict('Chưa tới giờ hẹn, bạn chờ bạn ấy thêm chút nhé.')
  await db.$transaction(async (tx) => {
    const { count } = await tx.interview.updateMany({
      where: { id: interview.id, status: 'SCHEDULED', updatedAt: new Date(updatedAt), application: interviewing, ...noSheetYet },
      data: { status: 'NO_SHOW' },
    })
    if (count === 0) throw conflict(STALE_INTERVIEW)
    await auditInterview(request, interview.application.id, { change: 'no_show', interviewId: interview.id }, tx)
  })
  return { id: interview.id, status: 'NO_SHOW' as const }
}

/** Lưu phiếu của chính mình. Sửa lại được tới khi đơn có kết quả; giờ lưu đầu tiên giữ nguyên. */
export async function saveAssessment(request: FastifyRequest, user: AuthUser, params: InterviewParams, rawBody: unknown) {
  const body = assessmentSchema.parse(rawBody)
  const interview = await findInterview(user, params)
  const mine = interview.assessments.find(({ interviewerId }) => interviewerId === user.id)
  if (!mine) throw forbidden('Chỉ người phỏng vấn ca này mới ghi phiếu được.')
  if (interview.application.status !== 'INTERVIEW' || interview.application.decision) throw conflict('Đơn này đã có kết quả nên phiếu không sửa được nữa.')

  const round = await db.recruitmentRound.findUniqueOrThrow({ where: { id: params.id }, select: { interviewQuestions: true } })
  const known = new Set((round.interviewQuestions as { id: string }[]).map(({ id }) => id))
  const answers = Object.entries(body.answers).filter(([, answer]) => answer !== '')
  const unknown = answers.find(([id]) => !known.has(id))
  if (unknown) throw new z.ZodError([{ code: 'custom', path: ['answers', unknown[0]], message: 'Câu hỏi này không còn trong phiếu. Bạn tải lại giúp tụi mình nhé.', input: unknown[0] }])

  await db.$transaction(async (tx) => {
    const { count } = await tx.interviewAssessment.updateMany({
      where: { interviewId: interview.id, interviewerId: user.id, interview: { status: 'SCHEDULED', application: interviewing } },
      data: { answers: Object.fromEntries(answers), recommendation: body.recommendation, comment: body.comment || null, submittedAt: mine.submittedAt ?? new Date() },
    })
    if (count === 0) throw conflict('Ca này vừa được ghi là bạn ấy không tới, hoặc đơn vừa có kết quả. Bạn tải lại để xem bản mới nhé.')
    await auditInterview(request, interview.application.id, { change: mine.submittedAt ? 'update' : 'create', interviewId: interview.id }, tx, 'INTERVIEW_ASSESS')
  })
  return { items: (await readInterviews(user, { id: interview.id }))[0]!.assessments }
}
