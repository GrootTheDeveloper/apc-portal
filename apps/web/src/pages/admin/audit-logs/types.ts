import type { Page } from '../../../lib/api'
import { hasRole, type Me, type Role } from '../../../lib/auth'
import { formatDayMonth, fromVnDatetimeInput, toVnDatetimeInput } from '../../../lib/format'
import { capitalize, weekday } from '../../../lib/when'

export type AuditLogItem = {
  id: string
  createdAt: string
  actorType: 'USER' | 'SERVICE'
  actor: { id: string; username: string; fullName: string; avatarUrl: string | null } | null
  serviceName: string | null
  actorRole: Role | null
  action: string
  targetType: string
  targetId: string | null
  category: 'BUSINESS' | 'SECURITY' | 'OPERATIONS'
  result: 'SUCCESS' | 'FAILURE'
  area: Area
  /** câu sau tên người làm, vd "đã khóa tài khoản của …" */
  summary: string
  change: { before: string[]; after: string[] } | null
  reason: string | null
}

export type AuditLogPage = Page<AuditLogItem> & { actors: { id: string; fullName: string }[] }

export type AuditLogDetail = AuditLogItem & {
  incidentId: string | null
  metadata: unknown
  /** không có khi người xem không giữ quyền kỹ thuật */
  ipAddress?: string | null
  userAgent?: string | null
}

export type Area = 'members' | 'events' | 'accounts' | 'recruitment' | 'website' | 'data' | 'documents' | 'email' | 'feed' | 'plan' | 'system'

export const AREA_BADGE: Record<Area, { label: string; tone: string }> = {
  members: { label: 'Thành viên', tone: 'admin-badge-blue' },
  events: { label: 'Sự kiện', tone: 'admin-badge-gold' },
  accounts: { label: 'Tài khoản', tone: 'admin-badge-red' },
  recruitment: { label: 'Tuyển', tone: 'admin-badge-blue' },
  website: { label: 'Website', tone: '' },
  data: { label: 'Dữ liệu', tone: 'admin-badge-ink' },
  documents: { label: 'Tài liệu', tone: '' },
  email: { label: 'Email', tone: '' },
  feed: { label: 'Bảng tin', tone: '' },
  plan: { label: 'Kế hoạch', tone: '' },
  system: { label: 'Hệ thống', tone: '' },
}

/** Viên lọc theo mảng; key rỗng là mọi hoạt động. */
export const AREA_FILTERS: { key: '' | Area; label: string }[] = [
  { key: '', label: 'Mọi hoạt động' },
  { key: 'members', label: 'Thành viên' },
  { key: 'events', label: 'Sự kiện' },
  { key: 'accounts', label: 'Tài khoản' },
  { key: 'recruitment', label: 'Tuyển' },
  { key: 'website', label: 'Website' },
  { key: 'data', label: 'Xem, tải dữ liệu' },
]

export const CATEGORY_LABEL = { BUSINESS: 'Việc của CLB', SECURITY: 'Bảo mật', OPERATIONS: 'Vận hành' } as const
export const RESULT_LABEL = { SUCCESS: 'Thành công', FAILURE: 'Chưa thành công' } as const

export const actorLabel = (log: AuditLogItem) =>
  log.actor ? log.actor.fullName : log.serviceName ? 'Hệ thống' : 'Một người chưa đăng nhập'

/** Loại nhật ký phải có mã sự cố mới xem được (docs/02 §8.6); null khi vai trò đã xem được mọi loại. */
export function incidentScope(user: Me | null): string | null {
  const board = hasRole(user, 'BOARD')
  const tech = hasRole(user, 'TECH_ADMIN')
  if (board && tech) return null
  return board ? 'đăng nhập và vận hành' : 'việc của CLB'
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

export const RANGES = [
  { key: 'today', label: 'Hôm nay', days: 1 },
  { key: '7', label: '7 ngày qua', days: 7 },
  { key: '30', label: '30 ngày qua', days: 30 },
] as const

/** Khoảng đang xem ứng với lựa chọn nào; 'custom' là tự chọn hai ngày. */
export const rangeKey = (from: string, to: string, now = new Date()) =>
  RANGES.find((range) => to === vnDay(0, now) && from === vnDay(1 - range.days, now))?.key ?? 'custom'

/** Tiêu đề một ngày: "Hôm nay, thứ Ba 22/12", "Hôm qua, 21/12", "Chủ nhật, 20/12". */
export function dayHeading(value: string, now = new Date()) {
  const day = vnDay(0, new Date(value))
  if (day === vnDay(0, now)) return `Hôm nay, ${weekday(value)} ${formatDayMonth(value)}`
  if (day === vnDay(-1, now)) return `Hôm qua, ${formatDayMonth(value)}`
  return `${capitalize(weekday(value))}, ${formatDayMonth(value)}`
}

/** Gom các dòng liền nhau cùng ngày (danh sách đã xếp mới trước). */
export function byDay<T extends { createdAt: string }>(items: T[], now = new Date()) {
  const days: { heading: string; items: T[] }[] = []
  for (const item of items) {
    const heading = dayHeading(item.createdAt, now)
    if (days.at(-1)?.heading === heading) days.at(-1)!.items.push(item)
    else days.push({ heading, items: [item] })
  }
  return days
}
