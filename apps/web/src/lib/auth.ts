// Kiểu người dùng đăng nhập trả về từ /auth/login và /auth/me (apps/api/src/modules/auth/service.ts → getMe).
// Web chỉ dùng vai trò để ẩn/hiện menu; API vẫn kiểm tra lại mọi request (docs/02 mục 12.7).

export type Role = 'MEMBER' | 'DEPARTMENT_MANAGER' | 'BOARD' | 'TECH_ADMIN'
/** API luôn trả dòng `{ role: 'MEMBER', departmentId }` cùng các vai trò quản lý đang hiệu lực. */
export type RoleGrant = { role: Role; departmentId: string | null }
export type AccountStatus = 'PENDING_ACTIVATION' | 'ACTIVE' | 'LOCKED' | 'INACTIVE'

export type Me = {
  id: string
  username: string
  email?: string
  fullName: string
  avatarUrl?: string | null
  departmentName?: string | null
  status: AccountStatus
  departmentId: string | null
  roles: RoleGrant[]
  mustChangePassword: boolean
  twoFactorEnabled?: boolean
  twoFactorVerified?: boolean
  hasPrivilegedRole?: boolean
  /** vai đòi xác minh 2 bước, kể cả khi `roles` chưa có vì phiên chưa nhập mã; chỉ để gọi tên vai */
  privilegedRole?: 'BOARD' | 'TECH_ADMIN' | null
  /**
   * Bước 2 lớp còn thiếu: `setup` → /account/setup-two-factor, `verify` → /account/two-factor,
   * `regenerate` (vừa dùng mã khôi phục) → /account/recovery-codes.
   */
  twoFactor: 'setup' | 'verify' | 'regenerate' | null
}

/** Vai trò được vào khu /admin (sitemap PAGE-MGT-01). */
export const ADMIN_ROLES = ['DEPARTMENT_MANAGER', 'BOARD', 'TECH_ADMIN'] as const satisfies readonly Role[]

export function hasRole(user: Me | null, role: Role): boolean {
  return user?.roles.some((grant) => grant.role === role) ?? false
}

export function hasAnyRole(user: Me | null, roles: readonly Role[]): boolean {
  return roles.some((role) => hasRole(user, role))
}

/** Chức danh cao nhất để hiện cạnh tên. `managedDepartment`: tên ban đang làm trưởng, dạng "Ban Truyền thông". */
export function roleTitle(user: Me | null, managedDepartment?: string | null): string {
  if (hasRole(user, 'BOARD')) return 'Ban Chủ nhiệm'
  if (hasRole(user, 'DEPARTMENT_MANAGER')) return managedDepartment ? `Trưởng ban ${managedDepartment.replace(/^Ban /, '')}` : 'Trưởng ban'
  if (hasRole(user, 'TECH_ADMIN')) return 'Phụ trách kỹ thuật'
  return 'Thành viên'
}

// Các "cửa" trong chuỗi kiểm tra của route guard (Sitemap mục 6.2, 11.1).
export const ACTIVATE_PATH = '/account/activate'
export const TWO_FACTOR_SETUP_PATH = '/account/setup-two-factor'
export const TWO_FACTOR_VERIFY_PATH = '/account/two-factor'
export const RECOVERY_CODES_PATH = '/account/recovery-codes'

/** Tài khoản phải đổi mật khẩu tạm trước khi dùng bất kỳ trang nào khác (FLOW-09). */
export function needsActivation(user: Me): boolean {
  return user.status === 'PENDING_ACTIVATION' || user.mustChangePassword
}

export type GuardOptions = {
  /** ai được mở trang; thiếu vai trò thì 403 */
  roles?: readonly Role[] | undefined
  /** trang này là một "cửa" trong chuỗi kiểm tra: bỏ qua các bước từ cửa đó trở đi */
  gate?: 'activation' | 'two-factor' | undefined
}

export type GuardResult =
  | { action: 'login' }
  | { action: 'redirect'; to: string }
  | { action: 'forbidden' }
  | { action: 'allow' }

/**
 * Thứ tự kiểm tra route theo Sitemap mục 11.1 (hàm thuần, có unit test):
 * phiên → trạng thái tài khoản / phải đổi mật khẩu → xác thực 2 lớp → vai trò.
 * Bước phạm vi (dữ liệu ban khác) do API trả 404 và trang hiện <NotFound />.
 */
export function guardRedirect(user: Me | null, { roles, gate }: GuardOptions = {}): GuardResult {
  if (!user) return { action: 'login' }
  if (gate === 'activation') return { action: 'allow' }
  if (needsActivation(user)) return { action: 'redirect', to: ACTIVATE_PATH }
  if (gate === 'two-factor') return { action: 'allow' }
  if (user.twoFactor === 'setup') return { action: 'redirect', to: TWO_FACTOR_SETUP_PATH }
  if (user.twoFactor === 'verify') return { action: 'redirect', to: TWO_FACTOR_VERIFY_PATH }
  if (user.twoFactor === 'regenerate') return { action: 'redirect', to: RECOVERY_CODES_PATH }
  if (roles && !hasAnyRole(user, roles)) return { action: 'forbidden' }
  return { action: 'allow' }
}
