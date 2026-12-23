import { useState } from 'react'

import { AdminModal } from '../../../components/AdminModal'
import { ConfirmDialog, type ConfirmValues } from '../../../components/ConfirmDialog'
import { TemporaryPasswords } from '../../../components/TemporaryPasswords'
import { useAuth } from '../../../hooks/useAuth'
import { useToast } from '../../../hooks/useToast'
import { useLogout } from '../../../layouts/useLogout'
import { api } from '../../../lib/api'
import { hasRole } from '../../../lib/auth'
import { type AccountRow, type AccountState, accountState, shortName } from './accountTypes'

const STATES: Record<AccountState, { label: string; tone: string }> = {
  waiting: { label: 'Chờ đổi mật khẩu tạm', tone: 'admin-badge-gold' },
  locked: { label: 'Đang khóa', tone: 'admin-badge-red' },
  using: { label: 'Đang dùng', tone: 'admin-badge-blue' },
  closed: { label: 'Đã ngừng', tone: '' },
}

export function StateBadge({ account }: { account: Pick<AccountRow, 'status' | 'mustChangePassword'> }) {
  const { label, tone } = STATES[accountState(account)]
  return <span className={`admin-badge ${tone}`}>{label}</span>
}

export type AccountActionKey = 'reset-password' | 'unlock' | 'lock' | 'revoke-sessions' | 'two-factor-reset'
type ActionAccount = Pick<AccountRow, 'id' | 'fullName' | 'updatedAt' | 'email' | 'avatarUrl' | 'phoneNumber' | 'department'>

// Mỗi việc nói rõ ai bị ảnh hưởng và thế nào (STATE-07). Việc hay gặp thì lý do điền sẵn; khóa và đặt lại 2 bước thì phải tự viết.
const ACTIONS: Record<AccountActionKey, (name: string) => { title: string; effect: string; confirm: string; icon: string; done: string; danger?: boolean; defaultReason?: string; reasonLabel?: string; noReason?: boolean }> = {
  'reset-password': (name) => ({
    title: `Bạn muốn cấp lại mật khẩu cho ${name}?`,
    effect: 'Mật khẩu cũ sẽ không còn dùng được nữa. Bạn sẽ thấy mật khẩu mới đúng một lần để nhắn Zalo cho bạn ấy.',
    confirm: 'Cấp lại cho 1 bạn', icon: 'key',
    done: '',
    defaultReason: 'Bạn ấy chưa đăng nhập được, nhờ cấp lại mật khẩu',
  }),
  unlock: (name) => ({
    title: `Bạn muốn mở khóa cho ${name}?`,
    effect: 'Bạn ấy đăng nhập lại được ngay bằng mật khẩu đang có. Nếu mật khẩu có thể đã lộ, bạn cấp lại mật khẩu sau khi mở nhé.',
    confirm: 'Mở khóa cho 1 bạn', icon: 'lock_open',
    done: `Đã mở khóa cho ${name}`,
    defaultReason: 'Đã nói chuyện và xác nhận đúng bạn ấy',
  }),
  lock: (name) => ({
    title: `Bạn muốn khóa tài khoản của ${name}?`,
    effect: 'Bạn ấy bị đăng xuất ngay trên mọi máy và không đăng nhập được cho tới khi được mở khóa. Hồ sơ và lịch sử vẫn được giữ.',
    confirm: 'Khóa 1 tài khoản', icon: 'block',
    done: `Đã khóa tài khoản của ${name}`,
    danger: true,
  }),
  'revoke-sessions': (name) => ({
    title: `Bạn muốn đăng xuất trên mọi máy của ${name}?`,
    effect: 'Bạn ấy cần đăng nhập lại ở những máy đang mở. Mật khẩu và tài khoản vẫn như cũ.',
    confirm: 'Đăng xuất 1 bạn', icon: 'logout',
    done: `Đã đăng xuất trên mọi máy của ${name}`,
    noReason: true,
  }),
  'two-factor-reset': (name) => ({
    title: `Gửi duyệt đặt lại 2 bước cho ${name}?`,
    effect:
      'Bạn dùng mục này khi bạn ấy mất cả điện thoại lẫn mã dự phòng. Sau khi một bạn giữ quyền kỹ thuật duyệt, mã cũ sẽ được xóa, bạn ấy bị đăng xuất và cài lại 2 bước ở lần đăng nhập sau.',
    confirm: 'Gửi duyệt', icon: 'send',
    done: 'Đã gửi yêu cầu, đang chờ người thứ hai duyệt',
    reasonLabel: 'Bạn đã xác nhận đúng là bạn ấy bằng cách nào',
  }),
}

/**
 * Hỏi lại rồi làm một việc với một tài khoản; cấp lại mật khẩu thì hiện luôn mật khẩu mới. `target` null là đóng.
 * `onChanged` gọi sau khi dữ liệu đã đổi, hoặc khi người khác vừa đổi trước (409).
 */
export function AccountAction({ target, onClose, onChanged }: { target: { key: AccountActionKey; account: ActionAccount } | null; onClose: () => void; onChanged: () => void }) {
  const { user } = useAuth()
  const { logout } = useLogout()
  const toast = useToast()
  const [created, setCreated] = useState<{ account: ActionAccount; password: string } | null>(null)
  // Giữ việc vừa đóng để chữ trong hộp không đổi lúc hộp đang biến mất.
  const [last, setLast] = useState(target)
  if (target && target !== last) setLast(target)
  const spec = last && ACTIONS[last.key](shortName(last.account.fullName))

  async function run({ reason, incidentId }: ConfirmValues) {
    if (!last) return
    const { key, account } = last
    // `updatedAt` của bản đang xem: ai đó vừa sửa trước thì API trả 409 (STATE-09).
    const body = { ...(reason ? { reason } : {}), ...(incidentId ? { incidentId } : {}), updatedAt: account.updatedAt }
    const result = await api<{ temporaryPassword?: string } | undefined>(`/admin/accounts/${account.id}/${key}`, { body })
    // Vừa đăng xuất mọi máy của chính mình: về trang chủ như bấm Đăng xuất.
    if (key === 'revoke-sessions' && account.id === user?.id) return logout()
    if (result?.temporaryPassword) setCreated({ account, password: result.temporaryPassword })
    else toast(ACTIONS[key](shortName(account.fullName)).done)
    onChanged()
  }

  return (
    <>
      <ConfirmDialog
        open={!!target}
        title={spec?.title ?? ''}
        description={spec?.effect}
        confirmLabel={spec?.confirm ?? ''}
        {...(spec ? { confirmIcon: spec.icon } : {})}
        danger={spec?.danger ?? false}
        reason={spec?.noReason ? 'none' : 'required'}
        {...(spec?.reasonLabel ? { reasonLabel: spec.reasonLabel } : {})}
        {...(spec?.defaultReason ? { defaultReason: spec.defaultReason } : {})}
        {...(last?.key === 'lock' ? { incident: hasRole(user, 'BOARD') ? ('optional' as const) : ('required' as const) } : {})}
        onConfirm={run}
        onClose={onClose}
        onReload={onChanged}
      />
      {created && (
        // STATE-03: mật khẩu tạm chỉ hiện một lần ở đây, không nằm trên URL, không gửi email.
        <AdminModal narrow title={`Mật khẩu tạm của ${shortName(created.account.fullName)}`} onClose={() => setCreated(null)}>
          <TemporaryPasswords
            title={`Mật khẩu tạm của ${shortName(created.account.fullName)}`}
            people={[{ ...created.account, department: created.account.department?.name ?? null, temporaryPassword: created.password }]}
          />
        </AdminModal>
      )}
    </>
  )
}
