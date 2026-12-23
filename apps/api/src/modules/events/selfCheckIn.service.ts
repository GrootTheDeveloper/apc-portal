import type { FastifyRequest } from 'fastify'
import { z } from 'zod'

import { db } from '../../db/client.js'
import type { Prisma } from '../../db/generated/client.js'
import { conflict, notFound } from '../../lib/errors.js'
import { publicCode } from '../../lib/ids.js'
import { givenName } from '../../lib/names.js'
import { AUDIT_ACTIONS, audit, AuditCategory, AuditResult } from '../audit/service.js'
import { currentUser } from '../auth/rbac.js'
import { recordConsent } from '../consent/service.js'
import { enqueueEmail } from '../email/service.js'
import { lockEvent } from './attendance.service.js'
import { checkInBlocked, checkInSelect } from './checkIn.service.js'
import { memberVisibleWhere, needsNoSeat, publicVisible } from './service.js'

// Người tới buổi tự ghi có mặt bằng mã 6 số (EVT-16). Mã KHÔNG được vào log hay audit. Gửi lại không ghi lần hai và giữ
// nguyên giờ vào lần đầu.

const WRONG_CODE = 'Mã này chưa khớp, bạn xem lại 6 số trên màn chiếu giúp tụi mình nhé.'
// Buổi nội bộ và mã không có thật nhận cùng một câu, để khách không dò ra buổi nội bộ.
const WRONG_CODE_GUEST = `${WRONG_CODE} Nếu bạn là thành viên APC, bạn đăng nhập rồi thử lại nha.`

const codeSchema = z.object({
  code: z
    .string()
    .transform((value) => value.replace(/\s/g, ''))
    .pipe(z.string().regex(/^\d{6}$/, 'Mã gồm đúng 6 số, bạn xem lại trên màn chiếu nhé.')),
  /** buổi đã tra được trước đó, để báo đúng "đã chốt" khi mã vừa bị hủy */
  eventId: z.string().min(1).max(64).optional(),
})

const eventSelect = {
  id: true,
  title: true,
  location: true,
  onlineUrl: true,
  audience: true,
  capacity: true,
  allowGuestRegistration: true,
  guestCertificate: true,
  ...checkInSelect,
} satisfies Prisma.EventSelect
type FoundEvent = Prisma.EventGetPayload<{ select: typeof eventSelect }>

async function findByCode({ code, eventId }: z.infer<typeof codeSchema>, visible: Prisma.EventWhereInput, wrong: string) {
  const byCode = eventId ? { id: eventId, OR: [{ checkInCode: code }, { attendanceFinalizedAt: { not: null } }] } : { checkInCode: code }
  const event = await db.event.findFirst({ where: { AND: [visible, byCode] }, select: eventSelect })
  if (!event) throw notFound(wrong)
  return event
}

/** `reason` cho web chọn màn: buổi đã chốt có lối báo lại, các trường hợp khác chỉ cần đọc câu giải thích. */
function assertOpen(event: Prisma.EventGetPayload<{ select: typeof checkInSelect }> & { id: string }) {
  const message = checkInBlocked(event)
  if (message) throw conflict(message, { reason: event.attendanceFinalizedAt ? 'finalized' : 'unavailable', eventId: event.id })
}

const toEventInfo = (event: FoundEvent) => ({
  id: event.id,
  title: event.title,
  startAt: event.startAt,
  location: event.location,
  isOnline: event.onlineUrl !== null,
})

const auditSelf = (
  actor: FastifyRequest | { service: string },
  tx: Prisma.TransactionClient,
  registrationId: string,
  metadata: { eventId: string; previousStatus: string | null; added?: true },
) =>
  audit(
    actor,
    {
      action: AUDIT_ACTIONS.EVENT_CHECKIN,
      targetType: 'EVENT_REGISTRATION',
      targetId: registrationId,
      category: AuditCategory.BUSINESS,
      result: AuditResult.SUCCESS,
      metadata: { ...metadata, attendanceStatus: 'PRESENT', self: true },
    },
    tx,
  )

const seatSelect = { id: true, status: true, attendanceStatus: true, checkedInAt: true } satisfies Prisma.EventRegistrationSelect
type Seat = Prisma.EventRegistrationGetPayload<{ select: typeof seatSelect }>
const isPresent = (seat: Seat | null): seat is Seat & { status: 'REGISTERED'; attendanceStatus: 'PRESENT' } =>
  seat?.status === 'REGISTERED' && seat.attendanceStatus === 'PRESENT'

