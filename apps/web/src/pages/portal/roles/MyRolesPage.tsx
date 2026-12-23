import { Link } from 'react-router-dom'

import { AsyncState } from '../../../components/AsyncState'
import { Icon } from '../../../components/Icon'
import { useApi } from '../../../hooks/useApi'
import { formatDate } from '../../../lib/format'
import { departmentLabel } from '../feed/text'

type RoleItem = {
  id: string
  role: 'MEMBER' | 'DEPARTMENT_MANAGER' | 'BOARD' | 'TECH_ADMIN'
  department: { id: string; name: string; code: string } | null
  status: 'PENDING' | 'ACTIVE' | 'EXPIRED' | 'REVOKED'
  startsAt: string
  expiresAt: string | null
}

const ROLE_NAMES: Record<RoleItem['role'], string> = {
  MEMBER: 'Thành viên',
  DEPARTMENT_MANAGER: 'Trưởng ban',
  BOARD: 'Ban Chủ nhiệm',
  TECH_ADMIN: 'Giữ quyền kỹ thuật',
}

const ROLE_DESCRIPTIONS: Record<RoleItem['role'], string> = {
  MEMBER: 'Ai trong CLB cũng có vai này: xem Bảng tin, sự kiện, danh bạ, tài liệu và sửa hồ sơ của mình.',
  DEPARTMENT_MANAGER: 'Lo thành viên, bài viết, sự kiện và tài liệu của ban mình.',
  BOARD: 'Lo mọi việc của CLB trong nhiệm kỳ.',
  TECH_ADMIN: 'Lo phần kỹ thuật của trang web và tài khoản.',
}

const STATUS_BADGES: Record<RoleItem['status'], { label: string; className: string }> = {
  ACTIVE: { label: 'Đang hiệu lực', className: 'admin-badge-blue' },
  PENDING: { label: 'Chờ kích hoạt', className: 'admin-badge-gold' },
  EXPIRED: { label: 'Đã hết hạn', className: '' },
  REVOKED: { label: 'Đã thu hồi', className: 'admin-badge-red' },
}

const DAY_MS = 86_400_000

/** Số ngày còn lại của vai đang hiệu lực, chỉ khi trong 30 ngày tới; còn xa hoặc không thời hạn thì null. */
function daysLeft({ expiresAt, status }: RoleItem) {
  if (!expiresAt || status !== 'ACTIVE') return null
  const days = Math.ceil((new Date(expiresAt).getTime() - Date.now()) / DAY_MS)
  return days > 0 && days <= 30 ? days : null
}

export function MyRolesPage() {
  const { data: roles, loading, error, reload } = useApi<RoleItem[]>('/portal/me/roles')

  return (
    <main className="max-w-[760px]">
      <Link to="/portal/account/security" className="mb-1 inline-flex min-h-11 items-center gap-1.5 font-extrabold text-apc-blue hover:underline">
        <Icon name="arrow_back" className="text-[20px]" />
        Mật khẩu và bảo mật
      </Link>
      <h1 className="portal-title">Vai trò của tôi</h1>
      <AsyncState loading={loading} error={error} empty={!roles || roles.length === 0} emptyText="Tụi mình chưa thấy vai trò nào của bạn" onRetry={reload}>
        <ul className="grid gap-3">
          {roles?.map((role) => {
            const badge = STATUS_BADGES[role.status]
            const left = daysLeft(role)
            return (
              <li key={role.id} className="portal-card grid gap-1 px-[18px] py-4">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="mr-1 font-display text-[21px] font-bold leading-tight">{ROLE_NAMES[role.role]}</h2>
                  <span className={`admin-badge ${badge.className}`}>{badge.label}</span>
                  {left !== null && <span className="admin-badge admin-badge-red">Hết hạn sau {left} ngày</span>}
                </div>
                <p>{ROLE_DESCRIPTIONS[role.role]}</p>
                <p className="text-[15px] text-muted">
                  {role.department ? departmentLabel(role.department.name) : 'Cả CLB'}, từ {formatDate(role.startsAt)}
                  {role.expiresAt && ` tới ${formatDate(role.expiresAt)}`}
                </p>
              </li>
            )
          })}
        </ul>
      </AsyncState>
    </main>
  )
}
