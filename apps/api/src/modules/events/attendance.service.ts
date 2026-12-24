import type { FastifyRequest } from 'fastify'
import { z } from 'zod'

import { db } from '../../db/client.js'
import type { Prisma } from '../../db/generated/client.js'
import { conflict, forbidden, notFound } from '../../lib/errors.js'
import { publicCode } from '../../lib/ids.js'
import { formatVnDateTime } from '../../lib/vnTime.js'
import { AUDIT_ACTIONS, audit, auditMany, AuditCategory, AuditResult } from '../audit/service.js'
import { currentUser, hasRole } from '../auth/rbac.js'
import { recordConsent } from '../consent/service.js'
import { notify } from '../notices/notify.js'
import { plain } from '../portal/directory.js'
import { CONTEST_TYPE, syncCertificates } from './certificates.js'
import { checkInWindow } from './checkIn.service.js'
import { attendeeKind } from './registrations.service.js'
import { expectedWhere, invalidInput, needsNoSeat } from './service.js'
import { asksSurvey } from './survey.service.js'

// Điểm danh và chốt điểm danh (FLOW-16, EVT-07, EVT-08, EVT-14, EVT-17). Phạm vi ban chặn ở route qua requireScope.
// Mọi thao tác ghi đều khóa dòng sự kiện trước, nên hai người cùng điểm danh, thêm người và chốt luôn chạy lần lượt.

export const ATTENDANCE_STATUSES = ['NOT_MARKED', 'PRESENT', 'EXCUSED', 'ABSENT'] as const
type AttendanceStatus = (typeof ATTENDANCE_STATUSES)[number]

const reason = z.string().trim().min(1).max(500).optional()

export const attendanceUpdateSchema = z.object({
  attendanceStatus: z.enum(ATTENDANCE_STATUSES),
  /** kết quả người sửa đang nhìn thấy; người khác vừa đổi thì trả 409 */
  from: z.enum(ATTENDANCE_STATUSES).optional(),
  // Chỉ bắt buộc khi sự kiện đã chốt, nên kiểm ở service.
  reason,
})

const lockedSelect = {
  id: true,
  status: true,
  startAt: true,
  endAt: true,
  audience: true,
  capacity: true,
  departmentId: true,
  postponedAt: true,
  attendanceFinalizedAt: true,
} satisfies Prisma.EventSelect
type LockedEvent = Prisma.EventGetPayload<{ select: typeof lockedSelect }>

/** Khóa dòng sự kiện rồi mới đọc: trạng thái "đã chốt" đọc được sau khóa thì không cũ. */
export async function lockEvent(tx: Prisma.TransactionClient, eventId: string): Promise<LockedEvent> {
  await tx.$queryRaw`SELECT id FROM events WHERE id = ${eventId} FOR UPDATE`
  const event = await tx.event.findUnique({ where: { id: eventId }, select: lockedSelect })
  if (!event) throw notFound('Tụi mình không tìm thấy buổi này.')
  return event
}

/** Buổi nháp, đã hủy, đang hoãn thì không điểm danh; buổi đã lưu trữ chỉ còn sửa kết quả đã chốt. */
function assertHappening(event: LockedEvent) {
  if (event.status === 'DRAFT') throw conflict('Buổi này còn là bản nháp. Bạn công bố trước rồi điểm danh nhé.')
  if (event.status === 'CANCELLED') throw conflict('Buổi này đã hủy nên không điểm danh được.')
  if (event.attendanceFinalizedAt) return
  if (event.status === 'ARCHIVED') throw conflict('Buổi này đã lưu trữ nên không điểm danh được nữa.')
  if (event.postponedAt) throw conflict('Buổi này đang hoãn. Khi có ngày mới, bạn quay lại điểm danh nhé.')
}

/** Kết quả đã chốt chỉ Ban Chủ nhiệm sửa được. Người khác thử thì ghi nhật ký rồi trả 403. */
async function assertCanCorrect(request: FastifyRequest, eventId: string, registrationId: string | null) {
  if (hasRole(currentUser(request), 'BOARD')) return
  await audit(request, {
    action: AUDIT_ACTIONS.EVENT_EDIT_CHECKIN,
    targetType: registrationId ? 'EVENT_REGISTRATION' : 'EVENT',
    targetId: registrationId ?? eventId,
    category: AuditCategory.BUSINESS,
    result: AuditResult.FAILURE,
    reason: 'Đã chốt điểm danh nên trưởng ban không sửa được kết quả',
    metadata: { eventId },
  })
  throw forbidden('Buổi này đã chốt điểm danh, chỉ Ban Chủ nhiệm sửa được kết quả kèm lý do.')
}

