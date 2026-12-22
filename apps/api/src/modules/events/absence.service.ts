import type { FastifyRequest } from 'fastify'
import { z } from 'zod'

import { db } from '../../db/client.js'
import type { Prisma } from '../../db/generated/client.js'
import { conflict, notFound } from '../../lib/errors.js'
import { publicCode } from '../../lib/ids.js'
import { activeRoleWhere } from '../accounts/privileged.js'
import { type AuthUser, currentUser } from '../auth/rbac.js'
import { lockEvent } from './attendance.service.js'
import { checkInBlocked } from './checkIn.service.js'
import { memberVisibleWhere, needsNoSeat, PORTAL_EVENT_NOT_FOUND_MESSAGE } from './service.js'

// Báo bận trước buổi (EVT-22) và báo "có đến mà bị ghi vắng" sau khi chốt (EVT-17), mỗi người chỉ với phần của mình.

/** Không có lý do sức khỏe: trường hợp đó chọn OTHER (EVT-22). */
export const busySchema = z.strictObject({
  reason: z.enum(['EXAM', 'STUDY', 'HOMETOWN', 'WORK', 'OTHER']),
  note: z
    .string()
    .trim()
    .max(300)
    .optional()
    .transform((value) => value || null),
})
export const appealSchema = z.strictObject({
  note: z.string().trim().min(1, 'Bạn viết vài chữ để tụi mình dễ nhớ ra nhé.').max(500),
  witnessId: z.string().min(1).max(64).optional(),
})

const eventSelect = {
  id: true,
  title: true,
  startAt: true,
  endAt: true,
  location: true,
  onlineUrl: true,
  status: true,
  audience: true,
  capacity: true,
  departmentId: true,
  postponedAt: true,
  attendanceFinalizedAt: true,
} satisfies Prisma.EventSelect

const mineSelect = {
  id: true,
  status: true,
  attendanceStatus: true,
  registeredAt: true,
  busyReason: true,
  busyNote: true,
  appealNote: true,
  appealAt: true,
  appealResolvedAt: true,
  appealWitness: { select: { fullName: true } },
} satisfies Prisma.EventRegistrationSelect
type Mine = Prisma.EventRegistrationGetPayload<{ select: typeof mineSelect }>

async function visibleEvent(user: AuthUser, eventId: string) {
  const event = await db.event.findFirst({ where: { AND: [{ id: eventId }, memberVisibleWhere(user)] }, select: eventSelect })
  if (!event) throw notFound(PORTAL_EVENT_NOT_FOUND_MESSAGE)
  return event
}

const findMine = (client: Prisma.TransactionClient, eventId: string, userId: string) =>
  client.eventRegistration.findUnique({ where: { eventId_userId: { eventId, userId } }, select: mineSelect })

/** Vì sao chưa báo bận được; null là được. */
function busyBlocked(event: Prisma.EventGetPayload<{ select: { status: true; postponedAt: true; startAt: true } }>, now = new Date()) {
  if (event.status === 'CANCELLED') return 'Buổi này đã hủy nên bạn không cần báo bận nữa.'
  if (event.postponedAt) return 'Buổi này đang hoãn. Khi có ngày mới, bạn báo lại giúp tụi mình nhé.'
  if (event.status !== 'PUBLISHED' || event.startAt <= now) return 'Buổi này đã bắt đầu nên không báo bận được nữa.'
  return null
}

const wasPresent = (mine: Mine | null) => mine?.status === 'REGISTERED' && mine.attendanceStatus === 'PRESENT'
const canAppeal = (event: { status: string; attendanceFinalizedAt: Date | null }, mine: Mine | null) =>
  event.attendanceFinalizedAt !== null && event.status !== 'CANCELLED' && !wasPresent(mine) && !mine?.appealAt

const inClub = { memberStatus: 'ACTIVE', status: { not: 'INACTIVE' } } satisfies Prisma.UserWhereInput

/** Trưởng ban của buổi, người thấy lời báo khi điểm danh. Không có, hoặc chính là người xem, thì null: Ban Chủ nhiệm thấy. */
async function hostOf(departmentId: string | null, viewerId: string) {
  if (!departmentId) return null
  const role = await db.userRole.findFirst({
    where: { role: 'DEPARTMENT_MANAGER', departmentId, userId: { not: viewerId }, user: inClub, ...activeRoleWhere(new Date()) },
    orderBy: [{ startsAt: 'asc' }, { id: 'asc' }],
    select: { user: { select: { fullName: true, avatarUrl: true } } },
  })
  return role?.user ?? null
}

