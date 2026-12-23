import type { FastifyRequest } from 'fastify'
import { z } from 'zod'

import { db } from '../../db/client.js'
import { Prisma } from '../../db/generated/client.js'
import { conflict, forbidden, notFound } from '../../lib/errors.js'
import { vnDay } from '../../lib/vnTime.js'
import { AUDIT_ACTIONS, audit, type AuditActionName, AuditCategory, AuditResult } from '../audit/service.js'
import { currentUser, hasRole } from '../auth/rbac.js'
import { adminEventSelect, assertDepartmentAcceptsEvents, guestsBefore, notifyMembers, toAdminEvent, transitionDenied, uniqueSlug } from './service.js'

// Các việc quanh vòng đời một buổi ngoài công bố, hủy, lưu trữ: gửi duyệt, hoãn, lấy lại, lặp lại, báo cho khách.

const DAY_MS = 86_400_000
/** Buổi đã hủy lấy lại được trong ngần này ngày (BR-23). */
export const RESTORE_DAYS = 30

const done = (request: FastifyRequest, action: AuditActionName, targetId: string, extra: { reason?: string | null; metadata?: Record<string, unknown> }, tx: Prisma.TransactionClient) =>
  audit(request, { action, targetType: 'EVENT', targetId, category: AuditCategory.BUSINESS, result: AuditResult.SUCCESS, ...extra }, tx)

/** Quản lý ban gửi Ban Chủ nhiệm duyệt bản nháp của buổi cả CLB hoặc mở cho sinh viên. Gửi lại nhiều lần không đổi gì thêm. */
export async function requestPublish(id: string) {
  const { count } = await db.event.updateMany({
    where: { id, status: 'DRAFT', audience: { not: 'DEPARTMENT' }, publishRequestedAt: null },
    data: { publishRequestedAt: new Date() },
  })
  const event = await db.event.findUnique({ where: { id }, select: adminEventSelect })
  if (!event) throw notFound('Tụi mình không tìm thấy buổi này.')
  if (count === 0 && event.audience === 'DEPARTMENT') throw conflict('Buổi trong ban thì bạn công bố được luôn, không cần gửi duyệt.')
  if (count === 0 && event.status !== 'DRAFT') throw conflict('Buổi này không còn là bản nháp nên không cần gửi duyệt nữa.')
  return toAdminEvent(event)
}

export const postponeSchema = z.object({ reason: z.string().trim().max(500).optional() })

/** Hoãn buổi đang công bố: trạng thái giữ nguyên, chỗ đã giữ còn đó, đặt giờ mới thì hết hoãn. */
export async function postponeEvent(request: FastifyRequest, id: string, rawBody: unknown) {
  const reason = postponeSchema.parse(rawBody ?? {}).reason || null
  const user = currentUser(request)
  return db.$transaction(async (tx) => {
    // Khóa trước rồi mới lấy giờ báo, để ai giữ chỗ ngay trước đó cũng nằm trong danh sách cần báo.
    await tx.$queryRaw`SELECT id FROM events WHERE id = ${id} FOR UPDATE`
    const now = new Date()
    const { count } = await tx.event.updateMany({
      where: { id, status: 'PUBLISHED', postponedAt: null, endAt: { gte: now } },
      data: { postponedAt: now, postponeReason: reason, noticeAt: now },
    })
    const event = await tx.event.findUnique({ where: { id }, select: adminEventSelect })
    if (!event) throw notFound('Tụi mình không tìm thấy buổi này.')
    if (count === 0) {
      const why = event.status !== 'PUBLISHED' ? 'Chỉ buổi đang công bố mới hoãn được.' : event.postponedAt ? 'Buổi này đang hoãn rồi.' : 'Buổi này đã diễn ra nên không hoãn được nữa.'
      await transitionDenied(request, AUDIT_ACTIONS.EVENT_POSTPONE, id, why)
      throw conflict(why)
    }
    await notifyMembers(tx, 'EVENT_TIME_CHANGED', id, user.id)
    await done(request, AUDIT_ACTIONS.EVENT_POSTPONE, id, { reason, metadata: { startAt: event.startAt, registered: event._count.registrations } }, tx)
    return toAdminEvent(event)
  })
}

/**
 * Lấy lại buổi đã hủy trong 30 ngày: về Bản nháp, chỗ đã giữ còn nguyên, không tự báo ai (BR-23). Quyền như công bố: buổi
 * trong ban thì quản lý ban, còn lại chỉ Ban Chủ nhiệm.
 */