/** Giờ vào là lần đầu được ghi có mặt; bỏ có mặt thì xóa. Sau khi chốt không ai biết giờ thật nên để trống. */
const markData = (to: AttendanceStatus, checkedInAt: Date | null, at: Date | null) => ({
  attendanceStatus: to,
  checkedInAt: to === 'PRESENT' ? (checkedInAt ?? at) : null,
})

const HELD_MS = 12 * 60 * 60 * 1000
/** Lượt bấm lúc mất mạng tới trễ vẫn giữ đúng giờ đã bấm. Giờ ở tương lai hoặc quá cũ thì là đồng hồ máy sai. */
const tapTime = (at: Date | undefined, now: Date) => (at && at <= now && now.getTime() - at.getTime() < HELD_MS ? at : now)

const markAudit = (
  registrationId: string,
  metadata: { eventId: string; attendanceStatus: AttendanceStatus; previousStatus: AttendanceStatus | null; added?: true },
  correction?: string,
) => ({
  action: correction ? AUDIT_ACTIONS.EVENT_EDIT_CHECKIN : AUDIT_ACTIONS.EVENT_CHECKIN,
  targetType: 'EVENT_REGISTRATION',
  targetId: registrationId,
  category: AuditCategory.BUSINESS,
  result: AuditResult.SUCCESS,
  ...(correction ? { reason: correction } : {}),
  metadata,
})

const auditMark = (request: FastifyRequest, tx: Prisma.TransactionClient, ...mark: Parameters<typeof markAudit>) => audit(request, markAudit(...mark), tx)

/** Báo cho người đã gửi lời báo bị ghi vắng là có kết quả. */
const notifyAnswered = (request: FastifyRequest, tx: Prisma.TransactionClient, eventId: string, userId: string | null) =>
  notify(tx, { type: 'APPEAL_ANSWERED', refId: eventId, userIds: [userId], actorId: currentUser(request).id })

// ─── ĐỌC ────────────────────────────────────────────────────────────────────

const personSelect = {
  id: true,
  fullName: true,
  avatarUrl: true,
  studentId: true,
  department: { select: { name: true } },
} satisfies Prisma.UserSelect
type Person = Prisma.UserGetPayload<{ select: typeof personSelect }>

const rowSelect = {
  id: true,
  status: true,
  userId: true,
  user: { select: personSelect },
  attendanceStatus: true,
  checkedInAt: true,
  noPhoto: true,
  guestFullName: true,
  guestStudentId: true,
  guestKind: true,
  guestSchool: true,
  busyReason: true,
  busyNote: true,
  appealNote: true,
  appealAt: true,
  appealResolvedAt: true,
  appealWitness: { select: { fullName: true } },
} satisfies Prisma.EventRegistrationSelect
type Row = Prisma.EventRegistrationGetPayload<{ select: typeof rowSelect }>

const toRow = (row: Row) => ({
  id: row.id,
  userId: row.userId,
  kind: attendeeKind(row),
  fullName: row.user?.fullName ?? row.guestFullName ?? 'Khách',
  avatarUrl: row.user?.avatarUrl ?? null,
  department: row.user?.department?.name ?? null,
  school: row.guestSchool,
  studentId: row.user ? row.user.studentId : row.guestStudentId,
  attendanceStatus: row.attendanceStatus,
  checkedInAt: row.checkedInAt,
  noPhoto: row.noPhoto,
  busy: row.busyReason ? { reason: row.busyReason, note: row.busyNote } : null,
  appeal: row.appealAt && !row.appealResolvedAt ? { note: row.appealNote, at: row.appealAt, witness: row.appealWitness?.fullName ?? null } : null,
})
export type AttendanceRow = Omit<ReturnType<typeof toRow>, 'id'> & { id: string | null }

