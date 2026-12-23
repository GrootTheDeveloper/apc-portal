import { type FormEvent, useState } from 'react'
import { Link } from 'react-router-dom'

import { AsyncState } from '../../components/AsyncState'
import { Button } from '../../components/Button'
import { buttonClass } from '../../components/buttonClass'
import { ConsentBox } from '../../components/ConsentBox'
import { Icon } from '../../components/Icon'
import { useApi } from '../../hooks/useApi'
import { useAuth } from '../../hooks/useAuth'
import { useFormErrors } from '../../hooks/useFormErrors'
import { useUnsaved } from '../../hooks/useUnsaved'
import { api, ApiError } from '../../lib/api'
import { deadline } from '../../lib/contest'
import { formatDayMonth } from '../../lib/format'
import { loginUrl } from '../../lib/returnTo'
import { EventActionCard } from '../events/detail/EventActionCard'
import { CONTEST_CONSENT, CONTEST_NAME_CONSENT, CONTEST_PHOTO_CONSENT } from '../events/guestConsent'
import { WithLookupLink } from '../events/register/WithLookupLink'
import { type EventDetail, type GuestRegistrationResult, guestState, type RegistrationLookupResult } from '../events/types'
import type { Credentials } from '../lookup/types'
import { MascotScreen } from '../recruitment/MascotScreen'
import { ContestFields } from './ContestFields'
import { contestErrors, EMPTY, toBody } from './contestForm'
import { type PublicContest, rulesUrl } from './types'

type Props = {
  event: EventDetail
  fanpage: string | undefined
  onDone: (ticket: RegistrationLookupResult, credentials: Credentials) => void
  onChanged: () => void
}

/** Đăng ký dự thi (PAGE-PUB-07 khi là cuộc thi): biểu mẫu, đã đóng, hoặc tình trạng khác của cuộc thi. */
export function ContestRegister({ event, fanpage, onDone, onChanged }: Props) {
  const { data: contest, loading, error, reload } = useApi<PublicContest>(`/public/contests/${event.slug}`)
  // Giữ biểu mẫu trên màn khi vừa đủ người, để thông tin đã gõ không mất.
  const [failed, setFailed] = useState(false)
  if (!contest)
    return (
      <AsyncState loading={loading} error={error} empty={false} onRetry={reload}>
        {null}
      </AsyncState>
    )

  const state = guestState(event)
  const back = (
    <Link to={`/contests/${event.slug}`} className="mb-2.5 inline-flex min-h-11 max-w-full items-center gap-1.5 font-extrabold text-apc-blue hover:underline">
      <Icon name="arrow_back" className="text-[20px]" />
      <span className="truncate">{event.title}</span>
    </Link>
  )
  if (state === 'closed' || state === 'live' || state === 'past')
    return (
      <>
        {back}
        <Closed contest={contest} />
      </>
    )
  if (state !== 'open' && !(state === 'full' && failed))
    return (
      <>
        {back}
        <EventActionCard event={event} fanpage={fanpage} onChanged={onChanged} />
      </>
    )
  return (
    <>
      {back}
      <header className="relative -mx-4 mb-3.5 flex min-h-[106px] items-center bg-ink px-[18px] text-paper sm:mx-0 sm:rounded-[20px]">
        <div className="pr-[104px]">
          <p className="font-code text-[15px] font-bold lowercase text-apc-gold-soft">
            <span aria-hidden className="opacity-60">
              {'// '}
            </span>
            {event.title}
          </p>
          <h1 className="font-display text-[32px] font-extrabold leading-[1.05]">Đăng ký dự thi</h1>
        </div>
        <img alt="" src="/assets/mascot/vat_cuocthi.webp" width={239} height={220} className="absolute right-3.5 h-[84px] w-auto" />
      </header>
      <p className="mb-4 flex items-center gap-2.5 font-bold">
        <Icon name="event" className="text-[22px] text-apc-blue" />
        <span>
          {contest.qualifierStartAt ? `Vòng sơ loại diễn ra ngày ${formatDayMonth(contest.qualifierStartAt)}, vòng chung kết vào ngày ${formatDayMonth(contest.startAt)}.` : `Cuộc thi diễn ra ngày ${formatDayMonth(contest.startAt)}.`}{' '}
          {contest.rulesFileId && (
            <a href={rulesUrl(contest.rulesFileId)} target="_blank" rel="noopener noreferrer" className="font-extrabold text-apc-blue underline underline-offset-2">
              Thể lệ<span className="sr-only"> cuộc thi, tệp PDF (mở tab mới)</span>
            </a>
          )}
        </span>
      </p>
      <ContestForm
        event={event}
        onDone={onDone}
        onConflict={() => {
          setFailed(true)
          onChanged()
        }}
      />
    </>
  )
}

