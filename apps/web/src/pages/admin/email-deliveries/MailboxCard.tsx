import { useState } from 'react'

import { Button } from '../../../components/Button'
import { Icon } from '../../../components/Icon'
import { useApi } from '../../../hooks/useApi'
import { useToast } from '../../../hooks/useToast'
import { api, ApiError } from '../../../lib/api'
import type { MailboxStatus } from './types'

/** Hộp thư gửi đi: địa chỉ, đã nối chưa, gửi thử cho mình. Chỉ Ban Chủ nhiệm và kỹ thuật. */
export function MailboxCard({ onSent }: { onSent: () => void }) {
  const status = useApi<MailboxStatus>('/admin/email/status')
  const toast = useToast()
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')

  async function test() {
    setPending(true)
    setError('')
    try {
      await api('/admin/email/test', { method: 'POST' })
      toast('Tụi mình đang gửi thư thử tới email của bạn.')
      onSent()
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : 'Tụi mình chưa gửi thử được. Bạn thử lại giúp nhé.')
    } finally {
      setPending(false)
    }
  }

  if (status.error) {
    return (
      <div role="alert" className="admin-note admin-note-red">
        {status.error.message}{' '}
        <button type="button" className="underline" onClick={status.reload}>
          Thử lại
        </button>
      </div>
    )
  }
  if (!status.data) return null
  const { from, configured, failing, replyTo } = status.data
  const [label, tone] = !configured ? ['Chưa kết nối', 'admin-badge-gold'] : failing ? ['Đang lỗi', 'admin-badge-red'] : ['Đang chạy', 'admin-badge-blue']
  return (
    <div className="grid content-start gap-3">
      <section className="admin-panel !rounded-[14px] p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-display text-[20px] font-bold">Hộp thư gửi đi</h2>
          <span className={`admin-badge ${tone}`}>{label}</span>
        </div>
        {configured && (
          <>
            <p className="mt-1 break-all font-extrabold">{from}</p>
            <p className="text-muted">
              Khi có bạn trả lời email, thư phản hồi sẽ về {!replyTo || replyTo === from ? 'hộp thư này' : <b className="inline-block max-w-full break-words">{replyTo}</b>}.
            </p>
            {failing && <p className="mt-1 font-bold text-apc-red-deep">Lượt gửi gần nhất không vào được máy chủ thư. Bạn nhờ người giữ quyền kỹ thuật xem lại giúp nhé.</p>}
          </>
        )}
        <Button type="button" variant="outline" className="mt-3 w-full" disabled={pending || !configured} onClick={test}>
          <Icon name="send" className="text-[20px]" />
          {pending ? 'Đang gửi…' : 'Gửi thử cho mình'}
        </Button>
        {!configured && <p className="mt-2 text-[14px] text-muted">Sau khi kết nối hộp thư, bạn sẽ gửi thử được.</p>}
        {error && <p role="alert" className="mt-2 text-[14px] font-bold text-apc-red-deep">{error}</p>}
      </section>
      {!configured && (
        <section className="admin-note admin-note-gold">
          <h2 className="flex items-center gap-2 font-extrabold">
            <Icon name="link_off" className="text-[22px]" />
            Chưa kết nối hộp thư
          </h2>
          <p className="mt-1 font-normal">
            Web vẫn soạn sẵn lời nhắn để bạn bấm Nhắn Zalo gửi cho từng bạn. Sau khi kết nối hộp thư, các thư trước đó sẽ không tự gửi lại.
          </p>
        </section>
      )}
    </div>
  )
}
