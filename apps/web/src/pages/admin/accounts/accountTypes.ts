import type { AccountStatus } from '../../../lib/auth'
import { formatDate, formatTime, vnParts } from '../../../lib/format'
import { daysUntil } from '../../../lib/vnTime'

// Kiểu dữ liệu khớp apps/api/src/modules/accounts/service.ts. BOARD và TECH_ADMIN nhận trường khác nhau
// (Vai trò & quyền §8.2): BOARD thấy thông tin nghiệp vụ, TECH_ADMIN thấy trạng thái kỹ thuật.

export type ManagedRole = 'DEPARTMENT_MANAGER' | 'BOARD' | 'TECH_ADMIN' | 'TESTER'
export type RoleStatus = 'PENDING' | 'ACTIVE' | 'EXPIRED' | 'REVOKED'
/** Ba ghế của Ban Chủ nhiệm. */
export type Seat = 'CHAIR' | 'VICE_STANDING' | 'VICE_ACADEMIC'

type HeldRole = { role: ManagedRole; position: Seat | null; department: { name: string } | null }

export type AccountRow = {
  id: string
  username: string
  fullName: string
  status: AccountStatus
  updatedAt: string
  twoFactorEnabled: boolean
  /** chưa từng đăng nhập thì null */
  lastSeenAt: string | null
  avatarUrl?: string | null
  email?: string
  phoneNumber?: string | null
  cohort?: string | null
  mustChangePassword?: boolean
  department?: { id: string; name: string } | null
  roles?: (HeldRole & { status: RoleStatus; expiresAt: string | null })[]
  failedLoginAttempts?: number
  lockoutUntil?: string | null
  activeSessions?: number
}

export type AccountSession = {
  id: string
  createdAt: string
  lastActiveAt: string
  ipAddress: string | null
  userAgent: string | null
  twoFactorVerified: boolean
}

export type AccountDetail = Omit<AccountRow, 'lastSeenAt'> & {
  createdAt: string
  passwordChangedAt?: string | null
  lockedAt?: string | null
  lockReason?: string | null
  lockedBy?: { fullName: string } | null
  /** yêu cầu đặt lại 2 bước đang chờ người thứ hai duyệt */
  twoFactorResets?: { id: string }[]
  sessions?: AccountSession[]
}

/** Ba nhóm tình trạng trên màn: đang chờ đổi mật khẩu tạm (kể cả vừa được cấp lại), đang khóa, đang dùng, đã ngừng. */
export type AccountState = 'waiting' | 'locked' | 'using' | 'closed'
export const accountState = ({ status, mustChangePassword }: Pick<AccountRow, 'status' | 'mustChangePassword'>): AccountState =>
  status === 'INACTIVE' ? 'closed' : status === 'LOCKED' ? 'locked' : status === 'PENDING_ACTIVATION' || mustChangePassword ? 'waiting' : 'using'

const STATE_ORDER: AccountState[] = ['waiting', 'locked', 'using', 'closed']
const ROLE_ORDER: ManagedRole[] = ['BOARD', 'TECH_ADMIN', 'DEPARTMENT_MANAGER', 'TESTER']
const SEATS = ['CHAIR', 'VICE_STANDING', 'VICE_ACADEMIC'] as const satisfies readonly Seat[]

/** Bạn cần giúp lên đầu, rồi tới Ban Chủ nhiệm (theo ghế), người giữ quyền kỹ thuật, trưởng ban, thành viên. */
export function sortAccounts(accounts: readonly AccountRow[]): AccountRow[] {
  const rank = ({ roles = [] }: AccountRow) =>
    Math.min(99, ...roles.map(({ role, position }) => ROLE_ORDER.indexOf(role) * 10 + (position ? SEATS.indexOf(position) : 5)))
  return accounts.toSorted(
    (a, b) =>
      STATE_ORDER.indexOf(accountState(a)) - STATE_ORDER.indexOf(accountState(b)) || rank(a) - rank(b) || a.fullName.localeCompare(b.fullName, 'vi'),
  )
}

/** Bỏ dấu và viết hoa để tìm "khanh van" ra "Khánh Vân". */
export const fold = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').replace(/đ/gi, 'd').toLowerCase()
export const matchesAccount = (account: AccountRow, query: string) =>
  [account.fullName, account.username, account.email ?? ''].some((text) => fold(text).includes(fold(query.trim())))

/** "Hôm nay 08:40", "Hôm qua 21:15", xa hơn thì "10/12 lúc 20:14", khác năm thì có cả năm. */
export function lastSeen(value: string, now = new Date()): string {
  const days = daysUntil(value, now)
  if (days === 0) return `Hôm nay ${formatTime(value)}`
  if (days === -1) return `Hôm qua ${formatTime(value)}`
  const date = formatDate(value)
  return `${vnParts(value).year === vnParts(now).year ? date.slice(0, 5) : date} lúc ${formatTime(value)}`
}

// ─── Vai ──────────────────────────────────────────────────────────────────

export type RoleRow = {
  id: string
  role: ManagedRole
  position: Seat | null
  status: RoleStatus
  startsAt: string
  expiresAt: string | null
  reason: string
  department: { id: string; name: string } | null
}

