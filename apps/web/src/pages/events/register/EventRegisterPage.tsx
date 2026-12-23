import { type FormEvent, useEffect, useMemo, useRef, useState } from 'react'
import { Link, Navigate, useLocation, useNavigate, useParams } from 'react-router-dom'

import { AsyncState } from '../../../components/AsyncState'
import { Button } from '../../../components/Button'
import { pillClass } from '../../../components/buttonClass'
import { ConsentBox } from '../../../components/ConsentBox'
import { FieldError } from '../../../components/FieldError'
import { inputClass } from '../../../components/formClass'
import { Icon } from '../../../components/Icon'
import { QuestionField } from '../../../components/QuestionField'
import { Seo } from '../../../components/Seo'
import { useApi } from '../../../hooks/useApi'
import { useAuth } from '../../../hooks/useAuth'
import { useFormErrors } from '../../../hooks/useFormErrors'
import { useUnsaved } from '../../../hooks/useUnsaved'
import { useSiteContext } from '../../../layouts/siteData'
import { api, ApiError } from '../../../lib/api'
import { guardRedirect } from '../../../lib/auth'
import { safeHttpUrl } from '../../../lib/content'
import { eventIcon } from '../../../lib/eventVisual'
import { formatTime, formatWeekday, isDateOnly } from '../../../lib/format'
import { loginUrl } from '../../../lib/returnTo'
import { resultOf, showResult } from '../../../lib/showResult'
import { ContestRegister } from '../../contests/ContestRegister'
import { TicketView } from '../../lookup/TicketView'
import type { Credentials } from '../../lookup/types'
import { NotFound } from '../../NotFound'
import { EventActionCard } from '../detail/EventActionCard'
import { WithLookupLink } from './WithLookupLink'
import { CONTACT_CONSENT, guestConsent, type GuestKind } from '../guestConsent'
import { CONTEST_TYPE, type EventDetail, type GuestRegistrationResult, guestState, type RegistrationLookupResult } from '../types'

const KINDS: { value: GuestKind; label: string }[] = [
  { value: 'UMT', label: 'UMT' },
  { value: 'OTHER_SCHOOL', label: 'Trường khác' },
  { value: 'WORKING', label: 'Đã đi làm' },
]

type Seat = { ticket: RegistrationLookupResult; credentials: Credentials }

/** PAGE-PUB-07: khách giữ chỗ (FLOW-14), giữ xong thì hiện vé ngay tại đây (STATE-02). */
export function EventRegisterPage() {
  const { slug } = useParams()
  const { status, user } = useAuth()
  const fanpage = safeHttpUrl(useSiteContext().about.data?.fanpage)
  const event = useApi<EventDetail>(slug ? `/public/events/${slug}` : null)
  const { pathname, state } = useLocation()
  const navigate = useNavigate()
  // Vé nằm trong lịch sử của tab: tải lại trang vẫn thấy, bấm Lùi không quay về biểu mẫu đã gửi.
  const kept = useMemo(() => resultOf<{ seat?: Seat }>(state), [state])
  const seat = kept?.seat
  // Người đang bấm là người giữ vé nên tính lại 30 phút; chỉ mở lại trang thì giữ giờ cũ.
  const openSeat = (next: Seat, at?: number) => showResult(navigate, pathname, { seat: next, at }, { text: 'Tụi mình đã giữ chỗ cho bạn rồi nhé.', label: 'Xem vé' })
  // Vé đổi mà bạn đã sang trang khác thì thôi, kẻo kéo ngược về đây.
  const setSeat = (next: Seat, at?: number) => window.location.pathname === pathname && openSeat(next, at)
  // Giữ biểu mẫu trên màn khi vừa hết chỗ, để thông tin đã gõ không mất.
  const [failed, setFailed] = useState(false)
  const screen = useRef<HTMLDivElement>(null)

  const refresh = (at?: number) =>
    void (
      seat &&
      api<RegistrationLookupResult>('/public/lookup', { body: seat.credentials }).then(
        (ticket) => setSeat({ ...seat, ticket }, at),
        () => undefined,
      )
    )

  const shown = seat && `${seat.credentials.code} ${seat.ticket.status}`
  useEffect(() => {
    if (!shown) return
    screen.current?.focus({ preventScroll: true })
    window.scrollTo({ top: 0, behavior: 'instant' })
  }, [shown])
  // Mở lại trang thì vé có thể đã đổi: buổi dời giờ, vé vừa hủy ở nơi khác.
  // oxlint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => refresh(kept?.at), [])

  if (event.error?.status === 404) return <NotFound />
  const data = event.data
  if (slug && !seat && guardRedirect(user).action === 'allow') return <Navigate to={`/events/${slug}`} replace />

  function content() {
    if (seat) {
      return (
        <div ref={screen} tabIndex={-1} className="outline-none">
          <TicketView
            fresh
            {...seat}
            fanpage={fanpage}
            onChange={(ticket) => setSeat({ ...seat, ticket })}
            onReload={() => refresh()}
          />
        </div>
      )
    }
    if (!data || status === 'loading') {
      return (
        <AsyncState loading={event.loading || status === 'loading'} error={event.error} empty={false} onRetry={event.reload}>
          {null}
        </AsyncState>
      )
    }
    if (data.eventType === CONTEST_TYPE) return <ContestRegister event={data} fanpage={fanpage} onDone={(ticket, credentials) => openSeat({ ticket, credentials })} onChanged={event.reload} />
    const state = guestState(data)
    return (
      <>
        <Link to={`/events/${data.slug}`} className="mb-2.5 inline-flex min-h-11 max-w-full items-center gap-1.5 font-extrabold text-apc-blue hover:underline">
          <Icon name="arrow_back" className="text-[20px]" />
          <span className="truncate">{data.title}</span>
        </Link>
        <div className="mb-4 flex items-center gap-[13px]">
          <span aria-hidden className={`grid h-[78px] w-[78px] shrink-0 place-items-center rounded-2xl ${eventIcon(data.eventType).tone}`}>
            <img alt="" src={eventIcon(data.eventType).src} className="max-h-[61px] max-w-[67px] object-contain" />
          </span>
          <div className="min-w-0">
            <h1 className="text-balance font-display text-[25px] font-extrabold leading-[1.05] [overflow-wrap:anywhere]">{data.title}</h1>
            <p className="text-muted">
              {formatWeekday(data.startAt)}
              {!isDateOnly(data) && `, ${formatTime(data.startAt)}`}
            </p>
          </div>
        </div>
        {state === 'open' || (state === 'full' && failed) ? (
          <GuestForm
            event={data}
            onDone={(ticket, credentials) => openSeat({ ticket, credentials })}
            onConflict={() => {
              setFailed(true)
              event.reload()
            }}
          />
        ) : (
          <EventActionCard event={data} fanpage={fanpage} onChanged={event.reload} />
        )}
      </>
    )
  }

  return (
    <main className="no-banner mx-auto min-h-[72vh] w-full max-w-[492px] px-4 pb-16 pt-1 sm:pb-20 sm:pt-6">
      {/* Biểu mẫu công khai: noindex, nofollow (Sitemap §16) */}
      <Seo title={data ? `${data.eventType === CONTEST_TYPE ? 'Đăng ký dự thi' : 'Giữ chỗ'}: ${data.title}` : 'Giữ chỗ'} path={`/events/${slug}/register`} robots="noindex, nofollow" />
      {content()}
    </main>
  )
}

