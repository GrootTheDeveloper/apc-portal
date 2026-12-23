import { type FormEvent, type InputHTMLAttributes, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'

import { AsyncState } from '../../components/AsyncState'
import { Button } from '../../components/Button'
import { buttonClass, pillClass } from '../../components/buttonClass'
import { ConsentBox } from '../../components/ConsentBox'
import { FieldError } from '../../components/FieldError'
import { inputClass } from '../../components/formClass'
import type { FormGuide } from '../../components/FormScreen'
import { useApi } from '../../hooks/useApi'
import { useFanpage } from '../../hooks/useFanpage'
import { useFormErrors } from '../../hooks/useFormErrors'
import { useUnsaved } from '../../hooks/useUnsaved'
import { Navbar } from '../../layouts/Navbar'
import { api, ApiError } from '../../lib/api'
import { formatCode, formatTime } from '../../lib/format'
import { loginUrl } from '../../lib/returnTo'
import { authLinkClass } from '../auth/authClass'
import { CardScreen, FormAlert } from '../auth/AuthScreen'
import { type CheckInEvent, type GuestResult, isCodeError, keepCode, keepEvent, keptCode, lookupBody } from './checkIn'
import { Blocked, BlueScreen, CodeEntry, Offline, StepTitle } from './screens'

const KINDS = [
  { value: 'UMT', label: 'UMT', keeps: 'tên, email, MSSV, lớp' },
  { value: 'OTHER_SCHOOL', label: 'Trường khác', keeps: 'tên, email, tên trường' },
  { value: 'WORKING', label: 'Đi làm rồi', keeps: 'tên, email' },
] as const

type Guest = { kind: (typeof KINDS)[number]['value']; fullName: string; studentId: string; className: string; school: string; consent: boolean; keepContact: boolean }
/** Phần gửi đi: chỉ kèm ô của nơi đang học. */
type GuestBody = Pick<Guest, 'kind' | 'fullName' | 'consent' | 'keepContact'> & Partial<Guest>
type Done = Extract<GuestResult, { status: 'PRESENT' }>

const loginLine = (
  <p className="mt-3.5 text-center text-[16px] text-ink">
    Bạn là thành viên APC?{' '}
    <Link to={loginUrl('/check-in')} className={authLinkClass}>
      Đăng nhập
    </Link>
  </p>
)

/** Khách chỉ nhập email thì không thấy mã vé. */
export function GuestCheckIn() {
  const fanpage = useFanpage()
  const [code, setCode] = useState(keptCode)
  const [email, setEmail] = useState('')
  const [asking, setAsking] = useState(false)
  const [done, setDone] = useState<Done | null>(null)
  const [blocked, setBlocked] = useState<ApiError | null>(null)
  const options = useMemo(() => ({ body: lookupBody(code) }), [code])
  const lookup = useApi<{ event: CheckInEvent }>(code ? '/public/check-ins/lookup' : null, options)
  const foundId = lookup.data?.event.id
  useEffect(() => {
    if (code && foundId) keepEvent(code, foundId)
  }, [code, foundId])

  if (done) return <GuestPresent result={done} email={email} />

  /** Trả lỗi về cho form tự hiện; riêng buổi vừa chốt thì đổi hẳn màn. */
  async function send(address: string, guest?: GuestBody) {
    try {
      const result = await api<GuestResult>('/public/check-ins', { body: { code, eventId: lookup.data?.event.id, email: address, ...(guest ? { guest } : {}) } })
      setEmail(address)
      if (result.status === 'PRESENT') setDone(result)
      else setAsking(true)
    } catch (caught) {
      if (caught instanceof ApiError && ['finalized', 'unavailable'].includes(String(caught.data?.reason))) setBlocked(caught)
      else throw caught
    }
  }

  function forgetCode() {
    keepCode(null)
    setBlocked(null)
    setCode(null)
  }

  const error = blocked ?? (code ? lookup.error : undefined)
  const enteringCode = !code || isCodeError(error)
  const guide: FormGuide | undefined = enteringCode || (!error && lookup.data && !asking) ? {
    tone: 'blue',
    mascot: 'nang_comat',
    title: 'Điểm danh cùng APC',
    tips: [
      ...(enteringCode ? ['Bạn nhập mã trên màn chiếu rồi bấm Tiếp tục để sang bước nhập email.'] : []),
      'Nếu đã giữ chỗ, bạn dùng email trên vé để tụi mình ghi nhận bạn có mặt.',
      'Nếu chưa giữ chỗ, bạn có thể điền thêm thông tin khi buổi có nhận khách và còn chỗ.',
    ],
  } : undefined

  function step() {
    if (enteringCode)
      return (
        <CodeEntry
          initial={code ?? ''}
          error={error?.message}
          pending={lookup.loading}
          submitLabel="Tiếp tục"
          note={loginLine}
          onEdit={forgetCode}
          onSubmit={(value) => {
            // Bấm lại đúng mã đang báo lỗi (vừa hết giờ chờ chẳng hạn) thì hỏi lại máy chủ.
            if (value === code) return lookup.reload()
            keepCode(value)
            setCode(value)
          }}
        />
      )
    if (error) return error.status === 409 ? <Blocked error={error} member={false} onOther={forgetCode} /> : <Offline onRetry={lookup.reload} />
    if (!lookup.data)
      return (
        <AsyncState loading empty={false}>
          {null}
        </AsyncState>
      )
    return asking ? <InfoForm onSend={(guest) => send(email, guest)} onBack={() => setAsking(false)} email={email} /> : <EmailForm title={lookup.data.event.title} initial={email} onSend={send} />
  }

  return (
    <div className="min-h-svh md:bg-soft">
      <Navbar round={null} fanpage={fanpage} />
      <CardScreen guide={guide}>{step()}</CardScreen>
    </div>
  )
}

type FieldProps = { label: string; name: string; errors: string[] | undefined; onValue: (value: string) => void } & InputHTMLAttributes<HTMLInputElement>

function Field({ label, name, errors, onValue, ...input }: FieldProps) {
  return (
    <div className="flex min-w-0 flex-col gap-1.5 text-left">
      <label htmlFor={`guest-${name}`} className="font-extrabold">
        {label}
      </label>
      <input
        {...input}
        id={`guest-${name}`}
        name={name}
        className={`${inputClass} font-semibold`}
        onChange={(event) => onValue(event.target.value)}
        aria-invalid={!!errors}
        aria-describedby={errors ? `guest-${name}-errors` : undefined}
      />
      {errors && (
        <span className="font-bold">
          <FieldError id={`guest-${name}-errors`} messages={errors} />
        </span>
      )}
    </div>
  )
}

function EmailForm({ title, initial, onSend }: { title: string; initial: string; onSend: (email: string) => Promise<void> }) {
  const errors = useFormErrors()
  const [email, setEmail] = useState(initial)
  const [pending, setPending] = useState(false)

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    if (pending) return
    if (!email.trim()) return errors.reject({ email: ['Bạn nhập email nhé.'] })
    setPending(true)
    errors.reset()
    try {
      await onSend(email.trim())
    } catch (caught) {
      errors.fail(caught)
      setPending(false)
    }
  }

  return (
    <form {...errors.form} onSubmit={handleSubmit} noValidate aria-busy={pending}>
      <img src="/assets/mascot/nang_comat.webp" alt="" className="mx-auto -mt-3 mb-3 h-[170px] w-auto lg:hidden" />
      <div className="text-center">
        <p className="font-extrabold text-apc-blue [overflow-wrap:anywhere]">{title}</p>
        <StepTitle>Chào bạn mới!</StepTitle>
        <p className="mb-[18px] mt-[5px]">Bạn nhập email để điểm danh nhé. Nếu đã giữ chỗ, bạn dùng đúng email lúc giữ chỗ.</p>
      </div>
      <div className="grid gap-4">
        <Field label="Email" name="email" type="email" autoComplete="email" maxLength={120} value={email} onValue={setEmail} errors={errors.fields.email} />
        {errors.message && !errors.fields.email && <FormAlert message={errors.message} />}
        <Button type="submit" className="w-full" disabled={pending}>
          {pending ? 'Đang gửi…' : 'Mình đã có mặt'}
        </Button>
      </div>
      {loginLine}
    </form>
  )
}

