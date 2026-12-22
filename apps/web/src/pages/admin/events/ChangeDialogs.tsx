import { type FormEvent, type InputHTMLAttributes, type ReactNode, useState } from 'react'

import { AdminModal, ModalCloseButton } from '../../../components/AdminModal'
import { Button } from '../../../components/Button'
import { CopyMessage } from '../../../components/CopyMessage'
import { FieldError } from '../../../components/FieldError'
import { inputClass, labelClass } from '../../../components/formClass'
import { Icon } from '../../../components/Icon'
import { PersonAvatar } from '../../../components/PersonAvatar'
import { AsyncState } from '../../../components/AsyncState'
import { ZaloButton } from '../../../components/ZaloButton'
import { useApi } from '../../../hooks/useApi'
import { useFormErrors } from '../../../hooks/useFormErrors'
import { useToast } from '../../../hooks/useToast'
import { api } from '../../../lib/api'
import { formatTime, formatWeekday, fromVnDatetimeInput, toVnDatetimeInput } from '../../../lib/format'
import { copyText } from '../../../lib/zalo'
import { cancelText, changeText, changeTitle, postponeText } from './eventText'
import { Optional } from './fields'
import type { AdminEvent } from './types'

// Các hộp làm thay đổi một buổi đã có người giữ chỗ: đổi giờ hoặc địa điểm, hoãn, hủy, rồi báo cho mọi người.

type DialogProps = { event: AdminEvent; onClose: () => void; onDone: (event: AdminEvent) => void }

const FormError = ({ message }: { message: string | undefined }) =>
  message ? (
    <p role="alert" className="admin-note admin-note-red mb-0">
      {message}
    </p>
  ) : null

/** Ô ngày, giờ để trống thì hiện chữ "Giữ như cũ" thay cho khuôn ngày tháng của trình duyệt. */
function KeepInput({ type, value, ...rest }: InputHTMLAttributes<HTMLInputElement> & { value: string }) {
  const [focused, setFocused] = useState(false)
  const blank = !value && !focused
  return (
    <span className="relative block">
      <input {...rest} type={type} value={value} className={`${inputClass} ${blank ? '!text-transparent' : ''}`} onFocus={() => setFocused(true)} onBlur={() => setFocused(false)} />
      {blank && (
        <span aria-hidden className="pointer-events-none absolute inset-y-0 left-3 grid place-items-center text-[16px] font-medium text-muted">
          Giữ như cũ
        </span>
      )}
    </span>
  )
}

