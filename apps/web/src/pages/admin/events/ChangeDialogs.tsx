import { type FormEvent, type InputHTMLAttributes, type ReactNode, useEffect, useState } from 'react'

import { AdminModal, ModalCloseButton, ModalTitle } from '../../../components/AdminModal'
import { Button } from '../../../components/Button'
import { CopyMessage } from '../../../components/CopyMessage'
import { FieldError } from '../../../components/FieldError'
import { inputClass, labelClass } from '../../../components/formClass'
import { Icon } from '../../../components/Icon'
import { PersonAvatar } from '../../../components/PersonAvatar'
import { AsyncState } from '../../../components/AsyncState'
import { ZaloButton } from '../../../components/ZaloButton'
import { useApi } from '../../../hooks/useApi'
import { useAuth } from '../../../hooks/useAuth'
import { useFormErrors } from '../../../hooks/useFormErrors'
import { useToast } from '../../../hooks/useToast'
import { api, ApiError } from '../../../lib/api'
import { formatTime, formatWeekday, toVnDatetimeInput } from '../../../lib/format'
import { copyText } from '../../../lib/zalo'
import { needsNoSeat } from './eventForm'
import { cancelText, canDecide, changeText, changeTitle, lowerFirst, postponeText, restoreDaysLeft } from './eventText'
import { FormAlert, Optional } from './fields'
import { EMPTY_RESCHEDULE, readReschedule, type RescheduleForm } from './reschedule'
import { type AdminEvent, CONTEST_TYPE } from './types'

// Các hộp làm thay đổi một buổi đã có người giữ chỗ: đổi giờ hoặc địa điểm, hoãn, hủy, rồi báo cho mọi người.

type DialogProps = { event: AdminEvent; onClose: () => void; onDone: (event: AdminEvent) => void; /** 409: người khác vừa đổi buổi này */ onReload: () => void }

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

type Row = { key: keyof RescheduleForm; /** tên trường của API, để lỗi rơi đúng ô */ name: string; label: string; aria?: string; old: string; type: string }