/** Thành viên của buổi khỏi giữ chỗ chưa có dòng nào: chạm vào thì mới tạo dòng. */
const toExpectedRow = (person: Person): AttendanceRow => ({
  id: null,
  userId: person.id,
  kind: 'MEMBER',
  fullName: person.fullName,
  avatarUrl: person.avatarUrl,
  department: person.department?.name ?? null,
  school: null,
  studentId: person.studentId,
  attendanceStatus: 'NOT_MARKED',
  checkedInAt: null,
  noPhoto: false,
  busy: null,
  appeal: null,
})

/** Ai được mong đợi ở buổi khỏi giữ chỗ: cả CLB, hoặc các bạn trong ban. */
/** Ai thêm tay vào buổi được: mọi người còn ở CLB, kể cả bạn đang nghỉ và cựu thành viên. */
const addableWhere = { memberStatus: { not: 'LEFT' }, status: { not: 'INACTIVE' } } satisfies Prisma.UserWhereInput

const MAX_ROWS = 2000

/**
 * Cả danh sách điểm danh trong một lần gọi, để trang tìm và lọc được cả khi mất mạng. `asOf` là lúc bắt đầu đọc: trang so
 * với `asOf` của lượt lưu để không lấy bản cũ đè lên lượt vừa lưu.
 */
export async function getAttendance(eventId: string) {
  const asOf = new Date()
  const event = await db.event.findUnique({
    where: { id: eventId },
    select: { ...lockedSelect, title: true, eventType: true, surveyEnabled: true, guestCertificate: true, attendanceFinalizedBy: { select: { fullName: true } } },
  })
  if (!event) throw notFound('Tụi mình không tìm thấy buổi này.')
  const noSeat = needsNoSeat(event)
  const finalizedAt = event.attendanceFinalizedAt
  const [rows, expected, certificateCount] = await Promise.all([
    db.eventRegistration.findMany({
      // Buổi khỏi giữ chỗ đã chốt thì chỉ còn những bạn được ghi nhận, và bạn đang báo là có đến.
      where: {
        eventId,
        status: 'REGISTERED',
        ...(noSeat && finalizedAt ? { OR: [{ attendanceStatus: { not: 'NOT_MARKED' } }, { appealAt: { not: null }, appealResolvedAt: null }] } : {}),
      },
      orderBy: [{ registeredAt: 'asc' }, { id: 'asc' }],
      take: MAX_ROWS,
      select: rowSelect,
    }),
    // Bản nháp chưa mời ai, và quản lý ban nào cũng tự tạo được một bản nháp cả CLB.
    noSeat && !finalizedAt && event.status !== 'DRAFT'
      ? db.user.findMany({ where: expectedWhere(event), orderBy: { id: 'asc' }, take: MAX_ROWS, select: personSelect })
      : [],
    finalizedAt ? db.certificate.count({ where: { registration: { eventId }, kind: 'ATTENDANCE', revokedAt: null } }) : 0,
  ])
  const listed = new Set(rows.map((row) => row.userId))
  const items: AttendanceRow[] = [...rows.map(toRow), ...expected.filter((person) => !listed.has(person.id)).map(toExpectedRow)]
  return {
    asOf,
    event: {
      title: event.title,
      status: event.status,
      startAt: event.startAt,
      postponedAt: event.postponedAt,
      guestCertificate: event.guestCertificate,
      /** chốt xong là có giấy; cuộc thi thì Ban Chủ nhiệm cấp sau khi có kết quả */
      autoCertificate: event.eventType !== CONTEST_TYPE,
      noSeat,
      finalizedAt,
      finalizedBy: event.attendanceFinalizedBy?.fullName ?? null,
      checkIn: checkInWindow(event),
      /** có khảo sát cuối buổi để chiếu */
      survey: asksSurvey(event),
    },
    certificateCount,
    items,
  }
}

// ─── GHI TRƯỚC KHI CHỐT ─────────────────────────────────────────────────────

const id = z.string().min(1).max(64)

