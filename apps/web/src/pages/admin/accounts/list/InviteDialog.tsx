import { useState } from 'react'

import { AdminModal, ModalCloseButton, ModalTitle } from '../../../../components/AdminModal'
import { Button } from '../../../../components/Button'
import { FieldError } from '../../../../components/FieldError'
import { PersonAvatar } from '../../../../components/PersonAvatar'
import { useToast } from '../../../../hooks/useToast'
import { api, ApiError } from '../../../../lib/api'
import type { AccountRow } from '../accountTypes'

type Props = { accounts: readonly AccountRow[]; onClose: () => void; onSent: () => void }

/** Gửi thư mời cho các bạn chưa vào lần nào. Ai cũng được chọn sẵn, bỏ dấu người chưa muốn gửi. */
export function InviteDialog({ accounts, onClose, onSent }: Props) {
  const toast = useToast()
  const [skipped, setSkipped] = useState<readonly string[]>([])
  const [sending, setSending] = useState(false)
  const [error, setError] = useState('')
  const chosen = accounts.filter(({ id }) => !skipped.includes(id))

  async function send() {
    setSending(true)
    setError('')
    try {
      const { sent } = await api<{ sent: number }>('/admin/accounts/invitations', { body: { ids: chosen.map(({ id }) => id) } })
      toast(`Đã gửi thư mời cho ${sent} bạn`)
      onSent()
      onClose()
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : 'Tụi mình chưa gửi được. Bạn thử lại giúp nhé.')
      setSending(false)
    }
  }

  return (
    <AdminModal small title="Gửi thư mời vào Portal" onClose={onClose}>
      <ModalTitle note="Mỗi bạn nhận một link để tự đặt mật khẩu, dùng được trong 72 giờ">Gửi thư mời vào Portal</ModalTitle>
      <ul aria-label="Người nhận" className="grid gap-1 pb-3">
        {accounts.map(({ id, fullName, email, avatarUrl }) => (
          <li key={id}>
            <label className="flex min-h-14 cursor-pointer items-center gap-3 rounded-[10px] px-2.5 py-1.5 hover:bg-soft">
              <input type="checkbox" className="h-5 w-5 shrink-0 accent-apc-blue" checked={!skipped.includes(id)} disabled={sending} onChange={(event) => setSkipped(event.target.checked ? skipped.filter((item) => item !== id) : [...skipped, id])} />
              <PersonAvatar name={fullName} src={avatarUrl ?? null} size={38} />
              <span className="min-w-0 leading-snug">
                <b className="block">{fullName}</b>
                <span className="text-muted [overflow-wrap:anywhere]">{email}</span>
              </span>
            </label>
          </li>
        ))}
      </ul>
      {error && <FieldError messages={[error]} />}
      <div className="admin-actions">
        <ModalCloseButton disabled={sending}>Để sau</ModalCloseButton>
        <Button disabled={sending || chosen.length === 0} onClick={send}>
          {sending ? 'Đang gửi…' : `Gửi cho ${chosen.length} bạn`}
        </Button>
      </div>
    </AdminModal>
  )
}