export function RescheduleDialog({ event, onClose, onDone, onReload }: DialogProps) {
  const [form, setForm] = useState(EMPTY_RESCHEDULE)
  const [pending, setPending] = useState(false)
  const { problems, body, follow } = readReschedule(event, form)
  const errors = useFormErrors(problems)
  const contest = event.eventType === CONTEST_TYPE
  const filled = Object.values(form).some((value) => value.trim())
  const over = new Date(event.endAt) < new Date()

  async function send(changed: Record<string, string | boolean>) {
    errors.reset()
    setPending(true)
    try {
      onDone(await api<AdminEvent>(`/admin/events/${event.id}`, { method: 'PATCH', body: { ...changed, updatedAt: event.updatedAt } }))
    } catch (caught) {
      errors.fail(caught)
      setPending(false)
    }
  }

  function submit(submitted: FormEvent) {
    submitted.preventDefault()
    if (pending) return
    if (!body) return errors.showAll()
    if (Object.keys(body).length === 0) return errors.reject({ startAt: ['Bạn điền ít nhất một ô muốn đổi nhé.'] })
    void send(body)
  }

  const row = ({ key, name, label, aria = `${label} mới`, old, type }: Row) => {
    const messages = errors.fields[name]
    return (
      <div key={key}>
        <label className="grid grid-cols-[88px_minmax(0,1fr)] items-center gap-x-3 gap-y-1 sm:grid-cols-[88px_minmax(0,1fr)_24px_minmax(0,1.15fr)]">
          <b className="leading-tight">{label}</b>
          <span className={`min-w-0 text-muted [overflow-wrap:anywhere] ${form[key] ? 'line-through' : ''}`}>{old}</span>
          <Icon name="arrow_forward" className={`text-[20px] text-apc-blue max-sm:hidden ${form[key] ? '' : 'invisible'}`} />
          <span className="max-sm:col-span-2">
            <KeepInput
              type={type}
              name={name}
              {...(type === 'date' ? { min: toVnDatetimeInput(new Date()).slice(0, 10), max: '9999-12-31' } : type === 'time' ? {} : { maxLength: type === 'url' ? 2000 : 200 })}
              aria-label={aria}
              aria-invalid={!!messages}
              value={form[key]}
              onChange={(changed) => {
                setForm({ ...form, [key]: changed.target.value })
                // Lời nhắc "điền ít nhất một ô" hết đúng ngay khi có một ô được điền.
                errors.edited('startAt')
              }}
            />
          </span>
        </label>
        {/* Ngày và Từ cùng là giờ bắt đầu, báo một lần ở ô Ngày. */}
        {key !== 'from' && key !== 'qualifierFrom' && <FieldError messages={messages} />}
      </div>
    )
  }
  const ownDeadline = follow?.registrationClosesAt && !form.closesOn && follow.registrationClosesAt !== event.registrationClosesAt && ![event.startAt, event.qualifierStartAt].includes(event.registrationClosesAt)

  return (
    <AdminModal small title="Đổi giờ hoặc địa điểm" onClose={onClose}>
      <ModalTitle note={event.title}>Đổi giờ hoặc địa điểm</ModalTitle>
      <form {...errors.form} noValidate onSubmit={submit}>
        <div className="grid gap-2.5 px-1 pb-4 sm:px-2">
          <FormAlert
            errors={errors}
            onReload={() => {
              errors.reset()
              onReload()
            }}
          />
          {event.postponedAt && (
            <div className="mb-1 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl bg-soft px-3.5 py-3">
              <p className="min-w-0 flex-1 basis-[220px]">
                Buổi này đang hoãn. {over ? 'Lịch cũ đã qua, bạn chọn ngày mới để mọi người giữ chỗ tiếp nhé.' : 'Bạn đặt lịch mới bên dưới, lưu xong là buổi hết hoãn.'}
              </p>
              {!over && !filled && (
                <Button type="button" variant="outline" disabled={pending} onClick={() => void send({ reopen: true })}>
                  <Icon name="event_available" className="text-[20px]" />
                  Giữ lịch cũ, mở lại
                </Button>
              )}
            </div>
          )}
          {contest && (
            <>
              <h2 className="font-extrabold text-apc-blue-deep">Sơ loại</h2>
              {row({ key: 'qualifierDate', name: 'qualifierStartAt', label: 'Ngày', aria: 'Ngày sơ loại mới', old: event.qualifierStartAt ? formatWeekday(event.qualifierStartAt) : 'Chưa có', type: 'date' })}
              {row({ key: 'qualifierFrom', name: 'qualifierStartAt', label: 'Từ', aria: 'Giờ bắt đầu sơ loại mới', old: event.qualifierStartAt ? formatTime(event.qualifierStartAt) : 'Chưa có', type: 'time' })}
              {row({ key: 'qualifierTo', name: 'qualifierEndAt', label: 'Đến', aria: 'Giờ kết thúc sơ loại mới', old: event.qualifierEndAt ? formatTime(event.qualifierEndAt) : 'Chưa có', type: 'time' })}
              <h2 className="mt-1.5 font-extrabold text-apc-blue-deep">Chung kết</h2>
            </>
          )}
          {row({ key: 'date', name: 'startAt', label: 'Ngày', old: formatWeekday(event.startAt), type: 'date' })}
          {row({ key: 'from', name: 'startAt', label: 'Từ', old: formatTime(event.startAt), type: 'time' })}
          {row({ key: 'to', name: 'endAt', label: 'Đến', old: formatTime(event.endAt), type: 'time' })}
          {row({ key: 'location', name: 'location', label: 'Địa điểm', old: event.location ?? 'Không có', type: 'text' })}
          {row({ key: 'onlineUrl', name: 'onlineUrl', label: 'Link họp', old: event.onlineUrl ?? 'Không có', type: 'url' })}
          {contest && row({ key: 'closesOn', name: 'registrationClosesAt', label: 'Nhận đăng ký tới', old: event.registrationClosesAt ? formatWeekday(event.registrationClosesAt) : 'Không có', type: 'date' })}
          {contest && follow?.qualifierStartAt && follow.qualifierStartAt !== event.qualifierStartAt && !body?.qualifierStartAt && (
            <Follow>Vòng sơ loại cũng dời tới {momentText(follow.qualifierStartAt)}.</Follow>
          )}
          {ownDeadline && (
            <Follow>
              Hạn {contest ? 'nhận đăng ký' : 'giữ chỗ'} cũng dời tới {momentText(follow.registrationClosesAt!)}.
            </Follow>
          )}
          {event.status === 'PUBLISHED' && event.registeredCount > 0 && (
            <p className="mt-2 flex items-center gap-3 rounded-xl bg-apc-gold-pale px-3.5 py-3 font-bold">
              <Icon name="confirmation_number" className="text-[23px] text-[#8A5B00]" />
              <span>
                {event.registeredCount} vé đã giữ sẽ tự cập nhật giờ mới. Sau khi lưu, tụi mình gửi email báo mọi người, rồi bạn nhắn thêm qua Zalo ở bước tiếp theo nhé.
                {contest && ' Nếu chỉ đổi hạn đăng ký thì bạn tự nhắn các thí sinh giúp nhé.'}
              </span>
            </p>
          )}
        </div>
        <div className="admin-actions">
          <ModalCloseButton disabled={pending}>Quay lại</ModalCloseButton>
          <Button type="submit" disabled={pending || errors.stale}>
            <Icon name="check" className="text-[20px]" />
            {pending ? 'Đang lưu…' : 'Lưu giờ mới'}
          </Button>
        </div>
      </form>
    </AdminModal>
  )
}