export const attendanceMarksSchema = z.object({
  marks: z
    .array(
      z
        .object({
          registrationId: id.optional(),
          userId: id.optional(),
          /** kết quả người bấm đang nhìn thấy; người khác vừa đổi thì không ghi đè */
          from: z.enum(ATTENDANCE_STATUSES).optional(),
          to: z.enum(ATTENDANCE_STATUSES).optional(),
          noPhoto: z.boolean().optional(),
          /** lúc bấm, khi gửi trễ vì mất mạng */
          at: z.iso
            .datetime({ offset: true })
            .transform((value) => new Date(value))
            .optional(),
        })
        .refine((mark) => !mark.registrationId !== !mark.userId, 'Tụi mình chưa rõ bạn đang điểm danh cho ai. Bạn tải lại trang rồi thử lại nhé.')
        .refine((mark) => mark.to !== undefined || mark.noPhoto !== undefined, 'Lượt điểm danh này chưa có gì để lưu, bạn chọn lại giúp nhé.'),
    )
    .min(1)
    .max(200),
})

type Rejection = { key: string; reason: 'changed' | 'gone' }

/** Các cột cần để ghi một lượt. */
const markedSelect = { id: true, userId: true, status: true, attendanceStatus: true, checkedInAt: true } satisfies Prisma.EventRegistrationSelect

/**
 * Lưu một hoặc nhiều lượt bấm. Gửi lại cùng một lượt không đổi gì thêm. Lượt nào không ghi được thì kể trong `rejected`, các
 * lượt còn lại vẫn lưu: `changed` là có người vừa ghi khác, `gone` là bạn ấy không còn trong danh sách.
 */
export async function markAttendance(request: FastifyRequest, eventId: string, rawBody: unknown) {
  const user = currentUser(request)
  const { marks } = attendanceMarksSchema.parse(rawBody)
  const rejected: Rejection[] = []

  const touched = await db.$transaction(
    async (tx) => {
      const event = await lockEvent(tx, eventId)
      assertHappening(event)
      if (event.attendanceFinalizedAt) throw conflict('Buổi này vừa được chốt điểm danh. Bạn tải lại trang để xem kết quả mới nhất nhé.')
      const noSeat = needsNoSeat(event)
      const now = new Date()

      const userIds = marks.flatMap((mark) => mark.userId ?? [])
      const found = await tx.eventRegistration.findMany({
        where: { eventId, OR: [{ id: { in: marks.flatMap((mark) => mark.registrationId ?? []) } }, { userId: { in: userIds } }] },
        select: markedSelect,
      })
      const rows = new Map(found.flatMap((row) => [[row.id, row] as const, ...(row.userId ? [[row.userId, row] as const] : [])]))
      const members = new Set(
        noSeat && userIds.length > 0
          ? (await tx.user.findMany({ where: { id: { in: userIds }, ...addableWhere }, select: { id: true } })).map((row) => row.id)
          : [],
      )

      const ids: string[] = []
      const changes = new Map<string, { attendanceStatus?: AttendanceStatus; checkedInAt?: Date | null; noPhoto?: boolean }>()
      const audits: Parameters<typeof markAudit>[] = []
      for (const mark of marks) {
        const key = (mark.userId ?? mark.registrationId)!
        let row = rows.get(key)
        // Buổi khỏi giữ chỗ: chạm lần đầu thì mới có dòng.
        if (mark.userId && members.has(mark.userId) && row?.status !== 'REGISTERED') {
          row = await openRow(tx, { eventId, userId: mark.userId }, row?.id, user.id)
          rows.set(key, row)
        }
        if (!row || row.status !== 'REGISTERED') {
          rejected.push({ key, reason: 'gone' })
          continue
        }
        ids.push(row.id)
        const previousStatus = row.attendanceStatus
        const to = mark.to === previousStatus ? undefined : mark.to
        const clash = to !== undefined && mark.from !== undefined && mark.from !== previousStatus
        if (clash) rejected.push({ key, reason: 'changed' })
        const applied = clash ? undefined : to
        if (applied === undefined && mark.noPhoto === undefined) continue
        const marked = applied === undefined ? {} : markData(applied, row.checkedInAt, tapTime(mark.at, now))
        // Một bạn có thể được chạm nhiều lần trong một lần gửi: lượt sau tính tiếp từ lượt trước.
        Object.assign(row, marked)
        changes.set(row.id, { ...changes.get(row.id), ...marked, ...(mark.noPhoto === undefined ? {} : { noPhoto: mark.noPhoto }) })
        if (applied !== undefined) audits.push([row.id, { eventId, attendanceStatus: applied, previousStatus }])
      }

      // Các bạn được ghi giống nhau thì chung một câu lệnh, để ghi cả trăm người không thành cả trăm lượt hỏi database.
      const same = Map.groupBy(changes, ([, data]) => JSON.stringify([data.attendanceStatus, data.checkedInAt, data.noPhoto]))
      for (const group of same.values()) {
        await tx.eventRegistration.updateMany({ where: { id: { in: group.map(([id]) => id) } }, data: group[0]![1] })
      }
      await auditMany(request, audits.map((entry) => markAudit(...entry)), tx)
      return ids
    },
    { timeout: 20_000 },
  )

  const asOf = new Date()
  const items = await db.eventRegistration.findMany({ where: { id: { in: touched } }, select: rowSelect })
  return { asOf, items: items.map(toRow), rejected }
}

