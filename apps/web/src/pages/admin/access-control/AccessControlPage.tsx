import { useState } from 'react'
import { Link } from 'react-router-dom'

import { AdminPanel } from '../../../components/AdminPanel'
import { AsyncState } from '../../../components/AsyncState'
import { Button } from '../../../components/Button'
import { ConfirmDialog, type ConfirmValues } from '../../../components/ConfirmDialog'
import { useApi } from '../../../hooks/useApi'
import { useAuth } from '../../../hooks/useAuth'
import { api } from '../../../lib/api'
import { hasRole } from '../../../lib/auth'
import { formatDate, formatDateTime } from '../../../lib/format'
import { ROLE_LABEL, type RoleDecision } from '../accounts/accountTypes'
import { TwoFactorResetQueue } from './TwoFactorResetQueue'

type Decisions = { pending: RoleDecision[]; recent: RoleDecision[] }

const STATUS = { PENDING: 'Đang chờ', EXECUTED: 'Đã thực hiện', CANCELLED: 'Đã hủy' } as const

const describe = (decision: RoleDecision) =>
  `${decision.action === 'GRANT' ? 'Gán' : 'Thu hồi'} ${ROLE_LABEL[decision.role]} cho ${decision.user?.fullName ?? '—'} (${decision.user?.username ?? ''})`

/**
 * PAGE-MGT-MEM-07 — hàng đợi quyết định gán/thu hồi TECH_ADMIN (DUAL, Vai trò & quyền §8.6).
 * BOARD theo dõi và hủy; một TECH_ADMIN khác đang hoạt động bấm thực hiện.
 */
export function AccessControlPage() {
  const { user } = useAuth()
  const board = hasRole(user, 'BOARD')
  const tech = hasRole(user, 'TECH_ADMIN')
  const decisions = useApi<Decisions>('/admin/access-control')
  const [action, setAction] = useState<{ kind: 'execute' | 'cancel'; decision: RoleDecision } | null>(null)
  const [done, setDone] = useState<string | null>(null)

  async function confirm(values: ConfirmValues) {
    if (!action) return
    const url = `/admin/access-control/${action.decision.id}/${action.kind}`
    await api(url, { body: action.kind === 'cancel' ? { reason: values.reason } : {} })
    setDone(action.kind === 'execute' ? 'Đã thực hiện quyết định.' : 'Đã hủy quyết định.')
    setAction(null)
    decisions.reload()
  }

  return (
    <main>
      <h1 className="sr-only">Phân quyền</h1>
      <p className="admin-note">Cần hai người: Ban Chủ nhiệm ghi quyết định tại <Link className="underline" to="/admin/accounts">Tài khoản</Link>, một quản trị viên kỹ thuật khác thực hiện.</p>

      {done && (
        <p role="status" className="admin-note">
          {done}
        </p>
      )}

      <AsyncState
        loading={decisions.loading}
        error={decisions.error}
        empty={false}
        onRetry={decisions.reload}
      >
        <AdminPanel>
          <h2 id="pending" className="admin-h2">Đang chờ thực hiện</h2>
          {decisions.data?.pending.length === 0 ? (
            <p className="admin-body text-muted">Không có quyết định nào đang chờ.</p>
          ) : (
            <div className="admin-scroll"><table className="admin-table"><thead><tr><th>Yêu cầu</th><th>Thao tác / trạng thái</th></tr></thead><tbody>
              {decisions.data?.pending.map((decision) => {
                const own = decision.user?.id === user?.id
                // Quyết định gán đã quá ngày hết hạn của vai trò: API trả 409, nên không cho bấm Thực hiện.
                const expired = decision.action === 'GRANT' && !!decision.expiresAt && new Date(decision.expiresAt) <= new Date()
                return (
                  <tr key={decision.id}><td>
                    <span className="min-w-0">
                      <span className="block font-bold">{describe(decision)}</span>
                      <span className="block text-[14px] text-muted">
                        {decision.decidedBy?.fullName} quyết định lúc {formatDateTime(decision.createdAt)}
                        {decision.expiresAt ? ` · hết hạn ${formatDate(decision.expiresAt)}` : ''} · {decision.reason}
                      </span>
                    </span>
                    </td><td><span className="flex flex-wrap gap-2">
                      {tech && !own && !expired && <Button onClick={() => setAction({ kind: 'execute', decision })}>Thực hiện</Button>}
                      {expired && <span className="text-[14px] font-bold text-apc-red">Đã quá ngày hết hạn: Ban Chủ nhiệm cần hủy và ghi quyết định mới.</span>}
                      {tech && own && <span className="text-[14px] text-muted">Quyết định về chính bạn: cần người khác thực hiện.</span>}
                      {board && (
                        <Button variant="outline" onClick={() => setAction({ kind: 'cancel', decision })}>
                          Hủy quyết định
                        </Button>
                      )}
                    </span>
                  </td></tr>
                )
              })}
            </tbody></table></div>
          )}
        </AdminPanel>

        <TwoFactorResetQueue />

        <AdminPanel>
          <h2 id="recent" className="admin-h2">Đã xử lý gần đây</h2>
          {decisions.data?.recent.length === 0 ? (
            <p className="admin-body text-muted">Chưa có.</p>
          ) : (
            <div className="admin-scroll"><table className="admin-table"><thead><tr><th>Yêu cầu</th><th>Thao tác / trạng thái</th></tr></thead><tbody>
              {decisions.data?.recent.map((decision) => (
                <tr key={decision.id}><td>
                  <span className="font-bold">{describe(decision)}</span>
                  </td><td><span className="block text-muted">
                    {STATUS[decision.status]} · quyết định: {decision.decidedBy?.fullName}
                    {decision.executedBy ? ` · thực hiện: ${decision.executedBy.fullName}` : ''}
                    {decision.executedAt ? ` lúc ${formatDateTime(decision.executedAt)}` : ''}
                  </span>
                </td></tr>
              ))}
            </tbody></table></div>
          )}
        </AdminPanel>
      </AsyncState>


      <ConfirmDialog
        open={!!action}
        title={action?.kind === 'execute' ? 'Thực hiện quyết định?' : 'Hủy quyết định?'}
        description={
          <>
            <strong className="text-ink">{action ? describe(action.decision) : ''}</strong>
            <br />
            {action?.kind === 'execute'
              ? 'Vai trò có hiệu lực (hoặc bị thu hồi) ngay; người nhận bị đăng xuất. Nhật ký ghi cả người quyết định và bạn.'
              : 'Quyết định không còn hiệu lực; muốn làm lại phải ghi quyết định mới.'}
          </>
        }
        confirmLabel={action?.kind === 'execute' ? 'Thực hiện' : 'Hủy quyết định'}
        danger={action?.kind === 'execute'}
        reason={action?.kind === 'execute' ? 'none' : 'required'}
        onConfirm={confirm}
        onClose={() => setAction(null)}
      />
    </main>
  )
}
