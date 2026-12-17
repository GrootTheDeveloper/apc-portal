import { hasRole, type Me, type Role } from '../../../lib/auth'
import { fromVnDatetimeInput, toVnDatetimeInput } from '../../../lib/format'

export type AuditLogItem = {
  id: string
  createdAt: string
  actorType: 'USER' | 'SERVICE'
  actor: { id: string; username: string; fullName: string } | null
  serviceName: string | null
  actorRole: Role | null
  action: string
  targetType: string
  targetId: string | null
  category: 'BUSINESS' | 'SECURITY' | 'OPERATIONS'
  result: 'SUCCESS' | 'FAILURE'
}

export type AuditLogDetail = AuditLogItem & {
  reason: string | null
  incidentId: string | null
  metadata: unknown
  ipAddress: string | null
  userAgent: string | null
}

export const CATEGORY_LABEL = { BUSINESS: 'Nghiệp vụ', SECURITY: 'Bảo mật', OPERATIONS: 'Vận hành' } as const
export const RESULT_LABEL = { SUCCESS: 'Thành công', FAILURE: 'Thất bại' } as const

export const actorLabel = (log: AuditLogItem) =>
  log.actor ? `${log.actor.fullName} (${log.actor.username})` : log.serviceName ? `Tác vụ ${log.serviceName}` : 'Không xác định'

/** Loại nhật ký phải có mã sự cố mới xem được (docs/02 §8.6); null khi vai trò đã xem được mọi loại. */
export function incidentScope(user: Me | null): string | null {
  const board = hasRole(user, 'BOARD')
  const tech = hasRole(user, 'TECH_ADMIN')
  if (board && tech) return null
  return board ? 'bảo mật và vận hành' : 'nghiệp vụ'
}

const DAY_MS = 86_400_000

/** Ngày "YYYY-MM-DD" theo lịch Việt Nam, lệch `offset` ngày so với `now`. */
export const vnDay = (offset: number, now = new Date()) => toVnDatetimeInput(new Date(now.getTime() + offset * DAY_MS)).slice(0, 10)

/** Ngày trên URL sai dạng hoặc không có thật (2026-99-99) coi như không chọn. */
export const validDay = (value: string | null) =>
  value && /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(`${value}T00:00:00+07:00`)) ? value : null

/** Hai ngày chọn trên giao diện (giờ Việt Nam, tính cả ngày cuối) → khoảng UTC nửa mở gửi API. */
export const vnDayRange = (from: string, to: string) => ({
  from: fromVnDatetimeInput(`${from}T00:00`),
  to: new Date(Date.parse(fromVnDatetimeInput(`${to}T00:00`)) + DAY_MS).toISOString(),
})