export async function restoreEvent(request: FastifyRequest, id: string) {
  const user = currentUser(request)
  return db.$transaction(async (tx) => {
    const current = await tx.event.findUnique({ where: { id }, select: { status: true, audience: true, cancelledAt: true } })
    if (!current) throw notFound('Tụi mình không tìm thấy buổi này.')
    if (current.audience !== 'DEPARTMENT' && !hasRole(user, 'BOARD')) {
      await transitionDenied(request, AUDIT_ACTIONS.EVENT_RESTORE, id, 'Chỉ Ban Chủ nhiệm lấy lại được buổi cả CLB hoặc công khai')
      throw forbidden('Buổi này do Ban Chủ nhiệm công bố, nên bạn nhờ Ban Chủ nhiệm khôi phục giúp nhé.')
    }
    const { count } = await tx.event.updateMany({
      where: { id, status: 'CANCELLED', cancelledAt: { gte: new Date(Date.now() - RESTORE_DAYS * DAY_MS) } },
      data: { status: 'DRAFT', cancelReason: null, cancelledAt: null, noticeAt: null, publishRequestedAt: null, postponedAt: null, postponeReason: null },
    })
    if (count === 0) {
      const why = current.status === 'CANCELLED' ? `Buổi này đã hủy quá ${RESTORE_DAYS} ngày nên không khôi phục được nữa.` : 'Chỉ buổi đã hủy mới khôi phục được.'
      await transitionDenied(request, AUDIT_ACTIONS.EVENT_RESTORE, id, why)
      throw conflict(why)
    }
    // Thư báo hủy còn đang chờ gửi thì dừng lại, vì buổi không còn hủy nữa.
    await tx.notificationDelivery.updateMany({
      where: { type: 'EVENT_CANCELLED', refType: 'EVENT', refId: id, status: { in: ['PENDING', 'RETRY'] } },
      data: { status: 'FAILED', lastError: 'Buổi đã được khôi phục nên không gửi thư báo hủy', lockedAt: null },
    })
    const event = await tx.event.findUniqueOrThrow({ where: { id }, select: adminEventSelect })
    await done(request, AUDIT_ACTIONS.EVENT_RESTORE, id, { metadata: { registered: event._count.registrations } }, tx)
    return toAdminEvent(event)
  })
}

export const repeatSchema = z.object({
  dates: z
    .array(z.iso.date())
    .min(1, 'Bạn chọn ít nhất một ngày nhé.')
    .max(30, 'Mỗi lần tạo tối đa 30 buổi.')
    .transform((dates) => [...new Set(dates)].sort())
    .refine((dates) => dates[0]! >= vnDay(new Date()), 'Có ngày đã qua trong danh sách. Bạn bỏ ngày đó rồi thử lại nhé.'),
  seriesName: z.string().trim().min(1, 'Bạn đặt tên chuỗi giúp tụi mình nhé.').max(100),
})

const shifted = (value: Date | null, by: number) => value && new Date(value.getTime() + by)

/** Lặp lại một buổi vào nhiều ngày, cùng giờ: mỗi ngày một bản nháp trong cùng chuỗi. Ngày chuỗi đã có buổi thì bỏ qua. */
export async function repeatEvent(request: FastifyRequest, id: string, rawBody: unknown) {
  const user = currentUser(request)
  const { dates, seriesName } = repeatSchema.parse(rawBody)

  return db.$transaction(
    async (tx) => {
      // Khóa buổi gốc: bấm hai lần thì lần sau thấy các buổi lần trước vừa tạo.
      await tx.$queryRaw`SELECT id FROM events WHERE id = ${id} FOR UPDATE`
      const source = await tx.event.findUnique({ where: { id }, include: { organizers: { select: { userId: true, label: true, isLead: true } } } })
      if (!source) throw notFound('Tụi mình không tìm thấy buổi này.')
      if (source.departmentId) await assertDepartmentAcceptsEvents(tx, source.departmentId)

      const siblings = await tx.event.findMany({
        where: { seriesName, departmentId: source.departmentId, status: { notIn: ['CANCELLED', 'ARCHIVED'] } },
        select: { startAt: true },
      })
      const taken = new Set([source, ...siblings].map((event) => vnDay(event.startAt)))
      const created: { id: string; startAt: Date }[] = []
      for (const date of dates.filter((day) => !taken.has(day))) {
        const by = Date.parse(date) - Date.parse(vnDay(source.startAt))
        const event = await tx.event.create({
          data: {
            title: source.title,
            slug: await uniqueSlug(source.title, tx),
            description: source.description,
            coverImageUrl: source.coverImageUrl,
            eventType: source.eventType,
            audience: source.audience,
            departmentId: source.departmentId,
            contactPoint: source.contactPoint,
            createdById: user.id,
            location: source.location,
            onlineUrl: source.onlineUrl,
            startAt: new Date(source.startAt.getTime() + by),
            endAt: new Date(source.endAt.getTime() + by),
            registrationOpensAt: shifted(source.registrationOpensAt, by),
            registrationClosesAt: shifted(source.registrationClosesAt, by),
            qualifierStartAt: shifted(source.qualifierStartAt, by),
            qualifierEndAt: shifted(source.qualifierEndAt, by),
            rulesFileId: source.rulesFileId,
            capacity: source.capacity,
            allowGuestRegistration: source.allowGuestRegistration,
            summary: source.summary,
            agenda: source.agenda,
            speaker: source.speaker,
            speakerNote: source.speakerNote,
            arriveAt: shifted(source.arriveAt, by),
            bringNote: source.bringNote,
            mapUrl: source.mapUrl,
            groupUrl: source.groupUrl,
            partner: source.partner ?? Prisma.DbNull,
            clubRole: source.clubRole,
            questions: source.questions ?? [],
            surveyEnabled: source.surveyEnabled,
            guestCertificate: source.guestCertificate,
            teamSize: source.teamSize,
            seriesName,
            organizers: { create: source.organizers },
          },
          select: { id: true, startAt: true },
        })
        created.push(event)
      }
      // Buổi gốc chưa thuộc chuỗi nào thì vào cùng chuỗi mới.
      if (!source.seriesName) await tx.event.update({ where: { id }, data: { seriesName } })
      return { created, skipped: dates.filter((day) => taken.has(day)) }
    },
    { timeout: 30_000 },
  )
}