const MAX_WITNESSES = 8
/** Gợi ý người nhớ mình có mặt là các bạn cùng ban, không phải danh sách người dự (danh sách đó cần đồng ý công khai tên). */
const witnessWhere = (user: AuthUser, event: { departmentId: string | null }) => {
  const departmentId = user.departmentId ?? event.departmentId
  return departmentId ? ({ ...inClub, departmentId, id: { not: user.id } } satisfies Prisma.UserWhereInput) : null
}

/** Phần của mình ở một buổi: lời báo bận, kết quả, lời báo bị ghi vắng, và những việc còn làm được. */
export async function getMyAttendance(request: FastifyRequest, eventId: string) {
  const user = currentUser(request)
  const event = await visibleEvent(user, eventId)
  const mine = await findMine(db, eventId, user.id)
  const free = needsNoSeat(event)
  const held = mine?.status === 'REGISTERED'
  const appealable = canAppeal(event, mine)
  const candidates = appealable ? witnessWhere(user, event) : null
  const [host, witnesses] = await Promise.all([
    hostOf(event.departmentId, user.id),
    candidates
      ? db.user.findMany({ where: candidates, orderBy: [{ fullName: 'asc' }, { id: 'asc' }], take: MAX_WITNESSES, select: { id: true, fullName: true } })
      : [],
  ])
  return {
    event: { id: event.id, title: event.title, startAt: event.startAt, location: event.location, isOnline: event.onlineUrl !== null },
    host,
    attendanceStatus: held ? mine.attendanceStatus : null,
    busy: held && mine.busyReason ? { reason: mine.busyReason, note: mine.busyNote } : null,
    canChangeBusy: busyBlocked(event) === null && (held || free),
    /** đang trong giờ tự điểm danh bằng mã */
    canCheckIn: !wasPresent(mine) && checkInBlocked(event) === null,
    canAppeal: appealable,
    witnesses,
    appeal: mine?.appealAt
      ? {
          state: !mine.appealResolvedAt ? ('pending' as const) : wasPresent(mine) ? ('accepted' as const) : ('declined' as const),
          note: mine.appealNote,
          witness: mine.appealWitness?.fullName ?? null,
          sentAt: mine.appealAt,
        }
      : null,
  }
}

/** Báo bận, gửi lại là đổi lý do. Không hủy chỗ và không đổi kết quả điểm danh. */
export async function reportBusy(request: FastifyRequest, eventId: string, rawBody: unknown) {
  const user = currentUser(request)
  const { reason, note } = busySchema.parse(rawBody)
  await visibleEvent(user, eventId)
  await db.$transaction(async (tx) => {
    const event = await lockEvent(tx, eventId)
    const blocked = busyBlocked(event)
    if (blocked) throw conflict(blocked)
    const mine = await findMine(tx, eventId, user.id)
    const busy = { busyReason: reason, busyNote: note, busyAt: new Date() }
    if (mine?.status === 'REGISTERED') {
      await tx.eventRegistration.update({ where: { id: mine.id }, data: busy })
      return
    }
    if (!needsNoSeat(event)) throw conflict('Bạn chưa giữ chỗ buổi này nên không cần báo bận đâu.')
    // Buổi khỏi giữ chỗ chưa có dòng nào: mở một dòng để người điểm danh thấy lời báo.
    const seat = { ...busy, registrationCode: publicCode() }
    await tx.eventRegistration.upsert({
      where: { eventId_userId: { eventId, userId: user.id } },
      create: { eventId, userId: user.id, ...seat },
      update: { ...seat, status: 'REGISTERED', cancelledAt: null, registeredAt: new Date(), attendanceStatus: 'NOT_MARKED', checkedInAt: null },
    })
  })
  return getMyAttendance(request, eventId)
}