export function RescheduleDialog({ event, onClose, onDone }: DialogProps) {
  const errors = useFormErrors()
  const [pending, setPending] = useState(false)
  const [next, setNext] = useState({ date: '', from: '', to: '', location: '', onlineUrl: '' })
  const [oldStart, oldEnd] = [toVnDatetimeInput(event.startAt), toVnDatetimeInput(event.endAt)]

  async function submit(submitted: FormEvent) {
    submitted.preventDefault()
    if (pending) return
    if (!Object.values(next).some((value) => value.trim())) return errors.reject({ startAt: ['Bạn điền ít nhất một ô muốn đổi nhé.'] })
    const startAt = fromVnDatetimeInput(`${next.date || oldStart.slice(0, 10)}T${next.from || oldStart.slice(11)}`)
    // Đổi ngày thì cả giờ kết thúc đi theo, buổi qua đêm vẫn qua đêm.
    const nights = Date.parse(oldEnd.slice(0, 10)) - Date.parse(oldStart.slice(0, 10))
    const endDay = new Date(Date.parse(next.date || oldStart.slice(0, 10)) + nights).toISOString().slice(0, 10)
    const endAt = fromVnDatetimeInput(`${endDay}T${next.to || oldEnd.slice(11)}`)
    if (endAt <= startAt) return errors.reject({ endAt: [`Giờ kết thúc cần sau giờ bắt đầu ${formatTime(startAt)}.`] })

    errors.reset()
    setPending(true)
    try {
      const changed = {
        ...(next.date || next.from || next.to ? { startAt, endAt } : {}),
        ...(next.location.trim() ? { location: next.location.trim() } : {}),
        ...(next.onlineUrl.trim() ? { onlineUrl: next.onlineUrl.trim() } : {}),
      }
      onDone(await api<AdminEvent>(`/admin/events/${event.id}`, { method: 'PATCH', body: changed }))
    } catch (caught) {
      errors.fail(caught)
      setPending(false)
    }
  }

  const row = (key: keyof typeof next, name: string, label: string, old: string, type: string) => {
    const messages = errors.fields[name]
    return (
      <div>
        <label className="grid grid-cols-[88px_minmax(0,1fr)] items-center gap-x-3 gap-y-1 sm:grid-cols-[88px_minmax(0,1fr)_24px_minmax(0,1.15fr)]">
          <b>{label}</b>
          <span className={`min-w-0 text-muted [overflow-wrap:anywhere] ${next[key] ? 'line-through' : ''}`}>{old}</span>
          <Icon name="arrow_forward" className={`text-[20px] text-apc-blue max-sm:hidden ${next[key] ? '' : 'invisible'}`} />
          <span className="max-sm:col-span-2">
            <KeepInput type={type} name={name} maxLength={type === 'url' ? 2000 : 200} aria-label={`${label} mới`} aria-invalid={!!messages} value={next[key]} onChange={(changed) => setNext({ ...next, [key]: changed.target.value })} />
          </span>
        </label>
        {/* Ngày và Từ cùng là giờ bắt đầu, báo một lần ở ô Ngày. */}
        {key !== 'from' && <FieldError messages={messages} />}
      </div>
    )
  }

  return (
    <AdminModal small title="Đổi giờ hoặc địa điểm" onClose={onClose}>
      <form {...errors.form} noValidate onSubmit={submit}>
        <div className="grid gap-2.5 px-1 pb-4 sm:px-2">
          <p className="mb-1 text-muted">{event.title}</p>
          <FormError message={errors.message} />
          {row('date', 'startAt', 'Ngày', formatWeekday(event.startAt), 'date')}
          {row('from', 'startAt', 'Từ', formatTime(event.startAt), 'time')}
          {row('to', 'endAt', 'Đến', formatTime(event.endAt), 'time')}
          {row('location', 'location', 'Địa điểm', event.location ?? 'Không có', 'text')}
          {row('onlineUrl', 'onlineUrl', 'Link họp', event.onlineUrl ?? 'Không có', 'url')}
          {event.status === 'PUBLISHED' && event.registeredCount > 0 && (
            <p className="mt-2 flex items-center gap-3 rounded-xl bg-apc-gold-pale px-3.5 py-3 font-bold">
              <Icon name="confirmation_number" className="text-[23px] text-[#8A5B00]" />
              {event.registeredCount} vé đã giữ sẽ tự cập nhật giờ mới. Sau khi lưu, tụi mình sẽ báo mọi người ở bước tiếp theo.
            </p>
          )}
        </div>
        <div className="admin-actions">
          <ModalCloseButton disabled={pending}>Quay lại</ModalCloseButton>
          <Button type="submit" disabled={pending}>
            <Icon name="check" className="text-[20px]" />
            {pending ? 'Đang lưu…' : 'Lưu giờ mới'}
          </Button>
        </div>
      </form>
    </AdminModal>
  )
}

const Prepared = ({ children }: { children: ReactNode }) => (
  <section className="rounded-xl bg-[#DCE9FA] px-3.5 py-3">
    <h2 className="mb-2 font-extrabold">Tin nhắn soạn sẵn</h2>
    <p className="rounded-[10px] bg-paper px-3 py-2.5 [overflow-wrap:anywhere]">{children}</p>
  </section>
)