function InfoForm({ email, onSend, onBack }: { email: string; onSend: (guest: GuestBody) => Promise<void>; onBack: () => void }) {
  const errors = useFormErrors()
  const [guest, setGuest] = useState<Guest>({ kind: 'UMT', fullName: '', studentId: '', className: '', school: '', consent: false, keepContact: false })
  const [pending, setPending] = useState(false)
  const change = (part: Partial<Guest>) => setGuest((current) => ({ ...current, ...part }))
  useUnsaved(!pending && [guest.fullName, guest.studentId, guest.className, guest.school].some(Boolean))

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    if (pending || !guest.consent) return
    setPending(true)
    errors.reset()
    const { kind, studentId, className, school, ...rest } = guest
    try {
      await onSend({ kind, ...rest, ...(kind === 'UMT' ? { studentId, className } : kind === 'OTHER_SCHOOL' ? { school } : {}) })
    } catch (caught) {
      errors.fail(caught)
      setPending(false)
    }
  }

  return (
    <form {...errors.form} onSubmit={handleSubmit} noValidate aria-busy={pending} className="-mt-3">
      <StepTitle className="text-[31px]">Bạn điền thêm một chút thông tin</StepTitle>
      <p className="mt-[5px]">Email này chưa giữ chỗ, nhưng buổi vẫn còn chỗ nên bạn cứ tham gia cùng tụi mình.</p>
      <p className="mb-2 flex flex-wrap items-center gap-x-2 text-[15px] text-muted">
        <span className="min-w-0 [overflow-wrap:anywhere]">{email}</span>
        <button type="button" onClick={onBack} className={`min-h-11 ${authLinkClass}`}>
          Đổi email
        </button>
      </p>
      <div className="grid gap-3.5">
        <Field label="Họ và tên" name="fullName" autoComplete="name" maxLength={100} value={guest.fullName} onValue={(fullName) => change({ fullName })} errors={errors.fields.fullName} />
        <div role="group" aria-labelledby="guest-kind">
          <p id="guest-kind" className="mb-[7px] font-extrabold">
            Bạn học ở đâu?
          </p>
          <div className="flex flex-wrap gap-[7px]">
            {KINDS.map(({ value, label }) => (
              <button
                key={value}
                type="button"
                aria-pressed={guest.kind === value}
                className={`${pillClass(guest.kind === value)} !min-h-11`}
                onClick={() => {
                  change({ kind: value })
                  errors.edited('studentId', 'className', 'school')
                }}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
        {guest.kind === 'UMT' && (
          <div className="grid grid-cols-[1.15fr_1fr] gap-2.5">
            <Field label="Mã số sinh viên" name="studentId" autoComplete="off" maxLength={20} value={guest.studentId} onValue={(studentId) => change({ studentId })} errors={errors.fields.studentId} />
            <Field label="Lớp" name="className" autoComplete="off" maxLength={50} value={guest.className} onValue={(className) => change({ className })} errors={errors.fields.className} />
          </div>
        )}
        {guest.kind === 'OTHER_SCHOOL' && (
          <Field label="Tên trường" name="school" autoComplete="organization" maxLength={150} value={guest.school} onValue={(school) => change({ school })} errors={errors.fields.school} />
        )}
        <ConsentBox
          keep={KINDS.find(({ value }) => value === guest.kind)!.keeps}
          purpose="điểm danh và nộp danh sách cho trường"
          remove="sau 12 tháng, hoặc khi bạn yêu cầu xóa"
          checked={guest.consent}
          onChange={(consent) => change({ consent })}
        />
        <label className="flex min-h-11 items-center gap-[11px] font-bold">
          <input type="checkbox" name="keepContact" checked={guest.keepContact} onChange={(event) => change({ keepContact: event.target.checked })} className="size-6 shrink-0 accent-apc-blue" />
          <span>
            Cho APC giữ email để rủ mình lần sau <span className="whitespace-nowrap text-[14.5px] font-semibold text-muted">(nếu có)</span>
          </span>
        </label>
        {errors.message && <FormAlert message={errors.message} />}
        <Button type="submit" className="w-full" disabled={pending || !guest.consent}>
          {pending ? 'Đang gửi…' : 'Mình đã có mặt'}
        </Button>
      </div>
      {!guest.consent && <p className="mt-2.5 text-center text-[14.5px] text-muted">Bạn đánh dấu ô đồng ý trước để bấm được nút nhé.</p>}
    </form>
  )
}

function GuestPresent({ result: { event, name, checkedInAt, registrationCode, guestCertificate }, email }: { result: Done; email: string }) {
  // Đọc một lần lúc màn hiện ra.
  const [early] = useState(() => new Date(event.startAt) > new Date())
  return (
    <BlueScreen>
      <StepTitle className="text-[40px]">Bạn đã được ghi có mặt!</StepTitle>
      <p className="text-[17px]">
        {name} có mặt lúc {formatTime(checkedInAt)}
      </p>
      <img src="/assets/mascot/nhom_chung.webp" alt="" className="mx-auto my-2.5 h-[150px] w-auto" />
      <div className="mb-3.5 rounded-2xl bg-paper px-3.5 py-[11px] text-ink">
        <p className="text-[14.5px] font-bold text-muted">
          {guestCertificate && 'Buổi này có giấy tham gia dành cho khách. '}
          {registrationCode ? 'Bạn lưu mã này lại' : 'Bạn dùng mã đã nhận lúc giữ chỗ'} để {guestCertificate ? 'lấy giấy sau buổi' : 'xem lại vé'} nhé.
        </p>
        {registrationCode && <p className="select-all whitespace-nowrap font-display text-[27px] font-extrabold leading-[1.05]">{formatCode(registrationCode)}</p>}
        <Link to="/lookup" state={registrationCode ? { email, code: registrationCode } : undefined} className={`inline-flex min-h-11 items-center ${authLinkClass}`}>
          Xem lại vé
        </Link>
      </div>
      <p className="mb-3.5 text-[17px]">{event.isOnline ? 'Chúc bạn có một buổi thật vui cùng tụi mình.' : `Bạn chọn chỗ ngồi thoải mái nhé${early ? ', buổi sắp bắt đầu rồi' : ''}.`}</p>
      <Link to="/events" className={buttonClass('gold', 'w-full')}>
        Xem buổi khác của APC
      </Link>
    </BlueScreen>
  )
}