/** Khách học hay làm ở đâu, gộp thành một dòng. */
function affiliationOf(guest: { guestKind: string | null; guestSchool: string | null; guestClass: string | null; guestCohort: string | null }) {
  if (guest.guestKind === 'UMT') return ['UMT', guest.guestClass ?? guest.guestCohort].filter(Boolean).join(', ')
  if (guest.guestKind === 'WORKING') return 'Đang đi làm'
  return guest.guestSchool ?? 'Khách'
}

/** Ai cần báo sau lần đổi giờ, hoãn hoặc hủy gần nhất: số thành viên (báo chung ở nhóm) và từng khách. */
export async function getEventNotices(id: string) {
  const event = await db.event.findUnique({ where: { id }, select: { noticeAt: true } })
  if (!event) throw notFound('Tụi mình không tìm thấy buổi này.')
  const { noticeAt } = event
  if (!noticeAt) return { noticeAt: null, memberCount: 0, guests: [] }
  const [memberCount, rows] = await Promise.all([
    db.eventRegistration.count({ where: { eventId: id, status: 'REGISTERED', userId: { not: null } } }),
    db.eventRegistration.findMany({
      where: guestsBefore(id, noticeAt),
      orderBy: [{ registeredAt: 'asc' }, { id: 'asc' }],
      take: 1000,
      select: { id: true, guestFullName: true, guestEmail: true, guestPhone: true, guestKind: true, guestSchool: true, guestClass: true, guestCohort: true, notifiedAt: true },
    }),
  ])
  return {
    noticeAt,
    memberCount,
    guests: rows.map((row) => ({
      id: row.id,
      fullName: row.guestFullName ?? 'Khách',
      affiliation: affiliationOf(row),
      phone: row.guestPhone,
      email: row.guestEmail,
      notified: row.notifiedAt !== null && row.notifiedAt >= noticeAt,
    })),
  }
}

/** `noticeAt` là lần đổi mà tin vừa nhắn nói tới. */
const noticedSchema = z.object({ noticeAt: z.iso.datetime({ offset: true }).transform((value) => new Date(value)) })

/** Đánh dấu đã nhắn cho một khách. Buổi vừa đổi tiếp thì tin đã nhắn là tin cũ: 409 để người gửi đọc lại. */
export async function markNoticed(id: string, registrationId: string, rawBody: unknown) {
  const { noticeAt } = noticedSchema.parse(rawBody)
  const event = await db.event.findUnique({ where: { id }, select: { noticeAt: true } })
  if (!event) throw notFound('Tụi mình không tìm thấy buổi này.')
  if (!event.noticeAt) throw conflict('Buổi này chưa có thay đổi nào cần báo.')
  if (event.noticeAt.getTime() !== noticeAt.getTime()) throw conflict('Buổi này vừa đổi thêm lần nữa. Bạn tải lại để lấy tin mới rồi nhắn giúp tụi mình nhé.')
  const { count } = await db.eventRegistration.updateMany({ where: { id: registrationId, ...guestsBefore(id, event.noticeAt) }, data: { notifiedAt: new Date() } })
  if (count === 0) throw notFound('Tụi mình không tìm thấy khách này trong danh sách giữ chỗ.')
  return { id: registrationId, notified: true }
}