export function PostponeDialog({ event, onClose, onDone }: DialogProps) {
  const errors = useFormErrors()
  const [reason, setReason] = useState('')
  const [pending, setPending] = useState(false)

  async function submit(submitted: FormEvent) {
    submitted.preventDefault()
    if (pending) return
    errors.reset()
    setPending(true)
    try {
      onDone(await api<AdminEvent>(`/admin/events/${event.id}/postpone`, { body: { reason } }))
    } catch (caught) {
      errors.fail(caught)
      setPending(false)
    }
  }

  return (
    <AdminModal small title={`Hoãn ${event.title}?`} onClose={onClose}>
      <form {...errors.form} noValidate onSubmit={submit}>
        <div className="grid gap-4 px-1 pb-4 sm:px-2">
          <FormError message={errors.message} />
          <div className="flex items-center gap-3">
            <img src="/assets/mascot/nang_gio.webp" alt="" width={108} height={118} className="h-[104px] w-auto shrink-0 sm:h-[118px]" />
            <div>
              <p className="font-display text-[22px] font-bold leading-tight text-apc-blue">{event.registeredCount > 0 ? `${event.registeredCount} chỗ vẫn được giữ` : 'Buổi vẫn nằm trong lịch'}</p>
              <p>Vé sẽ hiển thị “Đang hoãn”. Khi có ngày mới, bạn cập nhật ngay tại buổi này để mọi người không cần giữ chỗ lại.</p>
            </div>
          </div>
          <label className={labelClass}>
            <span>
              Vì sao hoãn <Optional />
            </span>
            <input type="text" name="reason" maxLength={500} className={inputClass} aria-invalid={!!errors.fields.reason} value={reason} onChange={(changed) => setReason(changed.target.value)} />
            <FieldError messages={errors.fields.reason} />
          </label>
          <Prepared>{postponeText(event.title, event.startAt)}</Prepared>
        </div>
        <div className="admin-actions">
          <ModalCloseButton disabled={pending}>Quay lại</ModalCloseButton>
          <Button type="submit" disabled={pending}>
            <Icon name="pause" className="text-[20px]" />
            {pending ? 'Đang hoãn…' : 'Hoãn buổi'}
          </Button>
        </div>
      </form>
    </AdminModal>
  )
}

export function CancelDialog({ event, onClose, onDone }: DialogProps) {
  const errors = useFormErrors()
  const [reason, setReason] = useState('')
  const [pending, setPending] = useState(false)

  async function submit(submitted: FormEvent) {
    submitted.preventDefault()
    if (pending) return
    if (!reason.trim()) return errors.reject({ reason: ['Bạn ghi lý do để mọi người hiểu nhé.'] })
    errors.reset()
    setPending(true)
    try {
      onDone(await api<AdminEvent>(`/admin/events/${event.id}/cancel`, { body: { reason } }))
    } catch (caught) {
      errors.fail(caught)
      setPending(false)
    }
  }

  return (
    <AdminModal small title={`Hủy ${event.title}?`} onClose={onClose}>
      <form {...errors.form} noValidate onSubmit={submit}>
        <div className="grid gap-4 px-1 pb-4 sm:px-2">
          <FormError message={errors.message} />
          <p>
            {event.registeredCount > 0 ? (
              <>
                <b>{event.registeredCount} người đã giữ chỗ</b> sẽ thấy buổi này đã hủy và nhận email báo hủy, kèm theo lý do bạn ghi.
              </>
            ) : (
              'Chưa có ai giữ chỗ. Trang sự kiện sẽ ghi buổi này đã hủy, kèm theo lý do bạn ghi.'
            )}
          </p>
          <label className={labelClass}>
            Vì sao hủy
            <input type="text" name="reason" required maxLength={500} className={inputClass} aria-invalid={!!errors.fields.reason} value={reason} onChange={(changed) => setReason(changed.target.value)} />
            <FieldError messages={errors.fields.reason} />
          </label>
          <Prepared>{cancelText(event.title, event.startAt, reason)}</Prepared>
          <p className="flex items-center gap-2.5 font-bold text-muted">
            <Icon name="restore" className="text-[22px] text-apc-blue" />
            Nếu lỡ tay hủy, bạn vẫn có thể bấm Khôi phục ở mục Đã hủy trong vòng 30 ngày.
          </p>
        </div>
        <div className="admin-actions">
          <ModalCloseButton disabled={pending}>Giữ lại buổi</ModalCloseButton>
          <Button type="submit" variant="danger" disabled={pending}>
            <Icon name="event_busy" className="text-[20px]" />
            {pending ? 'Đang hủy…' : 'Hủy buổi'}
          </Button>
        </div>
      </form>
    </AdminModal>
  )
}

type Notices = {
  memberCount: number
  guests: { id: string; fullName: string; affiliation: string; phone: string | null; email: string | null; notified: boolean }[]
}