export async function withdrawBusy(request: FastifyRequest, eventId: string) {
  const user = currentUser(request)
  await visibleEvent(user, eventId)
  await db.$transaction(async (tx) => {
    const event = await lockEvent(tx, eventId)
    const blocked = busyBlocked(event)
    if (blocked) throw conflict(blocked)
    const mine = await findMine(tx, eventId, user.id)
    if (mine?.status !== 'REGISTERED' || !mine.busyReason) throw conflict('Bạn chưa báo bận buổi này.')
    // Buổi khỏi giữ chỗ: dòng này chỉ để giữ lời báo bận, rút lại thì đóng luôn.
    const close = needsNoSeat(event) && mine.attendanceStatus === 'NOT_MARKED'
    await tx.eventRegistration.update({
      where: { id: mine.id },
      data: { busyReason: null, busyNote: null, busyAt: null, ...(close ? { status: 'CANCELLED', cancelledAt: new Date() } : {}) },
    })
  })
  return getMyAttendance(request, eventId)
}

/** Gửi lời báo cho Ban Chủ nhiệm. Bạn chưa có tên trong danh sách cũng báo được: lúc đó mở một dòng để giữ lời báo. */
export async function sendAppeal(request: FastifyRequest, eventId: string, rawBody: unknown) {
  const user = currentUser(request)
  const { note, witnessId } = appealSchema.parse(rawBody)
  const visible = await visibleEvent(user, eventId)
  if (witnessId) {
    const candidates = witnessWhere(user, visible)
    const known = candidates && (await db.user.count({ where: { AND: [candidates, { id: witnessId }] } }))
    if (!known) throw notFound('Tụi mình không tìm thấy bạn này trong ban.')
  }
  await db.$transaction(async (tx) => {
    const event = await lockEvent(tx, eventId)
    const mine = await findMine(tx, eventId, user.id)
    if (!event.attendanceFinalizedAt) throw conflict('Buổi này chưa chốt điểm danh, bạn nhờ ban tổ chức ghi tên ngay tại buổi nhé.')
    if (wasPresent(mine)) throw conflict('Bạn đã được ghi có mặt ở buổi này rồi.')
    if (mine?.appealAt) throw conflict(mine.appealResolvedAt ? 'Ban Chủ nhiệm đã xem lời báo của bạn ở buổi này rồi.' : 'Bạn đã gửi lời báo cho buổi này rồi.')
    if (!canAppeal(event, mine)) throw conflict('Buổi này đã hủy nên không có kết quả điểm danh để sửa.')

    const now = new Date()
    const appeal = { appealNote: note, appealWitnessId: witnessId ?? null, appealAt: now }
    if (mine?.status === 'REGISTERED') {
      await tx.eventRegistration.update({ where: { id: mine.id }, data: appeal })
      return
    }
    const seat = {
      ...appeal,
      registrationCode: publicCode(),
      registeredAt: now,
      // Buổi khỏi giữ chỗ không ghi vắng cho ai.
      attendanceStatus: needsNoSeat(event) ? ('NOT_MARKED' as const) : ('ABSENT' as const),
    }
    await tx.eventRegistration.upsert({
      where: { eventId_userId: { eventId, userId: user.id } },
      create: { eventId, userId: user.id, ...seat },
      update: { ...seat, status: 'REGISTERED', cancelledAt: null, checkedInAt: null },
    })
  })
  return getMyAttendance(request, eventId)
}

export async function withdrawAppeal(request: FastifyRequest, eventId: string) {
  const user = currentUser(request)
  await visibleEvent(user, eventId)
  await db.$transaction(async (tx) => {
    const { attendanceFinalizedAt } = await lockEvent(tx, eventId)
    const mine = await findMine(tx, eventId, user.id)
    if (!mine?.appealAt) throw conflict('Bạn chưa gửi lời báo nào cho buổi này.')
    if (mine.appealResolvedAt) throw conflict('Ban Chủ nhiệm đã xem lời báo này nên không rút lại được nữa.')
    // Dòng chỉ mở ra để giữ lời báo (sau lúc chốt) thì đóng lại, không để lại một lượt vắng.
    const openedForAppeal = attendanceFinalizedAt !== null && mine.registeredAt >= attendanceFinalizedAt
    await tx.eventRegistration.update({
      where: { id: mine.id },
      data: {
        appealNote: null,
        appealWitnessId: null,
        appealAt: null,
        ...(openedForAppeal ? { status: 'CANCELLED', cancelledAt: new Date(), attendanceStatus: 'NOT_MARKED' } : {}),
      },
    })
  })
  return getMyAttendance(request, eventId)
}