// ─── THÀNH VIÊN ─────────────────────────────────────────────────────────────

/** Quét mã xong thì xem mình đang ở buổi nào trước khi bấm. Buổi ngoài phạm vi xem trả cùng 404 với mã sai. */
export async function lookupMemberCheckIn(request: FastifyRequest, rawBody: unknown) {
  const user = currentUser(request)
  const event = await findByCode(codeSchema.parse(rawBody), memberVisibleWhere(user), WRONG_CODE)
  const seat = await db.eventRegistration.findUnique({ where: { eventId_userId: { eventId: event.id, userId: user.id } }, select: seatSelect })
  if (!isPresent(seat)) assertOpen(event)
  return {
    event: toEventInfo(event),
    seat: needsNoSeat(event) ? ('free' as const) : seat?.status === 'REGISTERED' ? ('held' as const) : ('none' as const),
    present: isPresent(seat),
    checkedInAt: isPresent(seat) ? seat.checkedInAt : null,
  }
}

/** Ghi có mặt cho chính mình. Chưa giữ chỗ vẫn được, kể cả khi hết chỗ: bạn ấy đã ở trong phòng. */
export async function checkInMember(request: FastifyRequest, rawBody: unknown) {
  const user = currentUser(request)
  const found = await findByCode(codeSchema.parse(rawBody), memberVisibleWhere(user), WRONG_CODE)

  const result = await db.$transaction(async (tx) => {
    const event = await lockEvent(tx, found.id)
    const key = { eventId: found.id, userId: user.id }
    const seat = await tx.eventRegistration.findUnique({ where: { eventId_userId: key }, select: seatSelect })
    if (isPresent(seat)) return { first: false, checkedInAt: seat.checkedInAt }
    assertOpen(event)

    const now = new Date()
    const present = { attendanceStatus: 'PRESENT' as const, checkedInAt: now }
    const held = seat?.status === 'REGISTERED'
    const saved = await tx.eventRegistration.upsert({
      where: { eventId_userId: key },
      create: { ...key, ...present, registrationCode: publicCode() },
      update: held ? present : { ...present, status: 'REGISTERED', cancelledAt: null, registeredAt: now, registrationCode: publicCode() },
      select: seatSelect,
    })
    await auditSelf(request, tx, saved.id, { eventId: found.id, previousStatus: held ? seat.attendanceStatus : null, ...(held ? {} : { added: true as const }) })
    return { first: true, checkedInAt: saved.checkedInAt }
  })

  const presentCount = await db.eventRegistration.count({ where: { userId: user.id, status: 'REGISTERED', attendanceStatus: 'PRESENT' } })
  return { ...result, event: toEventInfo(found), presentCount }
}

// ─── KHÁCH ──────────────────────────────────────────────────────────────────

const consent = z.boolean().refine((value) => value, 'Bạn đánh dấu ô đồng ý trước để tụi mình ghi tên giúp bạn nhé.')
const guestBase = {
  fullName: z.string().trim().min(1, 'Bạn điền họ tên giúp tụi mình nhé.').max(100),
  consent,
  /** cho CLB giữ email để mời lần sau */
  keepContact: z.boolean().default(false),
}

/** Khách chưa giữ chỗ: chỉ hỏi MSSV và lớp khi học UMT, chỉ hỏi tên trường khi học trường khác (EVT-10). */
export const guestInfoSchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('UMT'),
    ...guestBase,
    studentId: z
      .string()
      .trim()
      .min(1, { error: 'Bạn điền mã số sinh viên giúp tụi mình nhé.', abort: true })
      .regex(/^[A-Za-z0-9-]{4,20}$/, 'MSSV gồm 4 tới 20 chữ cái, chữ số, bạn xem lại giúp tụi mình nhé.'),
    className: z.string().trim().min(1, 'Bạn điền lớp giúp tụi mình nhé.').max(50),
  }),
  z.object({ kind: z.literal('OTHER_SCHOOL'), ...guestBase, school: z.string().trim().min(1, 'Bạn điền tên trường giúp tụi mình nhé.').max(150) }),
  z.object({ kind: z.literal('WORKING'), ...guestBase }),
])

const guestCheckInSchema = codeSchema.extend({
  email: z
    .string()
    .trim()
    .pipe(z.email().max(120))
    .transform((value) => value.toLowerCase()),
  /** kiểm bằng guestInfoSchema ở bước sau, để lỗi mang đúng tên ô */
  guest: z.unknown().optional(),
})

