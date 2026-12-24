import { type FormEvent, type ReactNode, useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'

import { Button } from '../../components/Button'
import { buttonClass } from '../../components/buttonClass'
import { ConfirmDialog } from '../../components/ConfirmDialog'
import { FanpageButton } from '../../components/FanpageButton'
import { Icon } from '../../components/Icon'
import { UmtojLink } from '../../components/UmtojLink'
import { useFormErrors } from '../../hooks/useFormErrors'
import { DOWNLOAD } from '../../hooks/usePrint'
import { useSite } from '../../hooks/useSite'
import { useToast } from '../../hooks/useToast'
import { useUnsaved } from '../../hooks/useUnsaved'
import { api, ApiError } from '../../lib/api'
import { calendarUrl } from '../../lib/calendar'
import { deadline, resultText } from '../../lib/contest'
import { safeHttpUrl } from '../../lib/content'
import { formatCode, formatDayMonth, formatTime } from '../../lib/format'
import { capitalize, weekday } from '../../lib/when'
import { copyText } from '../../lib/zalo'
import { cancellationOpen, type RegistrationLookupResult } from '../events/types'
import type { TicketViewProps } from '../lookup/TicketView'
import { MascotScreen } from '../recruitment/MascotScreen'
import { ContestFields } from './ContestFields'
import { contestErrors, facultyFields, toBody } from './contestForm'

type Contest = NonNullable<RegistrationLookupResult['contest']>
type Props = TicketViewProps & { contest: Contest }

const titleClass = 'text-balance font-display text-[32px] font-extrabold leading-[1.05] [overflow-wrap:anywhere]'
const shortName = (fullName: string | null) => (fullName ?? '').trim().split(/\s+/).slice(-2).join(' ')

/** Đăng ký dự thi của khách: vừa đăng ký xong, xem lại, sửa, đã hủy, có kết quả. */
export function ContestTicket(props: Props) {
  const { ticket, contest } = props
  const [view, setView] = useState<'done' | 'review' | 'edit'>(props.fresh ? 'done' : 'review')
  const screen = useRef<HTMLDivElement>(null)
  const first = useRef(true)
  // Đổi màn trong cùng trang: đưa tiêu điểm vào nội dung mới.
  useEffect(() => {
    if (first.current) {
      first.current = false
      return
    }
    screen.current?.focus({ preventScroll: true })
    window.scrollTo({ top: 0, behavior: 'instant' })
  }, [view])

  if (ticket.status === 'CANCELLED') return <Cancelled ticket={ticket} contest={contest} />
  return (
    <div ref={screen} tabIndex={-1} className="outline-none">
      {view === 'done' ? (
        <Done {...props} onReview={() => setView('review')} />
      ) : view === 'edit' ? (
        <Edit {...props} onBack={() => setView('review')} />
      ) : contest.result ? (
        <Result {...props} result={contest.result} />
      ) : (
        <Review {...props} onEdit={() => setView('edit')} />
      )}
    </div>
  )
}

/** Vòng sắp tới của bạn ấy: qua sơ loại rồi thì là chung kết. */
function nextRound({ contest, ticket: { event } }: Pick<Props, 'contest' | 'ticket'>) {
  const { qualifierStartAt, qualifierEndAt } = contest
  if (qualifierStartAt && new Date(qualifierEndAt ?? qualifierStartAt) > new Date()) return { title: 'Sơ loại online', startAt: qualifierStartAt, endAt: qualifierEndAt ?? qualifierStartAt, place: 'trên UMTOJ' }
  return { title: 'Chung kết', startAt: event.startAt, endAt: event.endAt, place: event.location ?? 'tại trường' }
}

function Done({ ticket, contest, credentials, onReview }: Props & { onReview: () => void }) {
  const { umtojUrl } = useSite().site.settings
  const [copied, setCopied] = useState<boolean | null>(null)
  const round = nextRound({ contest, ticket })
  const code = formatCode(credentials.code)
  return (
    <>
      <div className="-mx-4 -mt-1 grid justify-items-center rounded-b-[24px] bg-apc-gold-pale pt-5 sm:mx-0 sm:mt-0 sm:rounded-[24px]">
        <img src="/assets/mascot/nang_ve.webp" alt="" width={406} height={420} className="h-[216px] w-auto" />
      </div>
      <div className="text-center">
        <h1 className={`${titleClass} mt-5`}>Tụi mình đã nhận đăng ký của bạn!</h1>
        <p className="mt-2 text-balance font-bold">
          {shortName(ticket.guestFullName)} đã có tên trong danh sách {round.title === 'Chung kết' ? 'thi' : 'vòng sơ loại'} ngày {formatDayMonth(round.startAt)}.
        </p>
      </div>
      <div className="mt-4 rounded-[18px] bg-ink px-4 pb-4 pt-3 text-center text-paper">
        <p className="text-[15px] text-apc-blue-pale">Mã đăng ký</p>
        <p className="select-all whitespace-nowrap font-display text-[28px] font-extrabold leading-tight">{code}</p>
        <Button type="button" variant="light" className="mt-1.5 !min-h-11 !px-4 !text-[15.5px] !shadow-none" onClick={() => void copyText(code).then(setCopied)}>
          <Icon name={copied ? 'check' : 'content_copy'} className="text-[20px]" />
          <span aria-live="polite">{copied ? 'Đã chép' : 'Chép mã'}</span>
        </Button>
        {copied === false && (
          <p role="alert" className="mt-2 text-[14.5px] text-apc-gold-soft">
            Máy chưa cho chép tự động, bạn giữ vào mã để chép giúp tụi mình nhé.
          </p>
        )}
      </div>
      <p className="mb-4 mt-3 text-balance text-center">Bạn lưu mã này để xem lại, sửa hoặc hủy đăng ký tại mục Xem lại đơn, vé nhé.</p>
      <div className="grid gap-3">
        <UmtojLink className={buttonClass('primary', 'w-full')} external={<span className="sr-only"> (mở tab mới)</span>}>
          <Icon name={umtojUrl ? 'open_in_new' : 'terminal'} className="text-[20px]" />
          Vào UMTOJ làm thử
        </UmtojLink>
        <a href={calendarUrl({ title: `${ticket.event.title}: ${round.title.toLowerCase()}`, startAt: round.startAt, endAt: round.endAt, place: round.title === 'Chung kết' ? ticket.event.location : umtojUrl || 'Online trên UMTOJ' })} target="_blank" rel="noopener noreferrer" className={buttonClass('outline', 'w-full')}>
          <Icon name="event_available" className="text-[20px]" />
          Thêm vào lịch
          <span className="sr-only"> (mở tab mới)</span>
        </a>
        <Button type="button" variant="text" onClick={onReview}>
          Xem lại đăng ký
        </Button>
      </div>
    </>
  )
}

function Head({ ticket, code, children }: { ticket: RegistrationLookupResult; code: string; children: ReactNode }) {
  return (
    <>
      <p className="font-code text-[15px] font-semibold text-muted">{formatCode(code)}</p>
      <h1 className={titleClass}>{ticket.guestFullName}</h1>
      {children}
    </>
  )
}

const cardClass = 'mb-2 mt-3 flex min-h-[70px] items-center gap-3.5 rounded-[18px] px-[18px] py-2 leading-[1.4]'

function Facts({ contest }: { contest: Contest }) {
  const rows = [
    ['MSSV', contest.studentId],
    ['Khóa, khoa', [contest.cohort, contest.faculty].filter(Boolean).join(', ')],
    ['Zalo', contest.phoneNumber?.replace(/^(\d{4})(\d{3})(\d{3})$/, '$1 $2 $3')],
  ]
  return (
    <dl>
      {rows.map(([label, value]) =>
        value ? (
          <div key={label} className="flex justify-between gap-4 border-b border-[#D5DDE8] py-[9px]">
            <dt className="font-semibold text-muted">{label}</dt>
            <dd className="text-right font-extrabold [overflow-wrap:anywhere]">{value}</dd>
          </div>
        ) : null,
      )}
    </dl>
  )
}

function Review({ ticket, contest, credentials, fanpage, onChange, onReload, onEdit }: Props & { onEdit: () => void }) {
  const [asking, setAsking] = useState(false)
  const { event } = ticket
  const round = nextRound({ contest, ticket })
  const open = cancellationOpen(ticket)
  const over = event.status !== 'PUBLISHED' || contest.resultsOut || new Date(event.endAt) < new Date()
  const until = !event.postponedAt && event.registrationClosesAt && deadline(event.registrationClosesAt)
  const groupUrl = safeHttpUrl(event.groupUrl)
  return (
    <>
      <Head ticket={ticket} code={credentials.code}>
        {event.postponedAt ? (
          <p className={`${cardClass} bg-apc-gold font-extrabold`}>
            <Icon name="schedule" />
            Cuộc thi đang tạm hoãn. Đăng ký của bạn vẫn được giữ, có ngày mới tụi mình sẽ báo nhé.
          </p>
        ) : over ? (
          <p className={`${cardClass} bg-apc-blue text-paper`}>
            <Icon name="hourglass_top" className="text-[30px] text-apc-gold-soft" />
            <span>
              <b className="block font-extrabold">Cuộc thi đã xong</b>
              {contest.resultsOut ? 'Kết quả đã có trên trang cuộc thi. Tụi mình chưa có điểm thi nào của bạn.' : 'Khi có kết quả, điểm của bạn sẽ hiện ở đây.'}
            </span>
          </p>
        ) : (
          <p className={`${cardClass} bg-apc-blue text-paper`}>
            <span className="whitespace-nowrap font-display text-[37px] font-extrabold leading-none">
              {formatDayMonth(round.startAt).slice(0, 2)}
              <span className="text-[22px]">/{formatDayMonth(round.startAt).slice(3)}</span>
            </span>
            <span>
              <b className="block font-extrabold">{round.title}</b>
              {capitalize(weekday(round.startAt))}, {round.title === 'Chung kết' ? `${formatTime(round.startAt)}, ` : ''}
              {round.place}
            </span>
          </p>
        )}
      </Head>
      <Facts contest={contest} />
      {!over && (
        <div className="mb-[18px] mt-3 flex gap-2.5 rounded-[14px] bg-apc-gold-pale px-3.5 py-2.5 leading-normal">
          <Icon name="terminal" className="mt-0.5 text-[#6B4700]" />
          <p className="min-w-0 [overflow-wrap:anywhere]">
            <b className="block font-extrabold">Tài khoản UMTOJ: {contest.judgeAccount ?? 'đang chờ cấp'}</b>
            {contest.judgeAccount ? (
              <UmtojLink className="font-extrabold text-apc-blue underline underline-offset-2" external={<span className="sr-only"> (mở tab mới)</span>}>
                Vào UMTOJ làm thử
              </UmtojLink>
            ) : (
              'Tụi mình sẽ nhắn cho bạn qua Zalo trước ngày thi.'
            )}
          </p>
        </div>
      )}
      <div className="mt-4 grid gap-3">
        {groupUrl && (
          <a href={groupUrl} target="_blank" rel="noopener noreferrer" className={buttonClass('blue', 'w-full')}>
            <Icon name="group" />
            Vào nhóm Zalo của cuộc thi
          </a>
        )}
        {open ? (
          <>
            <Button type="button" className="w-full" onClick={onEdit}>
              <Icon name="edit" className="text-[20px]" />
              Sửa
            </Button>
            {until && <p className="text-center text-[14.5px] text-muted">Bạn sửa được tới {until.replace('hết ngày', 'hết')}</p>}
            <Button type="button" variant="danger" className="mt-3 w-full" onClick={() => setAsking(true)}>
              <Icon name="person_remove" className="text-[20px]" />
              Hủy đăng ký
            </Button>
          </>
        ) : (
          <>
            <FanpageButton href={fanpage} />
            {!over && <p className="text-balance text-center text-[14.5px] text-muted">Đã hết hạn tự sửa hoặc hủy. Nếu cần đổi, bạn nhắn fanpage giúp tụi mình nhé.</p>}
          </>
        )}
      </div>
      <ConfirmDialog
        keep
        open={asking}
        reason="none"
        title="Bạn muốn hủy đăng ký?"
        description={`Khi bạn hủy, tên bạn sẽ không còn trong danh sách ${contest.qualifierStartAt ? 'sơ loại' : 'thi'}. ${event.postponedAt ? 'Nếu muốn thi lại, bạn đợi có ngày mới rồi đăng ký nhé.' : `Nếu muốn thi lại, bạn vẫn có thể đăng ký mới${until ? ` trước ${until}` : ''}.`}`}
        cancelLabel="Giữ đăng ký"
        confirmLabel="Hủy đăng ký"
        confirmIcon="person_remove"
        onConfirm={async () => onChange(await api<RegistrationLookupResult>('/public/event-registrations/cancel', { body: credentials }))}
        onClose={() => setAsking(false)}
        onReload={onReload}
      />
    </>
  )
}

function Edit({ ticket, contest, credentials, onChange, onBack }: Props & { onBack: () => void }) {
  const toast = useToast()
  const errors = useFormErrors()
  const [start] = useState(() => ({
    fullName: ticket.guestFullName ?? '',
    studentId: contest.studentId ?? '',
    cohort: contest.cohort ?? '',
    ...facultyFields(contest.faculty),
    email: '',
    phoneNumber: contest.phoneNumber ?? '',
    judgeAccount: contest.judgeAccount ?? '',
  }))
  const [values, setValues] = useState(start)
  const [pending, setPending] = useState(false)
  useUnsaved(!pending && values !== start)

  async function submit(submitted: FormEvent) {
    submitted.preventDefault()
    if (pending) return
    const wrong = contestErrors(values, false)
    if (Object.keys(wrong).length > 0) return errors.reject(wrong)
    setPending(true)
    errors.reset()
    try {
      onChange(await api<RegistrationLookupResult>('/public/event-registrations/update', { body: { ...toBody(values), ...credentials } }))
      toast('Đã lưu thông tin đăng ký')
      onBack()
    } catch (caught) {
      setPending(false)
      errors.fail(caught, 'Tụi mình chưa lưu được, bạn thử lại giúp nhé.')
    }
  }

  return (
    <>
      <button type="button" onClick={onBack} disabled={pending} className="mb-2 inline-flex min-h-11 items-center gap-1.5 font-extrabold text-apc-blue hover:underline">
        <Icon name="arrow_back" className="text-[20px]" />
        Đăng ký của mình
      </button>
      <h1 className={`${titleClass} mb-4`}>Sửa thông tin đăng ký</h1>
      {errors.message && Object.keys(errors.fields).length === 0 && (
        <p role="alert" className="mb-4 rounded-xl bg-apc-red-pale px-3.5 py-3 font-bold text-apc-red-deep">
          {errors.message}
        </p>
      )}
      <form {...errors.form} noValidate aria-busy={pending} className="grid gap-[15px]" onSubmit={(submitted) => void submit(submitted)}>
        <ContestFields values={values} onChange={setValues} fields={errors.fields} onEdited={errors.edited} />
        <div className="mt-2 flex gap-2.5">
          <Button type="button" variant="outline" className="!px-5" disabled={pending} onClick={onBack}>
            Quay lại
          </Button>
          <Button type="submit" className="flex-1" disabled={pending}>
            {pending ? 'Đang lưu…' : 'Lưu'}
          </Button>
        </div>
      </form>
    </>
  )
}

function Cancelled({ ticket: { event }, contest }: Pick<Props, 'ticket' | 'contest'>) {
  const now = new Date()
  const open = event.status === 'PUBLISHED' && !event.postponedAt && new Date(event.endAt) > now && (!event.registrationClosesAt || new Date(event.registrationClosesAt) > now)
  return (
    <MascotScreen
      inner
      image="song_vay"
      width={316}
      height={420}
      imageClass="mb-3 h-[226px]"
      title="Bạn đã hủy đăng ký"
      text={`Tên bạn không còn trong danh sách ${contest.qualifierStartAt ? 'sơ loại' : 'thi'} nữa.${open ? ` Nếu đổi ý, bạn vẫn có thể đăng ký lại${event.registrationClosesAt ? ` cho tới ${deadline(event.registrationClosesAt)}` : ''}.` : ' Hẹn gặp bạn ở cuộc thi sau nhé.'}`}
    >
      <Link to={open ? `/events/${event.slug}/register` : '/events'} className={buttonClass('primary', 'mt-5 w-full')}>
        {open ? 'Đăng ký lại' : 'Xem sự kiện khác'}
      </Link>
    </MascotScreen>
  )
}

function Result({ ticket, contest, credentials, onChange, result }: Props & { result: NonNullable<Contest['result']> }) {
  const [pending, setPending] = useState(false)
  const [problem, setProblem] = useState('')

  async function setPublicName(publicName: boolean) {
    setPending(true)
    setProblem('')
    try {
      await api('/public/event-registrations/public-name', { body: { ...credentials, publicName } })
      onChange({ ...ticket, contest: { ...contest, publicName } })
    } catch (caught) {
      setProblem(caught instanceof ApiError ? caught.message : 'Tụi mình chưa đổi được, bạn thử lại nhé.')
    } finally {
      setPending(false)
    }
  }

  return (
    <>
      <Head ticket={ticket} code={credentials.code}>
        <p className={`${cardClass} bg-apc-gold`}>
          <b className="font-display text-[37px] font-extrabold leading-none">{result.points}</b>
          <span>
            <b className="block font-extrabold">{result.qualifier && result.final ? 'Tổng điểm hai vòng' : 'Điểm của bạn'}</b>
            {resultText(result)}
          </span>
        </p>
      </Head>
      <Facts contest={contest} />
      {contest.publicName !== null && (
        <label className="mt-2 flex min-h-11 cursor-pointer items-center gap-[11px] font-bold leading-[1.45]">
          <input type="checkbox" checked={contest.publicName} disabled={pending} onChange={(event) => void setPublicName(event.target.checked)} className="h-6 w-6 shrink-0 accent-apc-blue" />
          <span>Cho hiện tên và khóa của mình ở trang cuộc thi (tùy bạn)</span>
        </label>
      )}
      {problem && (
        <p role="alert" className="mt-2 font-bold text-apc-red-deep">
          {problem}
        </p>
      )}
      <div className="mt-4 grid gap-3">
        {ticket.certificateCode && (
          <Link to={`/certificates/${ticket.certificateCode}`} state={{ ...credentials, ...DOWNLOAD }} className={buttonClass('primary', 'w-full')}>
            <Icon name="download" />
            Tải giấy
          </Link>
        )}
        <Link to={`/contests/${ticket.event.slug}`} className={buttonClass(ticket.certificateCode ? 'text' : 'primary', 'w-full')}>
          Xem kết quả cuộc thi
        </Link>
      </div>
    </>
  )
}