type NewPerson = { eventId: string; userId: string } | { eventId: string; guestFullName: string; guestStudentId: string | null; guestKind: 'UMT' | null }

/** Mở một dòng do quản lý thêm tay; dòng từng hủy thì dùng lại với mã mới. Không gửi thư. */
function openRow(tx: Prisma.TransactionClient, person: NewPerson, cancelledId: string | undefined, addedById: string) {
  const data = { registrationCode: publicCode(), addedById }
  if (!cancelledId) return tx.eventRegistration.create({ data: { ...data, ...person }, select: rowSelect })
  return tx.eventRegistration.update({
    where: { id: cancelledId },
    data: { ...data, status: 'REGISTERED', cancelledAt: null, registeredAt: new Date(), attendanceStatus: 'NOT_MARKED', checkedInAt: null },
    select: rowSelect,
  })
}

/**
 * Điểm danh một người. Chưa chốt thì quản lý ban và Ban Chủ nhiệm sửa tự do; đã chốt thì chỉ Ban Chủ nhiệm, bắt buộc lý do
 * (docs/02 mục 8.3). Sửa thành có mặt cũng là trả lời lời báo "có đến mà bị ghi vắng".
 */
export async function updateAttendance(request: FastifyRequest, eventId: string, registrationId: string, rawBody: unknown) {
  const input = attendanceUpdateSchema.parse(rawBody)

  return db.$transaction(async (tx) => {
    const event = await lockEvent(tx, eventId)
    // id đăng ký phải thuộc đúng sự kiện trên URL: đăng ký của sự kiện khác coi như không tồn tại (docs/02 mục 12).
    const registration = await tx.eventRegistration.findFirst({
      where: { id: registrationId, eventId },
      select: { id: true, userId: true, status: true, attendanceStatus: true, checkedInAt: true, appealAt: true, appealResolvedAt: true },
    })
    if (!registration) throw notFound('Tụi mình không tìm thấy lượt giữ chỗ này. Bạn tải lại trang rồi thử lại nhé.')
    if (registration.status === 'CANCELLED') throw conflict('Bạn này đã hủy giữ chỗ nên không điểm danh được.')
    assertHappening(event)

    const finalized = event.attendanceFinalizedAt !== null
    if (finalized) {
      await assertCanCorrect(request, eventId, registration.id)
      if (!input.reason) throw invalidInput('Bạn điền lý do sửa giúp tụi mình nhé.')
      if (input.attendanceStatus === 'NOT_MARKED') throw invalidInput('Buổi đã chốt thì bạn chọn có mặt, có phép hoặc vắng nhé.')
    }
    if (input.from && input.from !== registration.attendanceStatus) throw conflict('Vừa có người khác sửa kết quả của bạn này. Bạn xem lại giúp tụi mình nhé.')
    const to = input.attendanceStatus
    const answersAppeal = finalized && to === 'PRESENT' && registration.appealAt !== null && registration.appealResolvedAt === null
    const updated = await tx.eventRegistration.update({
      where: { id: registration.id },
      data: {
        ...markData(to, registration.checkedInAt, finalized ? null : new Date()),
        ...(answersAppeal ? { appealResolvedAt: new Date() } : {}),
      },
      select: { id: true, status: true, attendanceStatus: true, checkedInAt: true, user: { select: { fullName: true } }, guestFullName: true },
    })
    const change = { eventId, attendanceStatus: to, previousStatus: registration.attendanceStatus }
    await auditMark(request, tx, registration.id, change, finalized ? input.reason : undefined)
    if (finalized) await syncCertificates(tx, { eventId, registrationId: registration.id })
    if (answersAppeal) await notifyAnswered(request, tx, eventId, registration.userId)
    return updated
  })
}