/** Khách kiểm mã trước khi điền email. Chỉ buổi công khai. */
export async function lookupGuestCheckIn(rawBody: unknown) {
  const event = await findByCode(codeSchema.parse(rawBody), publicVisible, WRONG_CODE_GUEST)
  assertOpen(event)
  return { event: toEventInfo(event) }
}

const SELF = { service: 'self-check-in' }

/**
 * Khách tự ghi có mặt. Đã giữ chỗ thì chỉ cần email và KHÔNG nhận lại mã vé: ai trong phòng cũng gõ được email của người
 * khác. Chưa giữ chỗ thì trả NEEDS_INFO, gửi lại kèm `guest` để giữ chỗ và ghi có mặt cùng lúc; mã chỉ trả cho lượt vừa tạo.
 */
export async function checkInGuest(rawBody: unknown) {
  const input = guestCheckInSchema.parse(rawBody)
  const guest = input.guest === undefined ? null : guestInfoSchema.parse(input.guest)
  const found = await findByCode(input, publicVisible, WRONG_CODE_GUEST)

  return db.$transaction(async (tx) => {
    const event = await lockEvent(tx, found.id)
    assertOpen(event)
    const key = { eventId: found.id, guestEmail: input.email }
    const seat = await tx.eventRegistration.findUnique({ where: { eventId_guestEmail: key }, select: { ...seatSelect, guestFullName: true } })
    const done = (row: { guestFullName: string | null; checkedInAt: Date | null }, registrationCode: string | null) => ({
      status: 'PRESENT' as const,
      event: toEventInfo(found),
      name: givenName(row.guestFullName ?? 'Bạn'),
      checkedInAt: row.checkedInAt,
      registrationCode,
      guestCertificate: found.guestCertificate,
    })
    if (isPresent(seat)) return done(seat, null)

    const now = new Date()
    const present = { attendanceStatus: 'PRESENT' as const, checkedInAt: now }
    if (seat?.status === 'REGISTERED') {
      const saved = await tx.eventRegistration.update({ where: { id: seat.id }, data: present, select: { guestFullName: true, checkedInAt: true } })
      await auditSelf(SELF, tx, seat.id, { eventId: found.id, previousStatus: seat.attendanceStatus })
      return done(saved, null)
    }

    const refuse = (reason: string, message: string) => conflict(message, { reason, eventId: found.id })
    if (!found.allowGuestRegistration) {
      throw refuse('members_only', 'Email này chưa giữ chỗ, mà buổi này chỉ nhận thành viên APC. Bạn gặp ban tổ chức ở bàn đón khách giúp tụi mình nhé.')
    }
    if (event.capacity !== null && (await tx.eventRegistration.count({ where: { eventId: found.id, status: 'REGISTERED' } })) >= event.capacity) {
      throw refuse('full', 'Email này chưa giữ chỗ, mà buổi thì đủ chỗ rồi. Bạn gặp ban tổ chức ở bàn đón khách để tụi mình sắp xếp giúp nhé.')
    }
    if (!guest) return { status: 'NEEDS_INFO' as const }

    const select = { id: true, guestFullName: true, checkedInAt: true, registrationCode: true }
    const fresh = { ...present, registrationCode: publicCode() }
    const saved = seat
      ? // Từng hủy chỗ: mở lại dòng cũ với mã mới và giữ thông tin đã lưu, vì chưa biết người gõ có phải chủ email không.
        await tx.eventRegistration.update({ where: { id: seat.id }, data: { ...fresh, status: 'REGISTERED', cancelledAt: null, registeredAt: now }, select })
      : await tx.eventRegistration.create({
          data: {
            ...key,
            ...fresh,
            guestFullName: guest.fullName,
            guestKind: guest.kind,
            guestStudentId: guest.kind === 'UMT' ? guest.studentId : null,
            guestClass: guest.kind === 'UMT' ? guest.className : null,
            guestSchool: guest.kind === 'OTHER_SCHOOL' ? guest.school : null,
          },
          select,
        })
    const subject = { subjectType: 'EVENT_REGISTRATION' as const, subjectId: saved.id }
    await recordConsent(tx, { ...subject, purpose: 'EVENT_REGISTRATION' })
    if (guest.keepContact) await recordConsent(tx, { ...subject, purpose: 'CONTACT_KEEP' })
    await enqueueEmail(tx, { type: 'EVENT_REGISTRATION_CONFIRMED', to: input.email, refType: 'EVENT_REGISTRATION', refId: saved.id })
    await auditSelf(SELF, tx, saved.id, { eventId: found.id, previousStatus: null, added: true })
    return done(saved, seat ? null : saved.registrationCode)
  })
}