const momentText = (value: string) => `${formatTime(value)} ${lowerFirst(formatWeekday(value))}`

/** Mốc tự dời theo giờ mới, nói trước để người sửa khỏi bất ngờ. */
const Follow = ({ children }: { children: ReactNode }) => (
  <p className="flex items-center gap-2.5 text-[15px] text-muted">
    <Icon name="event_repeat" className="text-[21px] text-apc-blue" />
    <span>{children}</span>
  </p>
)

const Prepared = ({ children }: { children: ReactNode }) => (
  <section className="rounded-xl bg-[#DCE9FA] px-3.5 py-3">
    <h2 className="mb-2 font-extrabold">Tin nhắn soạn sẵn</h2>
    <p className="rounded-[10px] bg-paper px-3 py-2.5 [overflow-wrap:anywhere]">{children}</p>
  </section>
)

export function PostponeDialog({ event, onClose, onDone, onReload }: DialogProps) {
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
          <FormAlert errors={errors} onReload={onReload} />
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
          <Button type="submit" disabled={pending || errors.stale}>
            <Icon name="pause" className="text-[20px]" />
            {pending ? 'Đang hoãn…' : 'Hoãn buổi'}
          </Button>
        </div>
      </form>
    </AdminModal>
  )
}

export function CancelDialog({ event, onClose, onDone, onReload }: DialogProps) {
  const { user } = useAuth()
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
          <FormAlert errors={errors} onReload={onReload} />
          <p>
            {event.registeredCount > 0 ? (
              <>
                <b>{event.registeredCount} người đã giữ chỗ</b> sẽ thấy buổi này đã hủy, kèm theo lý do bạn ghi. Nếu đã kết nối hộp thư, mọi người cũng nhận email báo hủy.
              </>
            ) : needsNoSeat(event) ? (
              'Các bạn được mời sẽ thấy ở chuông là buổi này đã hủy, kèm theo lý do bạn ghi.'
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
            {canDecide(user, event) ? 'Nếu lỡ tay hủy, bạn vẫn có thể bấm Khôi phục ở mục Đã hủy trong vòng 30 ngày.' : 'Nếu lỡ tay hủy, bạn nhờ Ban Chủ nhiệm khôi phục giúp trong vòng 30 ngày nhé.'}
          </p>
        </div>
        <div className="admin-actions">
          <ModalCloseButton disabled={pending}>Giữ lại buổi</ModalCloseButton>
          <Button type="submit" variant="danger" disabled={pending || errors.stale}>
            <Icon name="event_busy" className="text-[20px]" />
            {pending ? 'Đang hủy…' : 'Hủy buổi'}
          </Button>
        </div>
      </form>
    </AdminModal>
  )
}

/** Lưu trữ là bước cuối, nên hộp hỏi lại nói rõ mất gì. */
export function ArchiveNote({ event }: { event: AdminEvent }) {
  return (
    <p>
      Buổi này sẽ rời khỏi trang sự kiện của CLB{restoreDaysLeft(event) !== null && ' và không khôi phục được nữa'}. Danh sách giữ chỗ và điểm danh vẫn được giữ nguyên.
    </p>
  )
}

type Notices = {
  /** lần đổi mà danh sách này nói tới */
  noticeAt: string | null
  memberCount: number
  guests: { id: string; fullName: string; affiliation: string; phone: string | null; email: string | null; notified: boolean }[]
}

/** Báo cho người đã giữ chỗ: thành viên một tin chung ở nhóm, khách thì nhắn từng bạn. Đóng lại lúc nào cũng được, "Báo tiếp" mở lại đúng chỗ. */
export function NoticeDialog({ event, onClose, onReload }: { event: AdminEvent; onClose: () => void; onReload: () => void }) {
  const notices = useApi<Notices>(`/admin/events/${event.id}/notices`)
  const toast = useToast()
  const [told, setTold] = useState<readonly string[]>([])
  const [showTold, setShowTold] = useState(false)
  const message = changeText(event)
  const noticeAt = notices.data?.noticeAt

  // Vừa nhắn xong thì dòng đứng yên tại chỗ, để bấm nhanh hai lần không trúng bạn kế tiếp.
  const guests = notices.data?.guests ?? []
  const waiting = guests.filter((guest) => !guest.notified)
  const earlier = guests.filter((guest) => guest.notified)
  const left = waiting.filter((guest) => !told.includes(guest.id)).length
  const done = guests.length - left

  function refresh() {
    setTold([])
    notices.reload()
    onReload()
  }
  // Tin soạn từ buổi trên trang; danh sách mới hơn nghĩa là người khác vừa đổi tiếp, phải lấy lại cả hai.
  const outdated = !!noticeAt && noticeAt !== event.noticeAt
  useEffect(() => {
    if (outdated) refresh()
    // oxlint-disable-next-line react/exhaustive-deps -- chỉ lấy lại một lần cho mỗi lần lệch
  }, [outdated, noticeAt])

  async function mark(id: string) {
    setTold((current) => [...current, id])
    try {
      await api(`/admin/events/${event.id}/notices/${id}`, { method: 'POST', body: { noticeAt } })
    } catch (caught) {
      setTold((current) => current.filter((item) => item !== id))
      if (!(caught instanceof ApiError && (caught.status === 409 || caught.status === 404))) return toast('Tụi mình chưa đánh dấu được bạn này là đã báo. Bạn bấm lại giúp nhé.')
      refresh()
      toast(caught.status === 409 ? 'Buổi này vừa đổi thêm lần nữa nên tụi mình đã lấy tin mới, bạn nhắn lại giúp nhé.' : 'Bạn này vừa hủy chỗ nên không cần báo nữa.')
    }
  }

  async function copyEmail(guest: (typeof guests)[number]) {
    if (!(await copyText(guest.email!))) return toast(`Trình duyệt chưa cho chép tự động. Email của bạn ấy là ${guest.email}`)
    toast(`Đã chép email của ${guest.fullName}`)
    markOnce(guest)
  }

  const isTold = (guest: (typeof guests)[number]) => guest.notified || told.includes(guest.id)
  const markOnce = (guest: (typeof guests)[number]) => !isTold(guest) && void mark(guest.id)

  const row = (guest: (typeof guests)[number]) => (
    <li key={guest.id} className="flex flex-wrap items-center gap-x-2.5 gap-y-1.5 border-b border-[#D5DDE8] py-2">
      <PersonAvatar name={guest.fullName} size={36} />
      <p className="min-w-0 flex-1 basis-[130px] leading-snug">
        <b className="block [overflow-wrap:anywhere]">{guest.fullName}</b>
        <span className="text-[14px] text-muted">
          {guest.affiliation}
          {told.includes(guest.id) && <b className="text-apc-blue-deep">, đã báo</b>}
        </span>
      </p>
      <div className="flex gap-2 max-sm:basis-full max-sm:[&>*]:flex-1">
        <ZaloButton phone={guest.phone} text={message} variant={isTold(guest) ? 'outline' : 'blue'} onSent={() => markOnce(guest)} />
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
          <CopyMessage text={message} label={needsNoSeat(event) ? 'Tin nhắn cho nhóm Zalo' : `${notices.data?.memberCount ?? 0} thành viên`} />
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
              {earlier.length > 0 && (
                <>
                  <p className="flex items-center gap-2.5 py-2.5 text-muted">
                    <Icon name="check_circle" className="text-[20px] text-apc-blue" />
                    <span className="flex-1">{earlier.length} bạn đã được báo</span>
                    <button type="button" aria-expanded={showTold} className="min-h-11 font-extrabold text-apc-blue underline" onClick={() => setShowTold(!showTold)}>
                      {showTold ? 'Ẩn bớt' : 'Xem lại'}
                    </button>
                  </p>
                  {showTold && <ul className="border-t border-[#D5DDE8]">{earlier.map(row)}</ul>}
                </>
              )}
            </section>
          )}
        </AsyncState>
      </div>
      <div className="admin-actions">
        <Button type="button" variant="outline" onClick={onClose}>
          {left > 0 ? 'Để sau báo tiếp' : 'Đã xong'}
        </Button>
      </div>
    </AdminModal>
  )
}