// ─── THÊM NHANH ─────────────────────────────────────────────────────────────

const MAX_PEOPLE = 8
export const peopleSearchSchema = z.object({ q: z.string().trim().min(1).max(100) })

/** Tìm trong CLB và trong danh sách giữ chỗ của buổi, theo tên (gõ không dấu cũng ra) hoặc MSSV. Chỉ trả tên, ban, ảnh. */
export async function searchPeople(eventId: string, rawBody: unknown) {
  const q = plain(peopleSearchSchema.parse(rawBody).q)
  // Lọc theo chữ ở đây vì cần so không dấu; CLB và một buổi chỉ vài chục tới vài trăm người.
  const matches = (name: string | null, studentId: string | null) =>
    ` ${plain(name ?? '')}`.includes(` ${q}`) || (studentId ?? '').toLowerCase().startsWith(q)
  const [members, seats] = await Promise.all([
    db.user.findMany({ where: addableWhere, orderBy: [{ fullName: 'asc' }, { id: 'asc' }], select: personSelect }),
    db.eventRegistration.findMany({
      where: { eventId, status: 'REGISTERED' },
      orderBy: { id: 'asc' },
      take: MAX_ROWS,
      select: { id: true, userId: true, attendanceStatus: true, guestFullName: true, guestStudentId: true },
    }),
  ])
  const seatOf = new Map(seats.map((seat) => [seat.userId, seat]))
  const items = [
    ...members
      .filter((person) => matches(person.fullName, person.studentId))
      .map((person) => {
        const seat = seatOf.get(person.id)
        return {
          key: person.id,
          userId: person.id,
          fullName: person.fullName,
          department: person.department?.name ?? null,
          avatarUrl: person.avatarUrl,
          listed: seat !== undefined,
          attendanceStatus: seat?.attendanceStatus ?? null,
        }
      }),
    ...seats
      .filter((seat) => !seat.userId && matches(seat.guestFullName, seat.guestStudentId))
      .map((seat) => ({
        key: seat.id,
        userId: null,
        fullName: seat.guestFullName ?? 'Khách',
        department: null,
        avatarUrl: null,
        listed: true,
        attendanceStatus: seat.attendanceStatus,
      })),
  ]
  return { items: items.slice(0, MAX_PEOPLE) }
}

export const addPersonSchema = z
  .object({
    userId: id.optional(),
    fullName: z.string().trim().min(1, 'Bạn điền họ tên giúp tụi mình nhé.').max(100).optional(),
    studentId: z
      .string()
      .trim()
      .max(20, 'MSSV dài tối đa 20 ký tự.')
      .regex(/^([A-Za-z0-9-]{4,})?$/, 'MSSV cần ít nhất 4 ký tự, chỉ gồm chữ cái và chữ số.')
      .optional()
      .transform((value) => value || null),
    /** người ghi xác nhận khách đã đồng ý cho CLB ghi tên (EVT-14) */
    consent: z.boolean().optional(),
    markPresent: z.boolean().default(false),
    reason,
  })
  .superRefine((input, ctx) => {
    if (!input.userId === !input.fullName) {
      ctx.addIssue({ code: 'custom', path: ['fullName'], message: 'Bạn điền họ tên giúp tụi mình nhé.' })
    }
    if (!input.userId && input.consent !== true) {
      ctx.addIssue({ code: 'custom', path: ['consent'], message: 'Bạn hỏi bạn ấy trước, rồi đánh dấu ô này giúp tụi mình nhé.' })
    }
  })

const SAME_TAP_MS = 60_000

/**
 * Thêm người chưa giữ chỗ (EVT-14). MSSV trùng một thành viên thì gắn vào thành viên đó; đã có trong danh sách thì không
 * tạo dòng thứ hai. Đã chốt thì chỉ Ban Chủ nhiệm thêm được, kèm lý do, và luôn ghi có mặt. Người đã tới nơi thì ghi được
 * cả khi hết chỗ.
 */
