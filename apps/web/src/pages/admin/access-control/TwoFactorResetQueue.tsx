import { useState } from 'react'

import { AsyncState } from '../../../components/AsyncState'
import { Button } from '../../../components/Button'
import { ConfirmDialog, type ConfirmValues } from '../../../components/ConfirmDialog'
import { useApi } from '../../../hooks/useApi'
import { useAuth } from '../../../hooks/useAuth'
import { api } from '../../../lib/api'
import { hasRole } from '../../../lib/auth'
import { formatDateTime } from '../../../lib/format'

type Person = { id: string; username: string; fullName: string }
type Reset = { id: string; identityCheck: string; createdAt: string; user: Person; requestedBy: Person }

/** B6 — khối "Khôi phục 2 lớp đang chờ" (RP-14): BOARD đã xác nhận danh tính, một TECH_ADMIN khác thực hiện. */
export function TwoFactorResetQueue() {
  const { user } = useAuth()
  const board = hasRole(user, 'BOARD')
  const tech = hasRole(user, 'TECH_ADMIN')
  const resets = useApi<{ items: Reset[] }>('/admin/access-control/two-factor-resets')
  const [action, setAction] = useState<{ kind: 'execute' | 'cancel'; reset: Reset } | null>(null)
  const [done, setDone] = useState<string | null>(null)
  const executing = action?.kind === 'execute'

  async function confirm(values: ConfirmValues) {
    if (!action) return
    await api(`/admin/accounts/${action.reset.user.id}/two-factor-reset/${action.kind}`, {
      body: action.kind === 'cancel' ? { reason: values.reason } : {},
    })
    setDone(
      action.kind === 'execute'
        ? `Đã xóa 2 lớp cũ của ${action.reset.user.fullName}. Người này đăng nhập lại và thiết lập 2 lớp mới.`
        : 'Đã hủy yêu cầu khôi phục 2 lớp.',
    )
    setAction(null)
    resets.reload()
  }

  return (
    <section aria-labelledby="two-factor-resets" className="flex flex-col gap-3">
      <h2 id="two-factor-resets" className="font-display text-[24px] font-extrabold">Khôi phục 2 lớp đang chờ</h2>
      {done && (
        <p role="status" className="rounded-xl bg-apc-blue-pale px-4 py-3 text-[15px] font-bold text-apc-blue">
          {done}
        </p>
      )}
      <AsyncState loading={resets.loading} error={resets.error} empty={false} onRetry={resets.reload}>
        {resets.data?.items.length === 0 ? (
          <p className="text-muted">Không có yêu cầu khôi phục nào đang chờ.</p>
        ) : (
          <ul className="flex flex-col divide-y-2 divide-ink/10 border-y-2 border-ink">
            {resets.data?.items.map((reset) => {
              const involved = reset.user.id === user?.id || reset.requestedBy.id === user?.id
              return (
                <li key={reset.id} className="flex flex-wrap items-center justify-between gap-3 py-4">
                  <span className="min-w-0 break-words">
                    <span className="block font-bold">
                      {reset.user.fullName} ({reset.user.username})
                    </span>
                    <span className="block text-[14px] text-muted">
                      {reset.requestedBy.fullName} xác nhận danh tính lúc {formatDateTime(reset.createdAt)} · {reset.identityCheck}
                    </span>
                  </span>
                  <span className="flex flex-wrap gap-2">
                    {tech && !involved && <Button onClick={() => setAction({ kind: 'execute', reset })}>Thực hiện khôi phục</Button>}
                    {tech && involved && <span className="text-[14px] text-muted">Yêu cầu liên quan đến chính bạn: cần người khác thực hiện.</span>}
                    {board && (
                      <Button variant="outline" onClick={() => setAction({ kind: 'cancel', reset })}>
                        Hủy yêu cầu
                      </Button>
                    )}
                  </span>
                </li>
              )
            })}
          </ul>
        )}
      </AsyncState>

      <ConfirmDialog
        open={!!action}
        title={executing ? 'Thực hiện khôi phục 2 lớp?' : 'Hủy yêu cầu khôi phục 2 lớp?'}
        description={
          <>
            <strong className="text-ink">{action ? `${action.reset.user.fullName} (${action.reset.user.username})` : ''}</strong>
            <br />
            {executing
              ? 'Mã xác thực và mã khôi phục cũ bị xóa, mọi phiên bị đăng xuất ngay. Vai trò giữ nguyên nhưng chỉ dùng lại được sau khi người này thiết lập 2 lớp mới. Nhật ký ghi cả người xác nhận và bạn.'
              : 'Tài khoản giữ nguyên 2 lớp hiện tại; muốn khôi phục phải ghi yêu cầu mới.'}
          </>
        }
        confirmLabel={executing ? 'Thực hiện khôi phục' : 'Hủy yêu cầu'}
        danger={executing}
        reason={executing ? 'none' : 'required'}
        onConfirm={confirm}
        onClose={() => setAction(null)}
        onReload={() => {
          setAction(null)
          resets.reload()
        }}
      />
    </section>
  )
}
