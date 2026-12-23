import { type ReactNode, useState } from 'react'
import { useParams } from 'react-router-dom'

import { ModalCloseButton, ModalTitle } from '../../../../components/AdminModal'
import { AsyncState } from '../../../../components/AsyncState'
import { Button } from '../../../../components/Button'
import type { ButtonVariant } from '../../../../components/buttonClass'
import { Icon } from '../../../../components/Icon'
import { PersonAvatar } from '../../../../components/PersonAvatar'
import { useApi } from '../../../../hooks/useApi'
import { useAuth } from '../../../../hooks/useAuth'
import { hasRole } from '../../../../lib/auth'
import { formatDateTime } from '../../../../lib/format'
import { type AccountDetail, accountState, givenName, lastSeen, shortName } from '../accountTypes'
import { AccountAction, type AccountActionKey, StateBadge } from '../shared'

/** Một việc làm được với tài khoản: tên việc, khi nào dùng, và nút. Nút xám thì `note` nói vì sao. */
function ActionRow({ title, note, label, icon, variant = 'outline', disabled = false, onClick }: { title: string; note: string; label: string; icon: string; variant?: ButtonVariant; disabled?: boolean; onClick: () => void }) {
  return (
    <li className="flex items-center gap-4 border-t border-[#d5dde8] py-2.5">
      <p className="min-w-0 flex-1 leading-snug">
        <b className="block">{title}</b>
        <span className="text-muted">{note}</span>
      </p>
      <Button variant={variant} disabled={disabled} onClick={onClick}>
        <Icon name={icon} className="text-[20px]" />
        {label}
      </Button>
    </li>
  )
}

/** Chỉ người giữ quyền kỹ thuật thấy: bạn này đang mở web ở máy nào. */
function Sessions({ account }: { account: AccountDetail }) {
  const { sessions = [], failedLoginAttempts = 0, lockoutUntil } = account
  const blocked = lockoutUntil && new Date(lockoutUntil) > new Date()
  return (
    <section className="border-t border-[#d5dde8] py-3">
      <h2 className="font-extrabold">{sessions.length > 0 ? `Đang đăng nhập ở ${sessions.length} máy` : 'Đang không đăng nhập ở máy nào'}</h2>
      <p className="text-muted">
        {blocked ? `Bạn ấy nhập sai nhiều lần nên tạm chưa đăng nhập được tới ${formatDateTime(lockoutUntil)}.` : `Bạn ấy đã nhập sai mật khẩu ${failedLoginAttempts} lần liên tiếp.`}
      </p>
      <ul>
        {sessions.map((session) => (
          <li key={session.id} className="mt-2 rounded-lg bg-soft px-3 py-2">
            <b>{lastSeen(session.lastActiveAt)}</b>
            <span className="text-muted">
              , IP {session.ipAddress ?? 'không rõ'}, {session.twoFactorVerified ? 'đã nhập mã 2 bước' : 'chưa nhập mã 2 bước'}
            </span>
            <span className="block break-all font-code text-[13px] text-muted">{session.userAgent ?? 'Không rõ trình duyệt'}</span>
          </li>
        ))}
      </ul>
    </section>
  )
}

/** "hôm nay 09:48", "vào 20/12 lúc 09:48" */
const lockedOn = (at: string) => lastSeen(at).toLowerCase().replace(/^(?=\d)/, 'vào ')