export async function addPerson(request: FastifyRequest, eventId: string, rawBody: unknown) {
  const user = currentUser(request)
  const input = addPersonSchema.parse(rawBody)

  const result = await db.$transaction(async (tx) => {
    const event = await lockEvent(tx, eventId)
    assertHappening(event)
    const finalized = event.attendanceFinalizedAt !== null
    if (finalized) {
      await assertCanCorrect(request, eventId, null)
      if (!input.reason) throw invalidInput('Bạn điền lý do thêm giúp tụi mình nhé.')
    }
    const present = finalized || input.markPresent
    const now = new Date()
    if (!present && (event.status !== 'PUBLISHED' || event.endAt < now)) {
      throw conflict('Buổi này đã xong nên không giữ chỗ thêm được. Bạn thêm ở tab Điểm danh nhé.')
    }

    const { studentId } = input
    const sameStudent = { equals: studentId ?? '', mode: 'insensitive' as const }
    const member =
      input.userId || studentId
        ? await tx.user.findFirst({
            where: { ...addableWhere, ...(input.userId ? { id: input.userId } : { studentId: sameStudent }) },
            select: { id: true },
          })
        : null
    if (input.userId && !member) throw notFound('Tụi mình không tìm thấy bạn này trong CLB.')

    // Khách thêm tay không có email để database chặn trùng: so MSSV; không có MSSV thì chỉ bỏ qua lượt bấm lặp vừa rồi.
    const samePerson: Prisma.EventRegistrationWhereInput = member
      ? { userId: member.id }
      : studentId
        ? { userId: null, guestStudentId: sameStudent }
        : {
            userId: null,
            guestStudentId: null,
            guestEmail: null,
            guestFullName: input.fullName!,
            addedById: user.id,
            registeredAt: { gt: new Date(now.getTime() - SAME_TAP_MS) },
          }
    // Dòng đang giữ chỗ đứng trước dòng đã hủy.
    const existing = await tx.eventRegistration.findFirst({ where: { eventId, ...samePerson }, orderBy: { status: 'asc' }, select: rowSelect })

    const added = existing?.status !== 'REGISTERED'
    let row = existing!
    if (added) {
      if (!present && event.capacity !== null) {
        const taken = await tx.eventRegistration.count({ where: { eventId, status: 'REGISTERED' } })
        if (taken >= event.capacity) throw conflict('Buổi này đã hết chỗ. Bạn tăng số chỗ trước rồi thêm bạn ấy nhé.')
      }
      const person: NewPerson = member
        ? { eventId, userId: member.id }
        : { eventId, guestFullName: input.fullName!, guestStudentId: studentId, guestKind: studentId ? 'UMT' : null }
      row = await openRow(tx, person, existing?.id, user.id)
      if (!member) {
        const consent = await recordConsent(tx, { subjectType: 'EVENT_REGISTRATION', subjectId: row.id, purpose: 'EVENT_REGISTRATION' })
        await tx.consentRecord.update({
          where: { id: consent.id },
          data: { askedById: user.id, askedAt: now, evidence: 'Hỏi trực tiếp khi ghi tên hộ' },
        })
      }
    }

    const previousStatus = row.attendanceStatus
    const marked = present && previousStatus !== 'PRESENT'
    const answersAppeal = finalized && marked && row.appealAt !== null && row.appealResolvedAt === null
    if (marked) {
      row = await tx.eventRegistration.update({
        where: { id: row.id },
        data: {
          ...markData('PRESENT', row.checkedInAt, finalized ? null : now),
          ...(answersAppeal ? { appealResolvedAt: now } : {}),
        },
        select: rowSelect,
      })
    }
    if (added || marked) {
      const change = { eventId, attendanceStatus: row.attendanceStatus, previousStatus: added ? null : previousStatus, ...(added ? { added: true as const } : {}) }
      await auditMark(request, tx, row.id, change, finalized ? input.reason : undefined)
      if (finalized) await syncCertificates(tx, { eventId, registrationId: row.id })
      if (answersAppeal) await notifyAnswered(request, tx, eventId, row.userId)
    }
    return { added, item: toRow(row) }
  })
  return { ...result, asOf: new Date() }
}

// ─── CHỐT VÀ SAU KHI CHỐT ───────────────────────────────────────────────────

/**
 * Chốt điểm danh, chỉ từ giờ bắt đầu trở đi: người chưa điểm danh thành Vắng mặt, mã điểm danh hết hiệu lực, giấy được cấp.
 * Buổi khỏi giữ chỗ thì không ghi vắng cho ai, chỉ tính người có điểm danh.
 */
