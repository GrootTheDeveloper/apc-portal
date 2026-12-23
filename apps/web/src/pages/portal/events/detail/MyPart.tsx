import { type FormEvent, type ReactNode, useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'

import { AdminModal } from '../../../../components/AdminModal'
import { Button } from '../../../../components/Button'
import { buttonClass } from '../../../../components/buttonClass'
import { inputClass } from '../../../../components/formClass'
import { Icon } from '../../../../components/Icon'
import { PersonAvatar } from '../../../../components/PersonAvatar'
import { useApi } from '../../../../hooks/useApi'
import { useToast } from '../../../../hooks/useToast'
import { api, ApiError } from '../../../../lib/api'
import { dayMonth } from '../../../../lib/when'
import { shortName } from '../../feed/text'
import { BUSY_REASONS, busyPhrase, type BusyReason, type MyAttendance } from '../myAttendance'

const errorText = (caught: unknown) => (caught instanceof ApiError ? caught.message : 'Tụi mình chưa làm được việc này. Bạn thử lại giúp nhé.')

/** Ai thấy lời báo bận: trưởng ban của buổi, không có thì Ban Chủ nhiệm. */
function HostLine({ host, children }: { host: MyAttendance['host']; children: string }) {
  return (
    <p className="flex items-center gap-2 font-bold">
      {host && <PersonAvatar name={host.fullName} src={host.avatarUrl} size={36} />}
      <span>
        {host ? shortName(host.fullName) : 'Ban Chủ nhiệm'} {children}
      </span>
    </p>
  )
}

/** Phần của mình ở một buổi: báo bận trước giờ, báo lại khi bị ghi vắng. Không có gì để làm thì không hiện. */
export function MyPart({ eventId, canCancel, calendar }: { eventId: string; /** còn hủy chỗ được thì mời hủy để nhường chỗ, không mời báo bận */ canCancel: boolean; /** nút lịch đứng cùng hàng với nút báo bận */ calendar: ReactNode }) {
  const { data, reload } = useApi<MyAttendance>(`/portal/events/${eventId}/my-attendance`)
  const toast = useToast()
  const [asking, setAsking] = useState(false)
  const [pending, setPending] = useState(false)
  if (!data) return calendar

  async function withdraw() {
    if (pending) return
    setPending(true)
    try {
      await api(`/portal/events/${eventId}/busy/cancel`, { method: 'POST' })
      toast('Đã rút lại lời báo bận. Hẹn gặp bạn ở buổi nhé!')
    } catch (caught) {
      toast(errorText(caught))
    } finally {
      setPending(false)
      reload()
    }
  }

  const { host, appeal } = data
  // Đã điểm danh hay đã chốt rồi thì lời báo bận không còn ai xem nữa.
  const busy = data.attendanceStatus === 'NOT_MARKED' && !data.canAppeal && !appeal ? data.busy : null
  const canAsk = data.canChangeBusy && (busy !== null || !canCancel)
  if (!canAsk && !busy && !data.canAppeal && !appeal) return calendar
  return (
    <section aria-label="Phần của bạn" className="grid gap-2.5">
      {busy && <HostLine host={host}>{`sẽ thấy bạn ${busyPhrase(busy.reason)} khi điểm danh.`}</HostLine>}
      <div className={calendar ? 'flex flex-wrap gap-2 [&>button]:flex-1' : 'contents'}>
        {calendar}
        {canAsk && (
          <Button type="button" variant="outline" className={calendar ? '!px-3' : ''} disabled={pending} onClick={() => (busy ? void withdraw() : setAsking(true))}>
            <Icon name={busy ? 'undo' : 'event_busy'} className="text-[20px]" />
            {busy ? 'Đã báo bận. Rút lại' : <span>Mình bận{calendar ? <span className="max-lg:hidden"> buổi này</span> : ' buổi này'}</span>}
          </Button>
        )}
      </div>
      {(data.canAppeal || appeal) && (
        <Link to={`/portal/events/${eventId}/appeal`} className={buttonClass('outline')}>
          {appeal ? 'Xem lời báo bị ghi vắng' : data.attendanceStatus === 'ABSENT' ? 'Bạn có đến nhưng bị ghi vắng?' : 'Bạn có đến mà chưa được ghi tên?'}
        </Link>
      )}
      {asking && (
        <BusyDialog
          mine={data}
          onClose={() => setAsking(false)}
          onSent={() => {
            setAsking(false)
            toast('Đã gửi lời báo bận')
            reload()
          }}
        />
      )}
    </section>
  )
}

function BusyDialog({ mine: { event, host }, onClose, onSent }: { mine: MyAttendance; onClose: () => void; onSent: () => void }) {
  const [reason, setReason] = useState<BusyReason | null>(null)
  const [note, setNote] = useState('')
  const [error, setError] = useState('')
  const [pending, setPending] = useState(false)
  // Con trỏ vào hàng lý do trước, để bàn phím điện thoại không bật lên che tấm trượt.
  const reasons = useRef<HTMLDivElement>(null)
  useEffect(() => reasons.current?.querySelector('button')?.focus(), [])

  async function handleSubmit(submit: FormEvent) {
    submit.preventDefault()
    if (pending || !reason) return
    setPending(true)
    setError('')
    try {
      await api(`/portal/events/${event.id}/busy`, { body: { reason, note } })
      onSent()
    } catch (caught) {
      setError(errorText(caught))
      setPending(false)
    }
  }

  return (
    <AdminModal title="Bạn có việc bận hôm đó?" sheet onClose={onClose}>
      <form onSubmit={handleSubmit} aria-busy={pending} className="grid gap-4 p-1.5">
        <p className="-mt-1 text-muted">
          {event.title}, {dayMonth(event.startAt)}
        </p>
        <div ref={reasons} role="group" aria-label="Lý do" className="grid grid-cols-2 gap-2">
          {BUSY_REASONS.map(({ value, label }) => (
            <button
              key={value}
              type="button"
              aria-pressed={reason === value}
              onClick={() => setReason(value)}
              className={`min-h-[52px] rounded-xl font-extrabold last:odd:col-span-2 ${reason === value ? 'bg-apc-blue text-paper' : 'bg-soft hover:bg-apc-blue-pale'}`}
            >
              {label}
            </button>
          ))}
        </div>
        <label className="grid gap-1.5 font-extrabold">
          <span>
            Nhắn thêm <span className="text-[14.5px] font-semibold text-muted">(nếu có)</span>
          </span>
          <textarea name="note" rows={3} maxLength={300} value={note} onChange={(change) => setNote(change.target.value)} className={`${inputClass} resize-y font-semibold`} />
        </label>
        <HostLine host={host}>sẽ thấy lời báo bận này khi điểm danh.</HostLine>
        {error && (
          <p role="alert" className="font-bold text-apc-red">
            {error}
          </p>
        )}
        <div className="grid gap-2">
          <Button type="submit" className="!min-h-[50px] w-full" disabled={pending || !reason}>
            <Icon name="send" className="text-[20px]" />
            {pending ? 'Đang gửi…' : 'Gửi'}
          </Button>
          {!reason && <p className="text-center text-[14.5px] text-muted">Bạn chọn một lý do để gửi nhé.</p>}
        </div>
      </form>
    </AdminModal>
  )
}