function Closed({ contest }: { contest: PublicContest }) {
  const closesAt = contest.registrationClosesAt
  return (
    <MascotScreen
      inner
      image="song_vay"
      width={316}
      height={420}
      imageClass="mb-3 h-[226px]"
      title="Đã đóng đăng ký"
      text={`${contest.title} ${closesAt && new Date(closesAt) < new Date() ? `nhận đăng ký tới ${deadline(closesAt)}` : 'không nhận thêm đăng ký nữa'}. Nếu bạn đã đăng ký trước đó, bạn vẫn có thể xem lại thông tin của mình.`}
    >
      <div className="mt-5 grid gap-3.5">
        <Link to="/lookup" className={buttonClass('primary', 'w-full')}>
          <Icon name="search" />
          Xem lại đăng ký
        </Link>
        {contest.rulesFileId && (
          <a href={rulesUrl(contest.rulesFileId)} target="_blank" rel="noopener noreferrer" className={buttonClass('outline', 'w-full')}>
            <Icon name="download" className="text-[20px]" />
            Tải thể lệ (PDF)
          </a>
        )}
      </div>
    </MascotScreen>
  )
}

function ContestForm({ event, onDone, onConflict }: Pick<Props, 'event' | 'onDone'> & { onConflict: () => void }) {
  const { user } = useAuth()
  const errors = useFormErrors()
  const [values, setValues] = useState(EMPTY)
  const [allowPhoto, setAllowPhoto] = useState(false)
  const [publicName, setPublicName] = useState(false)
  const [consent, setConsent] = useState(false)
  const [pending, setPending] = useState(false)
  useUnsaved(!pending && Object.values(values).some(Boolean))

  async function submit(submitted: FormEvent) {
    submitted.preventDefault()
    if (pending || !consent) return
    const wrong = contestErrors(values, true)
    if (Object.keys(wrong).length > 0) return errors.reject(wrong)
    setPending(true)
    errors.reset()
    try {
      const { registrationCode, ticket } = await api<GuestRegistrationResult>(`/public/events/${event.slug}/registrations`, { body: { ...toBody(values), email: values.email, consent, allowPhoto, publicName } })
      onDone(ticket, { email: ticket.guestEmail, code: registrationCode })
    } catch (caught) {
      setPending(false)
      errors.fail(caught, 'Tụi mình chưa gửi được, bạn thử lại giúp nhé.')
      if (caught instanceof ApiError && caught.status === 409) onConflict()
    }
  }

  const tick = (name: string, label: string, checked: boolean, set: (checked: boolean) => void) => (
    <label className="flex min-h-11 cursor-pointer items-center gap-[11px] font-bold leading-[1.45]">
      <input type="checkbox" name={name} checked={checked} disabled={pending} className="h-6 w-6 shrink-0 accent-apc-blue" onChange={(event) => set(event.target.checked)} />
      <span>{label} (tùy bạn)</span>
    </label>
  )
  const boxMessage = Object.keys(errors.fields).length === 0 ? errors.message : undefined

  return (
    <>
      {boxMessage && (
        <div role="alert" className="mb-4 flex gap-2.5 rounded-xl bg-apc-red-pale px-3.5 py-3">
          <Icon name="error" className="mt-0.5 text-[22px] text-apc-red-deep" />
          <p>
            <b className="block text-apc-red-deep">Chưa đăng ký được</b>
            <WithLookupLink message={boxMessage} /> Thông tin bạn nhập vẫn còn ở đây.
          </p>
        </div>
      )}
      <form {...errors.form} noValidate aria-busy={pending} className="grid gap-[15px]" onSubmit={(submitted) => void submit(submitted)}>
        <ContestFields withEmail values={values} onChange={setValues} fields={errors.fields} onEdited={errors.edited} />
        <div className="grid gap-1.5">
          {tick('allowPhoto', CONTEST_PHOTO_CONSENT, allowPhoto, setAllowPhoto)}
          {tick('publicName', CONTEST_NAME_CONSENT, publicName, setPublicName)}
        </div>
        <ConsentBox {...CONTEST_CONSENT} checked={consent} onChange={setConsent} invalid={!!errors.fields.consent} />
        <div className="mt-[3px]">
          <Button type="submit" className={`w-full ${consent ? '' : '!bg-[#DDE4EE] !text-muted !opacity-100 !shadow-none'}`} disabled={!consent || pending} aria-describedby={consent ? undefined : 'can-dong-y'}>
            {pending ? 'Đang gửi…' : 'Đăng ký thi'}
          </Button>
          {!consent && (
            <p id="can-dong-y" className="mt-2.5 text-center text-[14.5px] text-muted">
              Bạn đánh dấu ô đồng ý trước để bấm được nút nhé.
            </p>
          )}
          <p className="mt-2 text-center text-[14.5px] text-muted">Ban tổ chức, cố vấn và người ra đề không dự thi.</p>
        </div>
      </form>
      {/* Cựu thành viên đã đăng nhập vẫn điền như khách, mời đăng nhập nữa thì quay vòng về đây. */}
      {!user?.alumni && (
        <p className="mt-3 text-balance text-center">
          Bạn là thành viên APC?{' '}
          <Link to={loginUrl(`/events/${event.slug}`)} className="font-extrabold text-apc-blue underline underline-offset-2">
            Đăng nhập, không cần điền
          </Link>
        </p>
      )}
    </>
  )
}