/** Báo cho người đã giữ chỗ: thành viên một tin chung ở nhóm, khách thì nhắn từng bạn. Đóng lại lúc nào cũng được, "Báo tiếp" mở lại đúng chỗ. */
export function NoticeDialog({ event, onClose }: { event: AdminEvent; onClose: () => void }) {
  const notices = useApi<Notices>(`/admin/events/${event.id}/notices`)
  const toast = useToast()
  const [told, setTold] = useState<readonly string[]>([])
  const [showTold, setShowTold] = useState(false)
  const message = changeText(event)

  const guests = (notices.data?.guests ?? []).map((guest) => ({ ...guest, notified: guest.notified || told.includes(guest.id) }))
  const waiting = guests.filter((guest) => !guest.notified)
  const done = guests.length - waiting.length

  async function mark(id: string) {
    setTold((current) => [...current, id])
    try {
      await api(`/admin/events/${event.id}/notices/${id}`, { method: 'POST' })
    } catch {
      setTold((current) => current.filter((item) => item !== id))
      toast('Tụi mình chưa đánh dấu được bạn này là đã báo. Bạn bấm lại giúp nhé.')
    }
  }

  async function copyEmail(guest: (typeof guests)[number]) {
    if (!(await copyText(guest.email!))) return toast(`Trình duyệt chưa cho chép tự động. Email của bạn ấy là ${guest.email}`)
    toast(`Đã chép email của ${guest.fullName}`)
    if (!guest.notified) await mark(guest.id)
  }

  const row = (guest: (typeof guests)[number]) => (
    <li key={guest.id} className="flex flex-wrap items-center gap-x-2.5 gap-y-1.5 border-b border-[#D5DDE8] py-2">
      <PersonAvatar name={guest.fullName} size={36} />
      <p className="min-w-0 flex-1 basis-[130px] leading-snug">
        <b className="block [overflow-wrap:anywhere]">{guest.fullName}</b>
        <span className="text-[14px] text-muted">{guest.affiliation}</span>
      </p>
      <div className="flex gap-2 max-sm:basis-full max-sm:[&>*]:flex-1">
        <ZaloButton phone={guest.phone} text={message} onSent={() => !guest.notified && void mark(guest.id)} />
        {guest.email && (
          <Button type="button" variant="outline" onClick={() => void copyEmail(guest)}>
            <Icon name="mail" className="text-[20px]" />
            Chép email
            <span className="sr-only"> của {guest.fullName}</span>
          </Button>
        )}
      </div>
    </li>
  )

  return (
    <AdminModal small title={changeTitle(event)} onClose={onClose}>
      <div className="grid gap-4 px-1 pb-4 sm:px-2">
        <AsyncState loading={notices.loading} error={notices.error} empty={false} onRetry={notices.reload}>
          <CopyMessage text={message} label={`${notices.data?.memberCount ?? 0} thành viên`} />
          {guests.length > 0 && (
            <section>
              <div className="flex items-center gap-3">
                <h2 className="font-extrabold">{guests.length} khách</h2>
                <progress aria-label="Số khách đã báo" max={guests.length} value={done} className="seat-bar flex-1" />
                <b className="text-apc-blue">
                  Đã báo {done} trên {guests.length}
                </b>
              </div>
              <ul>{waiting.map(row)}</ul>
              {done > 0 && (
                <>
                  <p className="flex items-center gap-2.5 py-2.5 text-muted">
                    <Icon name="check_circle" className="text-[20px] text-apc-blue" />
                    <span className="flex-1">{done} bạn đã được báo</span>
                    <button type="button" aria-expanded={showTold} className="min-h-11 font-extrabold text-apc-blue underline" onClick={() => setShowTold(!showTold)}>
                      {showTold ? 'Ẩn bớt' : 'Xem lại'}
                    </button>
                  </p>
                  {showTold && <ul className="border-t border-[#D5DDE8]">{guests.filter((guest) => guest.notified).map(row)}</ul>}
                </>
              )}
            </section>
          )}
        </AsyncState>
      </div>
      <div className="admin-actions">
        <Button type="button" variant="outline" onClick={onClose}>
          {waiting.length > 0 ? 'Để sau báo tiếp' : 'Đã xong'}
        </Button>
      </div>
    </AdminModal>
  )
}
