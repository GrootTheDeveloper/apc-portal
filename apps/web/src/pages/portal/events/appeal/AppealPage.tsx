import { type FormEvent, type ReactNode, useState } from 'react'
import { Link, useParams } from 'react-router-dom'

import { AsyncState } from '../../../../components/AsyncState'
import { Button } from '../../../../components/Button'
import { buttonClass, pillClass } from '../../../../components/buttonClass'
import { FieldError } from '../../../../components/FieldError'
import { inputClass } from '../../../../components/formClass'
import { Icon } from '../../../../components/Icon'
import { useApi } from '../../../../hooks/useApi'
import { useFormErrors } from '../../../../hooks/useFormErrors'
import { useToast } from '../../../../hooks/useToast'
import { useUnsaved } from '../../../../hooks/useUnsaved'
import { api, ApiError } from '../../../../lib/api'
import { vnParts } from '../../../../lib/format'
import { dayMonth } from '../../../../lib/when'
import { shortName } from '../../feed/text'
import { type MyAttendance, sentTime } from '../myAttendance'

const toFeed = (
  <Link to="/portal/feed" className={buttonClass('primary', '!min-h-[50px] w-full')}>
    Về Bảng tin
  </Link>
)

/** PAGE-MEM-29: báo là có đến mà bị ghi vắng, sau khi buổi đã chốt (EVT-17). Ban Chủ nhiệm quyết định. */
export function AppealPage() {
  const { id = '' } = useParams()
  const { data, error, loading, reload } = useApi<MyAttendance>(`/portal/events/${id}/my-attendance`)
  return (
    <main className="mx-auto max-w-[520px]">
      <Link data-back to="/portal/journey" className="mb-1 inline-flex min-h-11 items-center gap-1.5 font-extrabold text-apc-blue">
        <Icon name="arrow_back" className="text-[20px]" />
        Buổi đã tham gia
      </Link>
      <AsyncState loading={loading} error={error} empty={false} onRetry={reload}>
        {data && <Content key={data.appeal?.state ?? 'none'} mine={data} onChanged={reload} />}
      </AsyncState>
    </main>
  )
}

function Content({ mine, onChanged }: { mine: MyAttendance; onChanged: () => void }) {
  if (mine.appeal?.state === 'pending') return <Sent mine={mine} onChanged={onChanged} />
  if (mine.canAppeal) return <AppealForm mine={mine} onSent={onChanged} />
  if (mine.appeal?.state === 'declined')
    return (
      <Result mascot="nang_ngu" title="Lần này tụi mình chưa ghi lại được" text={`Ban Chủ nhiệm đã xem lời báo của bạn ở buổi ${mine.event.title} và giữ kết quả cũ. Bạn cần hỏi thêm thì nhắn Ban Chủ nhiệm nhé.`} />
    )
  if (mine.attendanceStatus === 'PRESENT') return <Result mascot="nhom_chung" title="Bạn đã được ghi có mặt!" text={`Buổi ${mine.event.title} đã có tên bạn rồi nhé.`} />
  return <Result mascot="nang_gio" title="Buổi này chưa chốt điểm danh" text="Bạn nhờ ban tổ chức ghi tên ngay tại buổi giúp tụi mình nhé." />
}

function Result({ mascot, title, text, children }: { mascot: string; title: string; text: string; children?: ReactNode }) {
  return (
    <div className="text-center">
      <img src={`/assets/mascot/${mascot}.webp`} alt="" className="mx-auto mb-3 h-[230px] w-auto" />
      <h1 className="text-balance font-display text-[36px] font-extrabold leading-[1.05]">{title}</h1>
      <p className="mb-5 mt-1.5">{text}</p>
      <div className="grid gap-2.5">{children ?? toFeed}</div>
    </div>
  )
}

