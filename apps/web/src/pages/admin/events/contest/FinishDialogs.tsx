import { useRef, useState } from 'react'

import { AdminModal, ModalCloseButton } from '../../../../components/AdminModal'
import { Button } from '../../../../components/Button'
import { Icon } from '../../../../components/Icon'
import { api, ApiError } from '../../../../lib/api'
import { copyText } from '../../../../lib/zalo'
import type { AdminEvent } from '../types'
import { type Prize, type Results, swappedPrizes, winnersOf } from './types'

const failText = (caught: unknown) => (caught instanceof ApiError ? caught.message : 'Tụi mình chưa làm được việc này, bạn thử lại nhé.')

/** Cấp giấy cho mọi bạn thi đủ các vòng. */
export function PapersDialog({ eventId, results, onClose, onDone }: { eventId: string; results: Results; onClose: () => void; onDone: (count: number) => void }) {
  const [pending, setPending] = useState(false)
  const [problem, setProblem] = useState('')
  const { prizes, participation, issued } = results.papers
  const total = prizes + participation
  const prizeNames = results.prizes.filter((prize) => winnersOf(results, prize).length > 0).map(({ name }) => name)

  async function issue() {
    if (pending) return
    setPending(true)
    setProblem('')
    try {
      const { issued: count } = await api<{ issued: number }>(`/admin/events/${eventId}/certificates`, { method: 'POST' })
      onDone(count)
    } catch (caught) {
      setProblem(failText(caught))
      setPending(false)
    }
  }

  const row = (icon: string, title: string, text: string, count: number) => (
    <li className="flex items-center gap-3 rounded-xl bg-soft px-3.5 py-2.5">
      <Icon name={icon} className="text-[26px] text-apc-blue" />
      <p className="min-w-0 flex-1 leading-[1.4]">
        <b className="block">{title}</b>
        <span className="text-[14.5px] text-muted">{text}</span>
      </p>
      <b className="font-display text-[21px] font-extrabold">{count}</b>
    </li>
  )

  return (
    <AdminModal sheet title={issued > 0 ? 'Cấp lại giấy?' : `Cấp giấy cho ${total} bạn?`} onClose={onClose}>
      <div className="px-1 pb-4 sm:px-2">
        {problem && (
          <p role="alert" className="admin-note admin-note-red">
            {problem}
          </p>
        )}
        <ul className="grid gap-2">
          {row('workspace_premium', 'Giấy giải', prizeNames.join(', ') || 'Chưa có bạn nào được chọn giải', prizes)}
          {row('description', 'Giấy tham gia', `Dành cho các bạn còn lại thi đủ ${results.hasQualifier ? 'hai vòng' : 'vòng chung kết'}`, participation)}
        </ul>
        <p className="mt-2.5 text-muted">
          {issued > 0 ? 'Bạn nào đã có giấy đúng thì giữ nguyên. Tụi mình chỉ cấp phần còn thiếu và cập nhật giấy vừa đổi giải.' : 'Thành viên sẽ thấy giấy trong mục Hành trình, còn khách sẽ nhận đường dẫn qua email.'}
        </p>
      </div>
      <div className="admin-actions">
        <ModalCloseButton disabled={pending}>Quay lại</ModalCloseButton>
        <Button type="button" disabled={pending} onClick={() => void issue()}>
          <Icon name="description" className="text-[20px]" />
          {pending ? 'Đang cấp…' : issued > 0 ? 'Cấp lại giấy' : `Cấp ${total} giấy`}
        </Button>
      </div>
    </AdminModal>
  )
}

type PublishDialogProps = { event: AdminEvent; results: Results; onClose: () => void; onPick: (prize: Prize) => void; onDone: () => void }

/** Báo kết quả lên trang cuộc thi, kèm tin chép cho nhóm. Báo rồi thì hộp này chỉ còn phần chép tin. */
export function PublishDialog({ event, results, onClose, onPick, onDone }: PublishDialogProps) {
  const [pending, setPending] = useState(false)
  const [problem, setProblem] = useState('')
  const [copied, setCopied] = useState<boolean | null>(null)
  const message = useRef<HTMLTextAreaElement>(null)
  const published = results.publishedAt !== null
  const swapped = published ? undefined : swappedPrizes(results)
  const reminders = published
    ? []
    : results.prizes.flatMap((prize) => {
        const count = winnersOf(results, prize).length
        const told = count === 0 ? 'hiện chưa có người đạt giải.' : count < prize.quantity ? `mới chọn ${count} trên ${prize.quantity} người.` : swapped?.[0] === prize ? `đang kém hạng hơn giải ${swapped[1].name}, bạn xem lại nhé.` : ''
        return told ? [{ prize, told }] : []
      })
  const text = `${event.title} đã có kết quả rồi. Bạn vào ${window.location.origin}/contests/${event.slug} để xem điểm và giải nhé.`

  async function copy() {
    const ok = await copyText(message.current!.value)
    setCopied(ok)
    if (!ok) message.current?.select()
  }

  async function publish() {
    if (pending) return
    setPending(true)
    setProblem('')
    try {
      await api(`/admin/events/${event.id}/results/publish`, { method: 'POST' })
      onDone()
    } catch (caught) {
      setProblem(failText(caught))
      setPending(false)
    }
  }

  return (
    <AdminModal sheet title={published ? 'Chép tin cho nhóm' : 'Báo kết quả?'} onClose={onClose}>
      <div className="px-1 pb-4 sm:px-2">
        {problem && (
          <p role="alert" className="admin-note admin-note-red">
            {problem}
          </p>
        )}
        {reminders.map(({ prize, told }) => (
          <div key={prize.name} className="mb-2 flex min-h-14 items-center gap-3 rounded-xl bg-apc-gold-pale py-1 pl-3.5 pr-2">
            <Icon name="warning" className="text-[22px] text-[#6B4700]" />
            <b className="min-w-0 flex-1 leading-[1.4]">
              Giải {prize.name} {told}
            </b>
            <Button type="button" variant="text" className="shrink-0" disabled={pending} onClick={() => onPick(prize)}>
              Chọn giải
            </Button>
          </div>
        ))}
        <div className="copy-message mt-3">
          <b className="mb-1.5 block">Tin nhắn soạn sẵn</b>
          <textarea ref={message} aria-label="Tin nhắn soạn sẵn" rows={3} defaultValue={text} />
          <p role="status">{copied === false && 'Trình duyệt chưa cho tụi mình chép tự động. Tin đã được bôi đen sẵn, bạn chép tay giúp nhé.'}</p>
        </div>
        <p className="mt-2.5 text-[14.5px] text-muted">Nếu cần nhắn riêng cho thí sinh nào, bạn bấm Nhắn Zalo ở tab Thí sinh.</p>
      </div>
      <div className="admin-actions">
        <Button type="button" variant={published ? 'primary' : 'outline'} disabled={pending} onClick={() => void copy()}>
          <Icon name={copied ? 'check' : 'content_copy'} className="text-[20px]" />
          {copied ? 'Đã chép tin' : 'Chép tin cho nhóm'}
        </Button>
        {!published && (
          <Button type="button" disabled={pending} onClick={() => void publish()}>
            <Icon name="campaign" className="text-[20px]" />
            {pending ? 'Đang báo…' : reminders.length > 0 ? 'Vẫn thông báo' : 'Báo kết quả'}
          </Button>
        )}
      </div>
    </AdminModal>
  )
}