type Face = { id: string; username: string; fullName: string; avatarUrl: string | null }

export type RoleDecision = {
  id: string
  action: 'GRANT' | 'REVOKE' | 'EXTEND'
  role: ManagedRole
  reason: string
  expiresAt: string | null
  createdAt: string
  user: Face & { twoFactorEnabled: boolean }
  decidedBy: Face
}

export type AccountRoles = {
  user: { id: string; username: string; fullName: string; avatarUrl: string | null; status: AccountStatus; /** chỉ BOARD thấy */ cohort?: string | null; department?: { name: string } | null }
  roles: RoleRow[]
  decisions: { id: string; status: 'PENDING' | 'EXECUTED' | 'CANCELLED'; action: RoleDecision['action']; userRoleId: string | null; expiresAt: string | null }[]
  termEndsAt: string | null
}

/** Một người đang giữ một vai (GET /admin/access-control/roles). */
export type RoleHolder = {
  roleId: string
  userId: string
  fullName: string
  avatarUrl: string | null
  phoneNumber?: string | null
  accountStatus: AccountStatus
  role: ManagedRole
  position: Seat | null
  department: { id: string; name: string } | null
  status: 'PENDING' | 'ACTIVE'
  expiresAt: string | null
  warning: 'overdue' | 'soon' | null
}
export type RoleHolders = {
  termEndsAt: string | null
  memberCount: number
  departments: { id: string; name: string }[]
  holders: RoleHolder[]
}

export const ROLE_LABEL: Record<ManagedRole, string> = {
  DEPARTMENT_MANAGER: 'Trưởng ban',
  BOARD: 'Ban Chủ nhiệm',
  TECH_ADMIN: 'Giữ quyền kỹ thuật',
  TESTER: 'Tester',
}

export const SEAT_LABEL: Record<Seat, string> = { CHAIR: 'Chủ nhiệm', VICE_STANDING: 'Phó Chủ nhiệm thường trực', VICE_ACADEMIC: 'Phó Chủ nhiệm chuyên môn' }
/** Bản ngắn cho thẻ và ô chọn. */
export const SEAT_SHORT: Record<Seat, string> = { CHAIR: 'Chủ nhiệm', VICE_STANDING: 'Phó thường trực', VICE_ACADEMIC: 'Phó chuyên môn' }

/** "Ban Truyền thông" hay "Truyền thông" đều ra "Truyền thông". */
export const bareDepartment = (name: string) => name.replace(/^Ban /, '')

/** "Phó Chủ nhiệm thường trực", "Trưởng ban Sự kiện", "Giữ quyền kỹ thuật". */
export const roleTitle = ({ role, position, department }: HeldRole) =>
  role === 'BOARD' && position ? SEAT_LABEL[position] : role === 'DEPARTMENT_MANAGER' && department ? `Trưởng ban ${bareDepartment(department.name)}` : ROLE_LABEL[role]

// STATE-14
export const ROLE_STATUS_LABEL: Record<RoleStatus, string> = {
  PENDING: 'Chờ kích hoạt',
  ACTIVE: 'Đang hiệu lực',
  EXPIRED: 'Hết hạn',
  REVOKED: 'Đã thu hồi',
}

/** Tên gọi (từ cuối): "Đào Khánh Vân" → "Vân". */
export const givenName = (fullName: string) => fullName.trim().split(/\s+/).at(-1)!
/** Hai từ cuối, để gọi thân mà vẫn phân biệt được: "Khánh Vân". */
export const shortName = (fullName: string) => fullName.trim().split(/\s+/).slice(-2).join(' ')

/** yyyy-mm-dd theo giờ Việt Nam, dùng cho ô chọn ngày. */
export const vnDate = (value: string | Date) => {
  const { year, month, day } = vnParts(value)
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`
}

/**
 * Ngày hết hạn gửi lên API: hết ngày đã chọn theo giờ Việt Nam (23:59:59 +07:00), nhưng không muộn hơn
 * `termEndsAt` (RP-03). Chọn đúng ngày kết thúc nhiệm kỳ thì gửi chính `termEndsAt`, API không báo 422.
 */
export const expiryFor = (date: string, termEndsAt: string | null) => {
  const endOfDay = new Date(`${date}T23:59:59+07:00`)
  return termEndsAt && endOfDay > new Date(termEndsAt) ? new Date(termEndsAt).toISOString() : endOfDay.toISOString()
}

/** Bạn quá hạn và chưa ai nhận thì nói rõ; sắp hết hạn thì đếm ngày. */
export function expiryNote({ expiresAt, warning }: Pick<RoleHolder, 'expiresAt' | 'warning'>): string {
  if (!expiresAt) return 'Không có hạn'
  if (warning === 'overdue') return `Quá hạn từ ${formatDate(expiresAt)}, chưa có người nhận`
  if (warning === 'soon') {
    const days = daysUntil(expiresAt)
    return `Tới ${formatDate(expiresAt)}, ${days <= 0 ? 'hết hạn hôm nay' : `còn ${days} ngày`}`
  }
  return `Tới ${formatDate(expiresAt)}`
}
