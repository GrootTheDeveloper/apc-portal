import { z } from 'zod'

import { db } from '../../db/client.js'
import { notFound } from '../../lib/errors.js'
import { pageArgs, pageQuery, toPage } from '../../lib/pagination.js'
import type { AuthUser } from '../auth/rbac.js'
import type { PraiseContent } from '../certificates/service.js'
import { reopenedAsBefore } from '../events/scheduleChange.js'
import { memberVisibleWhere } from '../events/service.js'
import { authorSelect, LEFT_NAME, toAuthor, VISIBLE_COMMENT, visibleWhere } from '../feed/visibility.js'
import type { NoticeType } from './notify.js'

// Chỉ xét 100 thông báo mới nhất của mỗi người, đủ cho vài tháng; cần xa hơn thì chuyển sang đọc theo trang.
const LIMIT = 100
const EXCERPT = 140

export const readSchema = z.union([
  z.strictObject({ ids: z.array(z.string().min(1).max(64)).min(1).max(LIMIT) }),
  z.strictObject({ all: z.literal(true) }),
])

const excerpt = (text: string) => (text.length > EXCERPT ? `${text.slice(0, EXCERPT).trimEnd()}…` : text)

/**
 * Nội dung hiện tại của các đối tượng, theo khóa `loại:id`. Quyền xem được kiểm lại ở đây: bài đã ẩn, sự kiện không còn
 * trong phạm vi, giấy đã thu hồi thì không có trong kết quả, và thông báo về nó cũng thôi hiện, thôi đếm.
 */
async function loadTargets(user: AuthUser, rows: { type: string; refId: string }[]) {
  const ids = (...types: NoticeType[]) => rows.filter((row) => types.includes(row.type as NoticeType)).map((row) => row.refId)
  const eventIds = ids('EVENT_TIME_CHANGED', 'EVENT_CANCELLED')
  const [comments, posts, events, invite, certificates, requests, tasks, appeals, handovers, achievements] = await Promise.all([
    db.feedComment.findMany({
      where: { id: { in: ids('COMMENT_REPLY') }, ...VISIBLE_COMMENT, post: visibleWhere(user) },
      select: { id: true, body: true, postId: true },
    }),
    db.feedPost.findMany({
      where: { id: { in: ids('DEPARTMENT_POST') }, ...visibleWhere(user) },
      select: { id: true, body: true, department: { select: { name: true } } },
    }),
    db.event.findMany({
      where: { id: { in: eventIds }, ...memberVisibleWhere(user) },
      select: { id: true, title: true, status: true, startAt: true, previousStartAt: true, postponedAt: true, cancelReason: true },
    }),
    ids('FEATURE_INVITE').length > 0
      ? db.faceCard.findFirst({ where: { userId: user.id, invitedAt: { not: null }, answeredAt: null }, select: { id: true } })
      : null,
    db.certificate.findMany({
      where: { id: { in: ids('CERTIFICATE_READY') }, userId: user.id, revokedAt: null },
      select: { id: true, kind: true, content: true, registration: { select: { event: { select: { title: true, startAt: true } } } } },
    }),
    db.dataRequest.findMany({
      where: { id: { in: ids('DATA_REQUEST_DONE') }, requesterId: user.id, status: { in: ['COMPLETED', 'REJECTED'] } },
      select: { id: true, type: true, status: true, result: true, rejectReason: true },
    }),
    db.departmentTask.findMany({
      where: { id: { in: ids('TASK_ASSIGNED') }, assigneeId: user.id, archivedAt: null },
      select: { id: true, title: true, dueAt: true, event: { select: { title: true } } },
    }),
    db.eventRegistration.findMany({
      where: { userId: user.id, eventId: { in: ids('APPEAL_ANSWERED') }, appealResolvedAt: { not: null }, event: memberVisibleWhere(user) },
      select: { eventId: true, attendanceStatus: true, event: { select: { title: true } } },
    }),
    db.handover.findMany({
      where: { id: { in: ids('HANDOVER_ASSIGNED') }, status: { not: 'DRAFT' }, items: { some: { toUserId: user.id } } },
      select: { id: true, year: true, effectiveAt: true, _count: { select: { items: { where: { toUserId: user.id, acceptedAt: null } } } } },
    }),
    db.achievement.findMany({
      where: { id: { in: ids('ACHIEVEMENT_APPROVED', 'ACHIEVEMENT_RETURNED') }, userId: user.id, status: { in: ['APPROVED', 'RETURNED'] } },
      select: { id: true, title: true, status: true, reviewNote: true },
    }),
  ])

  // Hoãn rồi mở lại đúng giờ cũ thì chuông không được nói là đổi giờ.
  const kept = new Set((await Promise.all(events.map(async ({ id }) => ((await reopenedAsBefore(id)) ? id : [])))).flat())

  const targets = new Map<string, Record<string, unknown>>()
  const put = (type: NoticeType, id: string, data: Record<string, unknown>) => targets.set(`${type}:${id}`, data)
  for (const row of comments) put('COMMENT_REPLY', row.id, { postId: row.postId, body: excerpt(row.body) })
  for (const row of posts) put('DEPARTMENT_POST', row.id, { postId: row.id, body: excerpt(row.body), departmentName: row.department?.name ?? null })
  for (const row of events) {
    const event = { eventId: row.id, title: row.title }
    // Đổi giờ rồi hủy thì chỉ còn thông báo hủy.
    if (row.status === 'CANCELLED') put('EVENT_CANCELLED', row.id, { ...event, reason: row.cancelReason })
    else put('EVENT_TIME_CHANGED', row.id, { ...event, startAt: row.startAt, previousStartAt: row.previousStartAt, postponed: row.postponedAt !== null, moved: !kept.has(row.id) })
  }
  if (invite) put('FEATURE_INVITE', user.id, {})
  for (const row of certificates) {
    const { year, term } = (row.content ?? {}) as Partial<PraiseContent>
    put('CERTIFICATE_READY', row.id, { certificateId: row.id, title: row.registration?.event.title ?? null, startAt: row.registration?.event.startAt ?? null, praise: row.kind === 'PRAISE' ? { year, term } : null })
  }
  for (const row of requests) {
    put('DATA_REQUEST_DONE', row.id, { requestId: row.id, requestType: row.type, status: row.status, note: row.status === 'REJECTED' ? row.rejectReason : row.result })
  }
  for (const row of tasks) put('TASK_ASSIGNED', row.id, { title: row.title, dueAt: row.dueAt, eventTitle: row.event?.title ?? null })
  for (const row of appeals) put('APPEAL_ANSWERED', row.eventId, { eventId: row.eventId, title: row.event.title, accepted: row.attendanceStatus === 'PRESENT' })
  for (const row of handovers) put('HANDOVER_ASSIGNED', row.id, { year: row.year, effectiveAt: row.effectiveAt, waiting: row._count.items })
  for (const row of achievements) {
    if (row.status === 'APPROVED') put('ACHIEVEMENT_APPROVED', row.id, { title: row.title })
    else put('ACHIEVEMENT_RETURNED', row.id, { title: row.title, note: row.reviewNote })
  }
  return targets
}

