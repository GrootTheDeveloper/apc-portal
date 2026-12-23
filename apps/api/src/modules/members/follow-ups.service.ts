import type { FastifyRequest } from 'fastify'
import { z } from 'zod'

import { db } from '../../db/client.js'
import type { Prisma } from '../../db/generated/client.js'
import { schoolYearOf, schoolYearRange } from '../../lib/clubYear.js'
import { conflict, forbidden, notFound } from '../../lib/errors.js'
import { startOfVnDay, vnDay } from '../../lib/vnTime.js'
import { activeRoleWhere } from '../accounts/privileged.js'
import { AUDIT_ACTIONS, audit, type AuditActionName, AuditCategory, AuditResult } from '../audit/service.js'
import { fieldError } from '../auth/password-policy.js'
import { type AuthUser, currentUser, departmentScope, hasRole } from '../auth/rbac.js'
import { countedAttendance, followUpIds } from './attendance.js'

// Hỏi thăm các bạn lâu không thấy. Vắng nhiều thì tính từ điểm danh, chỉ có dòng `member_follow_ups` khi có người bắt tay vào.

const DAY = 86_400_000
/** số buổi gần nhất hiện thành chấm */
const RECENT = 5
const DONE_SHOWN = 30
const MAX_REVIEW_DAYS = 180

const personSelect = { id: true, fullName: true, avatarUrl: true } satisfies Prisma.UserSelect
const followUpSelect = {
  id: true,
  source: true,
  reason: true,
  assignee: { select: personSelect },
  createdBy: { select: { fullName: true } },
  messagedAt: true,
  outcome: true,
  outcomeNote: true,
  reviewAt: true,
  closedAt: true,
  updatedAt: true,
} satisfies Prisma.MemberFollowUpSelect
const memberSelect = {
  ...personSelect,
  studentId: true,
  cohort: true,
  phoneNumber: true,
  memberStatus: true,
  department: { select: { id: true, name: true } },
} satisfies Prisma.UserSelect

/** Các bạn cần hỏi thăm và các lượt đã xong trong năm học, trong phạm vi ban của người xem. */
export async function listFollowUps(user: AuthUser, now = new Date()) {
  const scope = departmentScope(user)
  // Lời kể của bạn ấy, có khi là lý do xin nghỉ, chỉ Ban Chủ nhiệm đọc.
  const board = hasRole(user, 'BOARD')
  const range = schoolYearRange(schoolYearOf(now))
  const waiting = await followUpIds(scope, now)
  const [members, closed] = await Promise.all([
    db.user.findMany({
      where: { id: { in: waiting } },
      orderBy: [{ fullName: 'asc' }, { id: 'asc' }],
      select: { ...memberSelect, contact: { select: { doNotContactAt: true } }, followUps: { where: { closedAt: null }, orderBy: { createdAt: 'desc' }, take: 1, select: followUpSelect } },
    }),
    db.memberFollowUp.findMany({
      where: { closedAt: { gte: range.from }, userId: { notIn: waiting }, user: { ...scope, memberStatus: { in: ['ACTIVE', 'PAUSED'] } } },
      distinct: ['userId'],
      orderBy: [{ closedAt: 'desc' }, { id: 'desc' }],
      take: DONE_SHOWN,
      select: { ...followUpSelect, user: { select: memberSelect } },
    }),
  ])
  const [attendance, heads] = await Promise.all([
    countedAttendance([...waiting, ...closed.map((row) => row.user.id)], range),
    db.userRole.findMany({
      where: { role: 'DEPARTMENT_MANAGER', departmentId: { in: members.flatMap(({ department }) => department?.id ?? []) }, ...activeRoleWhere(now) },
      orderBy: [{ startsAt: 'asc' }, { id: 'asc' }],
      select: { departmentId: true, user: { select: personSelect } },
    }),
  ])

  const open = members.map(({ memberStatus, phoneNumber, contact, followUps: [followUp], ...member }) => ({
    ...member,
    // Bạn ấy đã nhờ đừng liên hệ thì không đưa số ra, để không nút nhắn nào mở được.
    phoneNumber: contact?.doNotContactAt ? null : phoneNumber,
    doNotContact: !!contact?.doNotContactAt,
    /** RETURN: tạm nghỉ đã tới ngày hẹn */
    source: followUp?.source ?? (memberStatus === 'PAUSED' ? ('RETURN' as const) : ('ABSENCE' as const)),
    reason: followUp?.reason ?? null,
    markedBy: followUp?.createdBy.fullName ?? null,
    /** cũ trước */
    recent: attendance
      .filter((item) => item.userId === member.id)
      .slice(0, RECENT)
      .reverse()
      .map(({ startAt, present }) => ({ startAt, present })),
    // Chưa ai nhận thì là việc của trưởng ban.
    assignee: followUp?.assignee ?? heads.find((head) => head.departmentId === member.department?.id && head.user.id !== member.id)?.user ?? null,
    messagedAt: followUp?.messagedAt ?? null,
    outcome: followUp?.outcome ?? null,
    outcomeNote: board ? (followUp?.outcomeNote ?? null) : null,
    reviewAt: followUp?.reviewAt ?? null,
    /** null khi chưa ai bắt tay vào */
    updatedAt: followUp?.updatedAt ?? null,
  }))
  const done = closed.map(({ user: { memberStatus: _status, phoneNumber: _phone, ...member }, ...row }) => ({
    ...member,
    source: row.source,
    markedBy: row.createdBy.fullName,
    assignee: row.assignee,
    outcome: row.outcome,
    outcomeNote: board ? row.outcomeNote : null,
    closedAt: row.closedAt!,
    /** buổi đầu tiên bạn ấy có mặt lại sau khi được nhắn */
    returnedAt: attendance.filter((item) => item.userId === member.id && item.present && item.startAt >= (row.messagedAt ?? row.closedAt!)).at(-1)?.startAt ?? null,
  }))
  return { open, done }
}