export async function finalizeAttendance(request: FastifyRequest, eventId: string) {
  const user = currentUser(request)

  return db.$transaction(
    async (tx) => {
      const event = await lockEvent(tx, eventId)
      if (event.attendanceFinalizedAt) throw conflict('Buổi này đã được chốt điểm danh từ trước rồi. Bạn tải lại trang để xem kết quả nhé.')
      assertHappening(event)
      const finalizedAt = new Date()
      if (event.startAt > finalizedAt) throw conflict(`Buổi này bắt đầu lúc ${formatVnDateTime(event.startAt)}, bạn chờ tới lúc đó rồi chốt điểm danh nhé.`)

      if (!needsNoSeat(event)) {
        await tx.eventRegistration.updateMany({
          where: { eventId, status: 'REGISTERED', attendanceStatus: 'NOT_MARKED' },
          data: { attendanceStatus: 'ABSENT' },
        })
      }
      const { attendanceFinalizedBy } = await tx.event.update({
        where: { id: eventId },
        data: { attendanceFinalizedAt: finalizedAt, attendanceFinalizedById: user.id, checkInCode: null },
        select: { attendanceFinalizedBy: { select: { id: true, fullName: true } } },
      })
      await syncCertificates(tx, { eventId })

      const counts = await tx.eventRegistration.groupBy({
        by: ['attendanceStatus'],
        where: { eventId, status: 'REGISTERED' },
        _count: { _all: true },
      })
      await audit(
        request,
        {
          action: AUDIT_ACTIONS.EVENT_CHECKIN,
          targetType: 'EVENT',
          targetId: eventId,
          category: AuditCategory.BUSINESS,
          result: AuditResult.SUCCESS,
          metadata: { finalized: true, ...Object.fromEntries(counts.map((row) => [row.attendanceStatus, row._count._all])) },
        },
        tx,
      )
      return { attendanceFinalizedAt: finalizedAt, attendanceFinalizedBy }
    },
    { timeout: 20_000 },
  )
}

export const appealAnswerSchema = z.object({ accept: z.boolean() })

/** Ban Chủ nhiệm trả lời lời báo "có đến mà bị ghi vắng" (EVT-17): ghi có mặt, hoặc giữ nguyên vắng. */
export async function answerAppeal(request: FastifyRequest, eventId: string, registrationId: string, rawBody: unknown) {
  const { accept } = appealAnswerSchema.parse(rawBody)
  return db.$transaction(async (tx) => {
    const { attendanceFinalizedAt } = await lockEvent(tx, eventId)
    const row = await tx.eventRegistration.findFirst({
      where: { id: registrationId, eventId, status: 'REGISTERED', appealAt: { not: null } },
      select: { ...rowSelect, registeredAt: true },
    })
    if (!row) throw notFound('Tụi mình không tìm thấy lời báo này.')
    await assertCanCorrect(request, eventId, row.id)
    if (row.appealResolvedAt) throw conflict('Lời báo này đã có người trả lời rồi.')
    // Dòng chỉ mở ra để giữ lời báo (sau lúc chốt) mà không được nhận thì đóng lại, không để lại một lượt vắng.
    const close = !accept && attendanceFinalizedAt !== null && row.registeredAt >= attendanceFinalizedAt
    const updated = await tx.eventRegistration.update({
      where: { id: row.id },
      data: {
        appealResolvedAt: new Date(),
        ...(accept ? markData('PRESENT', row.checkedInAt, null) : {}),
        ...(close ? { status: 'CANCELLED', cancelledAt: new Date(), attendanceStatus: 'NOT_MARKED' } : {}),
      },
      select: rowSelect,
    })
    const why = accept ? 'Nhận lời báo có đến của người tham gia' : 'Đã xem lời báo có đến, giữ nguyên kết quả'
    const change = { eventId, attendanceStatus: updated.attendanceStatus, previousStatus: row.attendanceStatus }
    await auditMark(request, tx, row.id, change, why)
    if (accept) await syncCertificates(tx, { eventId, registrationId: row.id })
    await notifyAnswered(request, tx, eventId, row.userId)
    return toRow(updated)
  })
}