/** Thông báo của chính mình, mới nhất trước, kèm số chưa đọc (chỉ đếm cái còn mở được). */
export async function listNotices(user: AuthUser, rawQuery: unknown) {
  const query = pageQuery.parse(rawQuery)
  const rows = await db.memberNotice.findMany({
    where: { userId: user.id },
    select: { id: true, type: true, refId: true, readAt: true, createdAt: true, actor: { select: authorSelect } },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    take: LIMIT,
  })
  const targets = await loadTargets(user, rows)
  const items = rows.flatMap(({ refId, readAt, actor, ...row }) => {
    const data = targets.get(`${row.type}:${refId}`)
    if (!data) return []
    const author = actor && toAuthor(actor)
    // Người đã rời thì không nêu tên.
    return [{ ...row, read: readAt !== null, actor: author && author.name !== LEFT_NAME ? { name: author.name, avatarUrl: author.avatarUrl } : null, data }]
  })
  const { skip, take } = pageArgs(query)
  return { ...toPage(items.slice(skip, skip + take), items.length, query), unreadCount: items.filter((item) => !item.read).length }
}

/** Đánh dấu đã đọc vài cái hoặc tất cả. Có mã không phải của mình thì 404, không đổi gì. */
export async function markRead(user: AuthUser, rawInput: unknown) {
  const input = readSchema.parse(rawInput)
  const where = { userId: user.id, ...('ids' in input ? { id: { in: input.ids } } : {}) }
  if ('ids' in input && (await db.memberNotice.count({ where })) !== new Set(input.ids).size) throw notFound('Có thông báo không còn nữa. Bạn tải lại trang rồi thử lại nhé.')
  await db.memberNotice.updateMany({ where: { ...where, readAt: null }, data: { readAt: new Date() } })
  return { ok: true }
}
