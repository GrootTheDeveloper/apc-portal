import { AdminPanel } from '../../../components/AdminPanel'
import { AsyncState } from '../../../components/AsyncState'
import { useApi } from '../../../hooks/useApi'
import { formatDate } from '../../../lib/format'

type RoleItem = {
  id: string
  role: 'MEMBER' | 'DEPARTMENT_MANAGER' | 'BOARD' | 'TECH_ADMIN'
  departmentId: string | null
  department: { id: string; name: string; code: string } | null
  status: 'PENDING' | 'ACTIVE' | 'EXPIRED' | 'REVOKED'
  startsAt: string
  expiresAt: string | null
  isBaseRole: boolean
}

const ROLE_NAMES: Record<string, string> = {
  MEMBER: 'Thành viên',
  DEPARTMENT_MANAGER: 'Trưởng ban',
  BOARD: 'Ban Chủ nhiệm',
  TECH_ADMIN: 'Giữ quyền kỹ thuật',
}

const ROLE_DESCRIPTIONS: Record<string, string> = {
  MEMBER: 'Ai trong CLB cũng có vai này: xem Bảng tin, sự kiện, danh bạ, tài liệu và sửa hồ sơ của mình.',
  DEPARTMENT_MANAGER: 'Lo thành viên, bài viết, sự kiện và tài liệu của ban mình.',
  BOARD: 'Lo mọi việc của CLB trong nhiệm kỳ.',
  TECH_ADMIN: 'Lo phần kỹ thuật của trang web và tài khoản.',
}

const STATUS_BADGES: Record<string, { label: string; className: string }> = {
  ACTIVE: { label: 'Đang hiệu lực', className: 'admin-badge-blue' },
  PENDING: { label: 'Chờ kích hoạt', className: 'admin-badge-gold' },
  EXPIRED: { label: 'Đã hết hạn', className: '' },
  REVOKED: { label: 'Đã thu hồi', className: 'admin-badge-red' },
}

function getExpiryWarning(expiresAt: string | null, status: string): { warning: boolean; text?: string } {
  if (!expiresAt || status !== 'ACTIVE') return { warning: false }
  const expireTime = new Date(expiresAt).getTime()
  const now = Date.now()
  const msInDay = 24 * 60 * 60 * 1000
  const daysLeft = Math.ceil((expireTime - now) / msInDay)

  if (daysLeft > 0 && daysLeft <= 30) {
    return {
      warning: true,
      text: `Hết hạn sau ${daysLeft} ngày`,
    }
  }
  return { warning: false }
}

export function MyRolesPage() {
  const { data: roles, loading, error, reload } = useApi<RoleItem[]>('/portal/me/roles')

  return (
    <main>
      <h1 className="portal-title">Vai trò của tôi</h1>
      <AdminPanel>
        <AsyncState
          loading={loading}
          error={error}
          empty={!roles || roles.length === 0}
          emptyText="Tụi mình chưa thấy vai trò nào của bạn"
          onRetry={reload}
        >
          <div className="admin-scroll">
            <table className="admin-table">
              <thead>
                <tr>
                  <th>Vai trò</th>
                  <th>Ban</th>
                  <th>Trạng thái</th>
                  <th>Hiệu lực từ</th>
                  <th>Hết hạn</th>
                </tr>
              </thead>
              <tbody>
                {roles?.map((role) => {
                  const statusBadge = STATUS_BADGES[role.status] ?? { label: role.status, className: '' }
                  const expiry = getExpiryWarning(role.expiresAt, role.status)
                  return (
                    <tr key={role.id}>
                      <td>
                        <div className="flex flex-wrap items-center gap-2 font-bold">
                          {ROLE_NAMES[role.role] ?? role.role}
                          {role.isBaseRole && <span className="admin-badge">Ai cũng có</span>}
                        </div>
                        <div className="text-[13px] text-muted">{ROLE_DESCRIPTIONS[role.role]}</div>
                      </td>
                      <td>{role.department?.name ?? 'Cả CLB'}</td>
                      <td>
                        <span className={`admin-badge ${statusBadge.className}`}>{statusBadge.label}</span>
                      </td>
                      <td className="whitespace-nowrap">{formatDate(role.startsAt)}</td>
                      <td className="whitespace-nowrap">
                        {role.expiresAt ? formatDate(role.expiresAt) : 'Không thời hạn'}
                        {expiry.warning && <span className="admin-badge admin-badge-red ml-2">{expiry.text}</span>}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </AsyncState>
      </AdminPanel>
    </main>
  )
}
