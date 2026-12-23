import { useState } from 'react'

import { Button } from '../../../components/Button'
import { pillClass } from '../../../components/buttonClass'
import { Icon } from '../../../components/Icon'
import { useApi } from '../../../hooks/useApi'
import { useToast } from '../../../hooks/useToast'
import { api, ApiError } from '../../../lib/api'
import { fillTemplate } from '../../../lib/email'
import type { MailboxStatus } from '../email-deliveries/types'
import type { MessageItem } from './types'

const CHANNELS = [
  ['EMAIL', 'Email'],
  ['ZALO', 'Zalo'],
] as const

const BUTTON_KIND = { primary: '', outline: '!bg-paper !text-ink shadow-[inset_0_0_0_1.5px_#9FB0C6]', zalo: '!bg-apc-blue' } as const

/** "Người nhận sẽ thấy": lời đang soạn điền dữ liệu mẫu, dạng thư hoặc tin Zalo. */
export function MessagePreview({ item, subject, body, dirty }: { item: MessageItem; subject: string; body: string; dirty: boolean }) {
  const [picked, setPicked] = useState<'EMAIL' | 'ZALO'>('EMAIL')
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')
  const toast = useToast()
  const emailAllowed = item.channel === 'EMAIL'
  const channel = emailAllowed ? picked : 'ZALO'
  const text = fillTemplate(body, item.samples).text
  // Trong thư, mã đơn đứng trên lời ký.
  const [main, sign] = text.split(/\n{2,}(?=Thân mến(?:\n?.)*$)/)
  const connected = useApi<MailboxStatus>('/admin/email/status').data?.configured !== false

  async function sendTest() {
    setPending(true)
    setError('')
    try {
      await api(`/admin/message-templates/${item.key}/test`, { method: 'POST' })
      toast('Tụi mình đang gửi thư thử tới email của bạn.')
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : 'Tụi mình chưa gửi thử được. Bạn thử lại giúp nhé.')
    } finally {
      setPending(false)
    }
  }

  return (
    <section aria-label="Xem trước" className="grid content-start gap-3">
      <div className="flex items-center justify-between gap-2">
        <h2 className="font-extrabold">Người nhận sẽ thấy</h2>
        <div role="group" aria-label="Kiểu tin" className="flex gap-2">
          {CHANNELS.filter(([value]) => emailAllowed || value === 'ZALO').map(([value, label]) => (
            <button key={value} type="button" className={pillClass(channel === value)} aria-pressed={channel === value} onClick={() => setPicked(value)}>
              {label}
            </button>
          ))}
        </div>
      </div>

      {channel === 'EMAIL' ? (
        <div className="message-preview">
          <header>
            <b className="block">{fillTemplate(subject, item.samples).text}</b>
            <span className="text-[14px] text-muted">CLB Lập trình Ứng dụng APC</span>
          </header>
          <div>
            {item.image && <img src={`/assets/mascot/${item.image}.webp`} alt="" width={96} height={110} className="mx-auto h-[110px] w-auto" />}
            <p className="whitespace-pre-line">{main}</p>
            {item.note?.split('\n').map((line, index) => <p key={line} className={index === 0 ? 'font-extrabold' : undefined}>{line}</p>)}
            {sign && <p className="whitespace-pre-line">{sign}</p>}
            {item.button && <span className={`message-button ${BUTTON_KIND[item.buttonKind]}`}>{item.button}</span>}
          </div>
        </div>
      ) : (
        <p className="message-bubble">{text}</p>
      )}

      {emailAllowed ? (
        <>
          <Button type="button" variant="outline" className="w-full" disabled={pending || dirty || !connected} onClick={sendTest}>
            <Icon name="send" className="text-[20px]" />
            {pending ? 'Đang gửi…' : 'Gửi thử cho mình'}
          </Button>
          {(dirty || !connected) && (
            <p className="text-[14px] text-muted">{connected ? 'Bạn lưu thay đổi rồi gửi thử nhé.' : 'Sau khi kết nối hộp thư, bạn sẽ gửi thử được.'}</p>
          )}
          {error && <p role="alert" className="text-[14px] font-bold text-apc-red-deep">{error}</p>}
        </>
      ) : (
        <p className="text-[14px] text-muted">Tin này chỉ nhắn riêng qua Zalo, không gửi email.</p>
      )}
    </section>
  )
}