function AppealForm({ mine: { event, witnesses, attendanceStatus }, onSent }: { mine: MyAttendance; onSent: () => void }) {
  const errors = useFormErrors()
  const [note, setNote] = useState('')
  const [witnessId, setWitnessId] = useState<string | null>(null)
  const [pending, setPending] = useState(false)
  useUnsaved(note.trim() !== '' && !pending)
  const { day, month } = vnParts(event.startAt)

  async function handleSubmit(submit: FormEvent) {
    submit.preventDefault()
    if (pending) return
    if (!note.trim()) return errors.reject({ note: ['Bạn viết vài chữ để tụi mình dễ nhớ ra nhé.'] })
    setPending(true)
    errors.reset()
    try {
      await api(`/portal/events/${event.id}/appeal`, { body: { note, ...(witnessId ? { witnessId } : {}) } })
      onSent()
    } catch (caught) {
      errors.fail(caught)
      setPending(false)
      // Người khác vừa sửa kết quả hoặc mình đã gửi ở máy khác: lấy trạng thái mới.
      if (caught instanceof ApiError && caught.status === 409) onSent()
    }
  }

  return (
    <form {...errors.form} onSubmit={handleSubmit} noValidate aria-busy={pending} className="grid gap-4">
      <h1 className="text-balance font-display text-[33px] font-extrabold leading-[1.05]">{attendanceStatus === 'ABSENT' ? 'Bạn có đến nhưng bị ghi vắng?' : 'Bạn có đến mà chưa được ghi tên?'}</h1>
      <div>
        <p className="mb-2 font-extrabold">{attendanceStatus === 'ABSENT' ? 'Buổi bị ghi vắng' : 'Buổi bạn đã đến'}</p>
        <div className="flex items-center gap-3 rounded-2xl bg-[#EAF2FD] p-3 shadow-[inset_0_0_0_2px_#1568C9]">
          <p className="grid h-[61px] w-[54px] shrink-0 place-content-center rounded-xl bg-paper text-center">
            <b className="font-display text-[23px] font-extrabold leading-none">{String(day).padStart(2, '0')}</b>
            <span className="text-[14px] font-extrabold">Th{month}</span>
          </p>
          <p className="min-w-0 flex-1">
            <b className="block [overflow-wrap:anywhere]">{event.title}</b>
            <span className="text-[14.5px] text-muted">{event.location ?? (event.isOnline ? 'Online' : '')}</span>
          </p>
          <span className="grid size-6 shrink-0 place-items-center rounded-full bg-apc-blue text-paper">
            <Icon name="check" className="text-[18px]" />
          </span>
        </div>
      </div>
      <label className="grid gap-1.5 font-extrabold">
        Ghi chú ngắn gọn
        <textarea
          name="note"
          rows={3}
          maxLength={500}
          value={note}
          placeholder="Ví dụ: Mình ngồi bàn cuối, quên quét mã."
          onChange={(change) => setNote(change.target.value)}
          aria-invalid={!!errors.fields.note}
          className={`${inputClass} resize-y font-semibold`}
        />
        <FieldError messages={errors.fields.note} />
      </label>
      {witnesses.length > 0 && (
        <div role="group" aria-labelledby="witness-label">
          <p id="witness-label" className="mb-2 text-muted">
            Ai nhớ bạn có mặt? <span className="text-[14.5px]">(nếu có)</span>
          </p>
          <div className="flex flex-wrap gap-2">
            {witnesses.map(({ id, fullName }) => (
              <button key={id} type="button" aria-pressed={witnessId === id} onClick={() => setWitnessId(witnessId === id ? null : id)} className={pillClass(witnessId === id)}>
                {witnessId === id && <Icon name="check" className="text-[18px]" />}
                {shortName(fullName)}
              </button>
            ))}
          </div>
        </div>
      )}
      {errors.message && !errors.fields.note && (
        <p role="alert" className="font-bold text-apc-red">
          {errors.message}
        </p>
      )}
      <Button type="submit" className="!min-h-[50px] w-full" disabled={pending}>
        <Icon name="send" className="text-[20px]" />
        {pending ? 'Đang gửi…' : 'Gửi cho Ban Chủ nhiệm'}
      </Button>
      <img src="/assets/mascot/nang_comat.webp" alt="" className="mx-auto h-[165px] w-auto" />
    </form>
  )
}

function Sent({ mine: { event, appeal }, onChanged }: { mine: MyAttendance; onChanged: () => void }) {
  const toast = useToast()
  const [pending, setPending] = useState(false)

  async function withdraw() {
    if (pending) return
    setPending(true)
    try {
      await api(`/portal/events/${event.id}/appeal/cancel`, { method: 'POST' })
      toast('Đã rút lại lời báo')
    } catch (caught) {
      toast(caught instanceof ApiError ? caught.message : 'Tụi mình chưa rút lại được lời báo. Bạn thử lại giúp nhé.')
    } finally {
      setPending(false)
      onChanged()
    }
  }

  const steps = [
    { icon: 'check', tone: 'bg-apc-blue text-paper', title: 'Bạn đã gửi', text: sentTime(appeal!.sentAt) },
    { icon: 'hourglass_top', tone: 'bg-apc-gold text-ink', title: 'Chờ Ban Chủ nhiệm xem', text: `${event.title} ${dayMonth(event.startAt)}` },
    { icon: 'notifications', tone: 'bg-soft text-muted', title: 'Có kết quả', text: 'Bạn sẽ nhận thông báo' },
  ]
  return (
    <Result mascot="song_dongho" title="Đã gửi rồi nhé!" text="Đang chờ Ban Chủ nhiệm xem.">
      <ol className="mb-2 grid gap-4 rounded-[18px] p-[18px] text-left shadow-[inset_0_0_0_1px_#D5DDE8]">
        {steps.map(({ icon, tone, title, text }) => (
          <li key={icon} className="flex items-center gap-3">
            <span aria-hidden className={`grid size-[46px] shrink-0 place-items-center rounded-full ${tone}`}>
              <Icon name={icon} className="text-[24px]" />
            </span>
            <span className="min-w-0">
              <b className={`block ${icon === 'notifications' ? 'text-muted' : ''}`}>{title}</b>
              <span className="text-[14.5px] text-muted">{text}</span>
            </span>
          </li>
        ))}
      </ol>
      {toFeed}
      <Button type="button" variant="danger" className="!min-h-[50px] w-full" disabled={pending} onClick={() => void withdraw()}>
        Rút lại lời báo
      </Button>
    </Result>
  )
}