const recordSchema = z
  .strictObject({
    /** `updatedAt` của lượt đang xem, null khi chưa ai bắt tay vào */
    updatedAt: z.iso.datetime({ error: 'Tụi mình chưa rõ bạn đang sửa bản nào. Bạn tải lại trang rồi thử lại nhé.' }).nullable(),
    messaged: z.literal(true).optional(),
    outcome: z.enum(['BUSY_EXAM', 'BORED', 'CHANGE_DEPARTMENT', 'WANTS_PAUSE', 'OTHER'], { error: 'Bạn chọn phản hồi của bạn ấy giúp nhé.' }).optional(),
    note: z.string().trim().max(500, 'Ghi chú dài tối đa 500 ký tự.').default(''),
    /** không hẹn xem lại thì lượt hỏi thăm xong ở đây */
    reviewOn: z.iso.date('Bạn chọn ngày xem lại giúp nhé.').nullish(),
  })
  .refine(({ messaged, outcome }) => messaged || outcome, { path: ['outcome'], message: 'Bạn chọn phản hồi của bạn ấy giúp nhé.' })

function reviewDate(reviewOn: string, now: Date) {
  const at = startOfVnDay(reviewOn)
  if (reviewOn <= vnDay(now)) throw fieldError('reviewOn', 'Bạn chọn một ngày sau hôm nay nhé.')
  if (at.getTime() > now.getTime() + MAX_REVIEW_DAYS * DAY) throw fieldError('reviewOn', 'Bạn hẹn xem lại trong vòng 6 tháng tới nhé.')
  return at
}

/** Ghi đã nhắn, hoặc ghi phản hồi của bạn ấy. Muốn nghỉ một kỳ thì chuyển tạm nghỉ trong cùng transaction. */
export async function recordFollowUp(request: FastifyRequest, userId: string, now = new Date()) {
  const input = recordSchema.parse(request.body)
  const actorId = currentUser(request).id
  if (actorId === userId) throw forbidden('Lượt này hỏi thăm chính bạn, nên bạn nhờ một bạn khác trong Ban Chủ nhiệm ghi giúp nhé.')
  const reviewAt = input.reviewOn ? reviewDate(input.reviewOn, now) : null

  return db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM users WHERE id = ${userId} FOR UPDATE`
    const user = await tx.user.findUnique({
      where: { id: userId },
      select: { memberStatus: true, contact: { select: { doNotContactAt: true } }, followUps: { where: { closedAt: null }, orderBy: { createdAt: 'desc' }, take: 1, select: { id: true, updatedAt: true, assigneeId: true } } },
    })
    if (!user) throw notFound()
    if (input.messaged && user.contact?.doNotContactAt) throw conflict('Bạn ấy đã nhờ CLB đừng liên hệ. Bạn gặp trực tiếp ở buổi sinh hoạt rồi hỏi thăm nhé.')
    const current = user.followUps[0]
    if ((current?.updatedAt.getTime() ?? null) !== (input.updatedAt === null ? null : Date.parse(input.updatedAt))) throw conflict('Có người vừa ghi lượt hỏi thăm này. Bạn tải lại để xem bản mới nhất nhé.')
    if (!current && !(await followUpIds({ id: userId }, now)).includes(userId)) throw conflict('Bạn này không còn trong danh sách cần hỏi thăm nữa. Bạn tải lại để xem nhé.')

    const log = (action: AuditActionName, metadata: Record<string, unknown>) =>
      audit(request, { action, targetType: 'USER', targetId: userId, category: AuditCategory.BUSINESS, result: AuditResult.SUCCESS, reason: null, metadata }, tx)

    const pausing = input.outcome === 'WANTS_PAUSE'
    if (pausing) {
      if (user.memberStatus !== 'ACTIVE') throw conflict('Bạn này đang tạm nghỉ rồi, nên không cần chuyển nữa.')
      await tx.user.update({ where: { id: userId }, data: { memberStatus: 'PAUSED' } })
      // Lịch tạm nghỉ đã hẹn trước không còn cần nữa.
      await tx.memberStatusChange.deleteMany({ where: { userId, action: 'PAUSE', appliedAt: null } })
      await tx.memberStatusChange.create({ data: { userId, action: 'PAUSE', reasonKind: 'OTHER', note: input.note || null, effectiveAt: now, returnAt: reviewAt, appliedAt: now, createdById: actorId } })
      await log(AUDIT_ACTIONS.MEMBER_CHANGE_STATUS, { change: 'PAUSE', oldStatus: user.memberStatus, newStatus: 'PAUSED' })
    }

    const closed = !!input.outcome && (pausing || !reviewAt)
    const data = {
      assigneeId: current?.assigneeId ?? actorId,
      ...(input.messaged ? { messagedAt: now } : {}),
      ...(input.outcome ? { outcome: input.outcome, outcomeNote: input.note || null, reviewAt, closedAt: closed ? now : null } : {}),
    }
    const select = { updatedAt: true }
    const saved = current
      ? await tx.memberFollowUp.update({ where: { id: current.id }, data, select })
      : await tx.memberFollowUp.create({ data: { ...data, userId, source: user.memberStatus === 'PAUSED' ? 'MANUAL' : 'ABSENCE', createdById: actorId }, select })
    // Lời kể của bạn ấy không chép vào nhật ký.
    await log(AUDIT_ACTIONS.FOLLOW_UP_UPDATE, { step: input.outcome ? 'recorded' : 'messaged', closed })
    return { updatedAt: saved.updatedAt, closed }
  })
}