/** PAGE-MGT-MEM-05: tài khoản của một bạn và những việc hỗ trợ được. BOARD và TECH_ADMIN thấy phần khác nhau (docs/02 §8.2). */
export function AccountDetailPage() {
  const { id = '' } = useParams()
  const { user } = useAuth()
  const board = hasRole(user, 'BOARD')
  const tech = hasRole(user, 'TECH_ADMIN')
  const account = useApi<AccountDetail>(`/admin/accounts/${encodeURIComponent(id)}`)
  const [action, setAction] = useState<{ key: AccountActionKey; account: AccountDetail } | null>(null)
  const data = account.data

  function rows(account: AccountDetail): ReactNode {
    const ask = (key: AccountActionKey) => () => setAction({ key, account })
    const name = givenName(account.fullName)
    const state = accountState(account)
    const self = account.id === user?.id
    if (state === 'closed') return <p className="border-t border-[#d5dde8] py-4 text-muted">Tài khoản này đã ngừng nên không cần làm gì thêm. Hồ sơ và lịch sử vẫn được giữ.</p>
    const resetting = (account.twoFactorResets?.length ?? 0) > 0
    return (
      <ul>
        {board && !self && (
          <ActionRow
            title="Cấp lại mật khẩu"
            note={state === 'locked' ? 'Bạn mở khóa tài khoản trước, rồi cấp lại mật khẩu nhé' : 'Web sẽ tạo một mật khẩu tạm mới để bạn nhắn Zalo cho bạn ấy'}
            label="Cấp lại"
            icon="lock_reset"
            disabled={state === 'locked'}
            variant={state === 'waiting' ? 'primary' : 'outline'}
            onClick={ask('reset-password')}
          />
        )}
        <ActionRow title={self ? 'Đăng xuất trên mọi máy của bạn' : `Đăng xuất trên máy của ${name}`} note={self ? 'Bạn sẽ cần đăng nhập lại, kể cả ở máy này' : 'Dùng khi bạn ấy mất máy hoặc quên đăng xuất'} label="Đăng xuất" icon="logout" onClick={ask('revoke-sessions')} />
        {board && !self && (
          <ActionRow
            title="Đặt lại 2 bước"
            note={
              resetting
                ? 'Đã gửi rồi, đang chờ người thứ hai duyệt ở mục Phân quyền'
                : !account.twoFactorEnabled
                  ? 'Bạn ấy chưa bật 2 bước nên chưa cần đặt lại'
                  : account.status !== 'ACTIVE'
                    ? 'Bạn mở khóa tài khoản trước, rồi gửi duyệt nhé'
                    : 'Dùng khi bạn ấy mất điện thoại. Cần người thứ hai duyệt'
            }
            label="Gửi duyệt"
            icon="phonelink_erase"
            disabled={resetting || !account.twoFactorEnabled || account.status !== 'ACTIVE'}
            onClick={ask('two-factor-reset')}
          />
        )}
        {!self && state !== 'locked' && (
          <ActionRow
            title="Khóa tài khoản"
            note={board ? 'Bạn ấy sẽ không đăng nhập được nữa, hồ sơ và lịch sử vẫn được giữ' : 'Chỉ dùng khi đang xử lý sự cố, cần có mã sự cố'}
            label="Khóa"
            icon="block"
            variant="danger"
            onClick={ask('lock')}
          />
        )}
      </ul>
    )
  }

  return (
    <main className="person-box">
      <AsyncState loading={account.loading} error={account.error} empty={false} skeleton="record" onRetry={account.reload}>
        {data && (
          <>
            <ModalTitle>{`Tài khoản của ${data.fullName}`}</ModalTitle>
            <div className="person-row mb-3">
              <PersonAvatar name={data.fullName} src={data.avatarUrl ?? null} size={52} />
              <div className="min-w-0 flex-1 leading-tight">
                <h1 className="admin-title">{data.fullName}</h1>
                <p className="text-muted [overflow-wrap:anywhere]">{data.email ?? data.username}</p>
              </div>
              <StateBadge account={data} />
            </div>

            {data.id === user?.id && <p className="admin-note">Đây là tài khoản của bạn. Việc khóa hay cấp lại mật khẩu cần một bạn khác làm giúp.</p>}
            {!board && data.status === 'LOCKED' && <p className="admin-note">Tài khoản này đang bị khóa. Chỉ Ban Chủ nhiệm mở khóa được.</p>}
            {board && data.status === 'LOCKED' && (
              <section className="mb-3 rounded-[14px] border border-[#d5dde8] p-4">
                <h2 className="font-extrabold">Lý do khóa</h2>
                <p className="mt-0.5">
                  {data.lockReason ? `${data.lockReason.replace(/[.\s]+$/, '')}. ` : 'Tụi mình không thấy lý do được ghi lại. '}
                  {data.lockedAt && `${data.lockedBy ? shortName(data.lockedBy.fullName) : 'Một bạn quản trị'} đã khóa ${lockedOn(data.lockedAt)}. `}
                  Sau khi mở khóa, bạn nhắn bạn ấy đổi mật khẩu nhé.
                </p>
                <Button className="mt-2.5" onClick={() => setAction({ key: 'unlock', account: data })}>
                  <Icon name="lock_open" className="text-[20px]" />
                  Mở khóa
                </Button>
              </section>
            )}

            {rows(data)}
            {tech && !board && <Sessions account={data} />}
          </>
        )}
      </AsyncState>
      <div className="admin-actions">
        <ModalCloseButton>Đóng</ModalCloseButton>
      </div>
      <AccountAction target={action} onClose={() => setAction(null)} onChanged={account.reload} />
    </main>
  )
}
