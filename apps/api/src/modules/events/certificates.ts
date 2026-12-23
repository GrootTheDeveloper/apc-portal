import type { Prisma } from '../../db/generated/client.js'
import { publicCode } from '../../lib/ids.js'
import { activeRoleWhere } from '../accounts/privileged.js'
import { notify } from '../notices/notify.js'

/** Giấy của cuộc thi ghi giải và thí sinh, do Ban Chủ nhiệm cấp sau khi có kết quả, nên không tự có lúc chốt. */
export const CONTEST_TYPE = 'Cuộc thi'

/** Tên in ở chỗ ký, chốt lúc cấp: người ký ghi ở phần cài đặt, chưa ghi thì Chủ nhiệm hiện tại. */
export async function currentSigner(tx: Prisma.TransactionClient): Promise<string | null> {
  const setting = await tx.siteSetting.findUnique({ where: { id: 'singleton' }, select: { internal: true } })
  const name = (setting?.internal as { certificateSignerName?: unknown } | null)?.certificateSignerName
  if (typeof name === 'string' && name.trim()) return name.trim()
  const chair = await tx.userRole.findFirst({
    where: { role: 'BOARD', position: 'CHAIR', ...activeRoleWhere(new Date()) },
    orderBy: { startsAt: 'desc' },
    select: { user: { select: { fullName: true } } },
  })
  return chair?.user.fullName ?? null
}

/**
 * Đưa giấy xác nhận tham gia về khớp với kết quả điểm danh: có mặt thì có giấy, không có mặt thì thu hồi. Được gọi trong
 * transaction chốt điểm danh (cả buổi) và mỗi lần sửa kết quả sau khi chốt (`registrationId`), khi kết quả mới đã ghi xong.
 */
export async function syncCertificates(tx: Prisma.TransactionClient, { eventId, registrationId }: { eventId: string; registrationId?: string }) {
  const event = await tx.event.findUniqueOrThrow({
    where: { id: eventId },
    select: {
      title: true, startAt: true, location: true, eventType: true, guestCertificate: true, attendanceFinalizedAt: true,
      organizers: { select: { userId: true } },
    },
  })
  if (!event.attendanceFinalizedAt || event.eventType === CONTEST_TYPE) return
  const rows = await tx.eventRegistration.findMany({
    where: { eventId, ...(registrationId ? { id: registrationId } : {}) },
    select: {
      id: true, userId: true, status: true, attendanceStatus: true, roleLabel: true, guestFullName: true,
      user: { select: { fullName: true } },
      certificates: { where: { kind: 'ATTENDANCE' }, select: { id: true, revokedAt: true } },
    },
  })
  const deserves = (row: (typeof rows)[number]) =>
    row.status === 'REGISTERED' && row.attendanceStatus === 'PRESENT' && (row.userId !== null || event.guestCertificate)

  const now = new Date()
  const revoked = rows.filter((row) => !deserves(row)).flatMap((row) => row.certificates.filter((item) => !item.revokedAt).map((item) => item.id))
  if (revoked.length > 0) await tx.certificate.updateMany({ where: { id: { in: revoked } }, data: { revokedAt: now } })

  const due = rows.filter((row) => deserves(row) && (!row.certificates[0] || row.certificates[0].revokedAt))
  if (due.length === 0) return
  const signerName = await currentSigner(tx)
  const organizers = new Set(event.organizers.map((organizer) => organizer.userId))
  const content = { eventTitle: event.title, startAt: event.startAt.toISOString(), location: event.location ?? 'Online' }
  const printed = (row: (typeof rows)[number]) => ({
    recipientName: row.user?.fullName ?? row.guestFullName ?? 'Khách',
    roleLabel: row.roleLabel ?? (row.userId && organizers.has(row.userId) ? 'Ban tổ chức' : 'Tham dự'),
    signerName,
    content,
    issuedAt: now,
  })
  const issued = await tx.certificate.createManyAndReturn({
    data: due
      .filter((row) => row.certificates.length === 0)
      .map((row) => ({ code: publicCode(), kind: 'ATTENDANCE' as const, userId: row.userId, registrationId: row.id, ...printed(row) })),
    select: { id: true, userId: true },
  })
  for (const row of due) {
    // Có lại sau khi thu hồi thì vẫn mã cũ, để tờ giấy đã in kiểm được trở lại.
    const old = row.certificates[0]
    if (!old) continue
    issued.push(await tx.certificate.update({ where: { id: old.id }, data: { ...printed(row), revokedAt: null }, select: { id: true, userId: true } }))
  }
  for (const { id, userId } of issued) await notify(tx, { type: 'CERTIFICATE_READY', refId: id, userIds: [userId] })
}