const EMPTY = { fullName: '', email: '', phoneNumber: '', studentId: '', className: '', school: '' }
type FieldName = keyof typeof EMPTY

type GuestFormProps = {
  event: EventDetail
  onDone: (ticket: RegistrationLookupResult, credentials: Credentials) => void
  /** API từ chối vì tình trạng buổi vừa đổi: tải lại buổi */
  onConflict: () => void
}

function GuestForm({ event, onDone, onConflict }: GuestFormProps) {
  const { user } = useAuth()
  const errors = useFormErrors()
  const [values, setValues] = useState(EMPTY)
  const [kind, setKind] = useState<GuestKind>('UMT')
  const [answers, setAnswers] = useState<Record<string, unknown>>({})
  const [consent, setConsent] = useState(false)
  const [keepContact, setKeepContact] = useState(false)
  const [pending, setPending] = useState(false)
  // Đang gửi vẫn hỏi, vì chưa thấy vé thì chưa biết đã giữ được chỗ hay chưa.
  useUnsaved(Object.values(values).some(Boolean) || Object.keys(answers).length > 0)

  const said = guestConsent(kind, event.questions.length > 0)

  async function submit(formEvent: FormEvent) {
    formEvent.preventDefault()
    if (pending || !consent) return
    setPending(true)
    errors.reset()
    try {
      const { registrationCode, ticket } = await api<GuestRegistrationResult>(`/public/events/${event.slug}/registrations`, {
        body: { ...values, guestKind: kind, answers, consent, keepContact },
      })
      onDone(ticket, { email: values.email.trim(), code: registrationCode })
    } catch (caught) {
      setPending(false)
      errors.fail(caught, 'Tụi mình chưa gửi được, bạn thử lại giúp nhé.')
      if (caught instanceof ApiError && caught.status === 409) onConflict()
    }
  }

  const field = (name: FieldName, label: string, props: React.InputHTMLAttributes<HTMLInputElement> = {}, note?: { optional?: boolean; text?: string }) => (
    <label className="block min-w-0">
      <span className="mb-[5px] block font-extrabold">
        {label}
        {note?.optional && <span className="text-[14.5px] font-semibold text-muted"> (nếu có)</span>}
      </span>
      {note?.text && <span className="mb-1.5 block text-[14.5px] text-muted">{note.text}</span>}
      <input
        className={`${inputClass} !px-[13px] !text-[16px] font-semibold`}
        name={name}
        disabled={pending}
        aria-invalid={!!errors.fields[name]}
        value={values[name]}
        onChange={(change) => setValues({ ...values, [name]: change.target.value })}
        {...props}
      />
      <FieldError messages={errors.fields[name]} />
    </label>
  )

  // Còn ô cần sửa thì lỗi nằm ngay dưới ô; hộp trên cùng chỉ dành cho lỗi của cả lần gửi.
  const boxMessage = Object.keys(errors.fields).length === 0 ? errors.message : undefined

  return (
    <>
      {boxMessage && (
        <div role="alert" className="mb-4 flex gap-2.5 rounded-xl bg-apc-red-pale px-3.5 py-3">
          <Icon name="error" className="mt-0.5 text-[22px] text-apc-red-deep" />
          <p>
            <b className="block text-apc-red-deep">Chưa giữ được chỗ</b>
            <WithLookupLink message={boxMessage} /> Thông tin bạn nhập vẫn còn ở đây.
          </p>
        </div>
      )}
      <form {...errors.form} noValidate aria-busy={pending} className="grid gap-[15px]" onSubmit={(formEvent) => void submit(formEvent)}>
        {field('fullName', 'Họ và tên', { autoComplete: 'name', maxLength: 100 })}
        {field('email', 'Email', { type: 'email', autoComplete: 'email', maxLength: 120 })}
        {field('phoneNumber', 'Số Zalo', { type: 'tel', inputMode: 'tel', autoComplete: 'tel', maxLength: 20 }, { optional: true, text: 'Nếu buổi này đổi giờ, tụi mình sẽ nhắn báo cho bạn ngay.' })}
        <fieldset className="min-w-0">
          <legend className="mb-[7px] font-extrabold">Bạn học ở đâu?</legend>
          <div className="flex flex-wrap gap-[7px]">
            {KINDS.map(({ value, label }) => (
              <button
                key={value}
                type="button"
                aria-pressed={kind === value}
                disabled={pending}
                className={`${pillClass(kind === value)} !min-h-11 !px-[15px]`}
                onClick={() => {
                  if (value === kind) return
                  setKind(value)
                  // Câu đồng ý đổi theo nơi học, nên dấu cũ không còn đúng với câu đang hiện.
                  setConsent(false)
                  errors.edited('studentId', 'className', 'school')
                }}
              >
                {label}
              </button>
            ))}
          </div>
          {kind === 'UMT' && (
            <div className="mt-3 grid grid-cols-[1.15fr_1fr] gap-2.5">
              {field('studentId', 'Mã số sinh viên', { autoComplete: 'off', maxLength: 20 })}
              {field('className', 'Lớp', { autoComplete: 'off', maxLength: 30 })}
            </div>
          )}
          {kind === 'OTHER_SCHOOL' && <div className="mt-3">{field('school', 'Tên trường', { autoComplete: 'organization', maxLength: 120 }, { optional: true })}</div>}
        </fieldset>
        {event.questions.map((question) => (
          <QuestionField
            key={question.id}
            question={question}
            value={answers[question.id]}
            errors={errors.paths[`answers.${question.id}`]}
            onChange={(value) => {
              setAnswers({ ...answers, [question.id]: value })
              errors.edited(`answers.${question.id}`)
            }}
          />
        ))}
        <ConsentBox {...said} checked={consent} onChange={setConsent} invalid={!!errors.fields.consent} />
        <label className="flex min-h-11 cursor-pointer items-center gap-[11px] font-bold">
          <input
            type="checkbox"
            name="keepContact"
            checked={keepContact}
            disabled={pending}
            className="h-6 w-6 shrink-0 accent-apc-blue"
            onChange={(change) => {
              setKeepContact(change.target.checked)
              errors.edited('phoneNumber')
            }}
          />
          <span>
            {CONTACT_CONSENT} <span className="text-[14.5px] font-semibold text-muted">(nếu có)</span>
          </span>
        </label>
        <div className="mt-[3px]">
          <Button type="submit" className={`w-full ${consent ? '' : '!bg-[#DDE4EE] !text-muted !opacity-100 !shadow-none'}`} disabled={!consent || pending} aria-describedby={consent ? undefined : 'can-dong-y'}>
            {pending ? 'Đang giữ chỗ…' : 'Giữ chỗ'}
          </Button>
          {!consent && (
            <p id="can-dong-y" className="mt-2.5 text-center text-[14.5px] text-muted">
              Bạn đánh dấu ô đồng ý trước để bấm được nút nhé.
            </p>
          )}
        </div>
      </form>
      <p className="mt-2.5 flex items-start gap-[9px] text-[14.5px] text-muted">
        <Icon name="photo_camera" className="text-[20px]" />
        Buổi này có chụp ảnh để đăng fanpage. Nếu bạn không muốn lên hình, bạn cứ báo ban tổ chức nhé.
      </p>
      {/* Cựu thành viên đã đăng nhập vẫn điền như khách, mời đăng nhập nữa thì quay vòng về đây. */}
      {!user?.alumni && (
        <p className="mt-[13px] text-balance text-center">
          Bạn là thành viên APC?{' '}
          <Link to={loginUrl(`/events/${event.slug}`)} className="font-extrabold text-apc-blue underline underline-offset-2">
            Đăng nhập, không cần điền
          </Link>
        </p>
      )}
    </>
  )
}
