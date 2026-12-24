import { type ReactNode, useState } from 'react'
import { Link } from 'react-router-dom'

import { Button } from '../../components/Button'
import { buttonClass } from '../../components/buttonClass'
import { ConfirmDialog } from '../../components/ConfirmDialog'
import { DateBlock } from '../../components/DateBlock'
import { FanpageButton } from '../../components/FanpageButton'
import { Icon } from '../../components/Icon'
import { PersonAvatar } from '../../components/PersonAvatar'
import { StickyAction } from '../../components/StickyAction'
import { useToast } from '../../hooks/useToast'
import { shortDate } from '../../layouts/siteData'
import { api, ApiError } from '../../lib/api'
import { calendarUrl } from '../../lib/calendar'
import { safeHttpUrl } from '../../lib/content'
import { formatCode, formatTime } from '../../lib/format'
import { ahead, capitalize, formatDay, weekday } from '../../lib/when'
import { copyText } from '../../lib/zalo'
import { departmentLabel } from '../portal/feed/text'
import { applicationState, type ApplicationState, mapUrl } from './states'
import type { ApplicationResult, Credentials } from './types'

type Interview = NonNullable<ApplicationResult['interview']>

const TITLES: Record<ApplicationState, string> = {
  reading: 'Tụi mình đang đọc đơn của bạn',
  invited: 'Hẹn gặp bạn nhé',
  interview: 'Hẹn gặp bạn nhé',
  interviewed: 'Đã phỏng vấn, đang chờ kết quả',
  waitlisted: 'Bạn đang ở danh sách dự bị',
  accepted: 'Chúc mừng bạn đã đậu!',
  joined: 'Chào mừng bạn đến với APC',
  declined: 'Tụi mình đã ghi nhận phản hồi',
  expired: 'Tiếc quá, đã qua hạn trả lời rồi',
  rejected: 'Lần này tụi mình chưa thể nhận bạn vào APC',
  withdrawn: 'Bạn đã rút đơn rồi',
}

const STEPS = ['Đã nhận', 'Đang đọc', 'Phỏng vấn', 'Kết quả']
const STEP_OF: Partial<Record<ApplicationState, number>> = { reading: 1, invited: 2, interview: 2, interviewed: 3, waitlisted: 3, accepted: 3 }

const titleClass = 'text-balance font-display text-[33px] font-extrabold leading-[1.05]'

function EventsLink({ variant = 'primary' }: { variant?: 'primary' | 'outline' }) {
  return (
    <Link to="/events" className={buttonClass(variant, 'w-full')}>
      <Icon name="event" />
      Xem sự kiện sắp tới
    </Link>
  )
}

function Steps({ current }: { current: number }) {
  return (
    <ol aria-label="Các bước của đơn" className="mb-[18px] mt-3.5 grid grid-cols-4 gap-[5px]">
      {STEPS.map((step, index) => (
        <li key={step} aria-current={index === current ? 'step' : undefined} className={`text-center text-[14px] ${index === current ? 'font-extrabold' : index < current ? 'font-semibold' : 'font-semibold text-muted'}`}>
          <span aria-hidden className={`mb-1.5 block h-2 rounded-full ${index === current ? 'bg-apc-gold' : index < current ? 'bg-apc-blue' : 'bg-[#DDE4EE]'}`} />
          {step}
        </li>
      ))}
    </ol>
  )
}

function Mascot({ file, className }: { file: string; className: string }) {
  return <img src={`/assets/mascot/${file}.webp`} alt="" width={300} height={320} className={`mx-auto w-auto ${className}`} />
}

/** Màn chờ: Nắng cầm bóng, một ô vàng nhạt nói mốc cần nhớ, rồi rủ xem sự kiện. */
function Waiting({ label, big, children }: { label: string; big?: string | undefined; children: ReactNode }) {
  return (
    <>
      <Mascot file="nang_hoi" className="h-[150px]" />
      <div className="mb-4 mt-3 rounded-[18px] bg-apc-gold-pale px-4 py-3.5">
        <p className={big ? 'font-bold' : 'mb-1 font-display text-[21px] font-bold leading-tight'}>{label}</p>
        {big && <p className="font-display text-[44px] font-extrabold leading-[1.05]">{big}</p>}
        <p>{children}</p>
      </div>
      <EventsLink />
    </>
  )
}

function InterviewCard({ interview }: { interview: Interview }) {
  const place = interview.mode === 'ONLINE' ? 'online' : (interview.location?.split(',')[0] ?? 'gặp trực tiếp')
  const people = interview.interviewers.map((person) => person.name).join(' và ')
  return (
    <div className="mb-[18px] rounded-[20px] bg-ink p-[18px] text-paper">
      <div className="flex items-center gap-[15px]">
        <DateBlock value={interview.startAt} />
        <p>
          <span className="block font-display text-[30px] font-extrabold leading-[1.05]">{formatTime(interview.startAt)}</span>
          <span className="text-apc-blue-pale">
            {capitalize(weekday(interview.startAt))}, {place}
          </span>
        </p>
      </div>
      <div className="mt-4 flex items-center gap-2.5 border-t border-paper/20 pt-3.5 leading-[1.35]">
        <span className="flex shrink-0">
          {interview.interviewers.map((person, index) => (
            <PersonAvatar key={person.name} name={person.name} src={person.photoUrl} size={40} className={index > 0 ? '-ml-2.5' : ''} />
          ))}
        </span>
        <p>
          {people && (
            <>
              {people},<br />
            </>
          )}
          {people ? 'chừng' : 'Chừng'} 15 tới 30 phút
        </p>
      </div>
    </div>
  )
}

/** Những thứ tụi mình nhắn sau khi bạn nhận lời. */
function AfterReply({ title, portalNote = '', firstMeetingAt }: { title: string; portalNote?: string; firstMeetingAt: string | null }) {
  const items = [
    { icon: 'key', text: `Mật khẩu tạm để vào Portal${portalNote}` },
    { icon: 'forum', text: 'Link nhóm Zalo của ban' },
    { icon: 'event', text: firstMeetingAt ? `Buổi đầu: ${formatTime(firstMeetingAt)} ${formatDay(firstMeetingAt)}` : 'Ngày giờ của buổi đầu' },
  ]
  return (
    <>
      <p className="mb-2.5 text-balance font-display text-[20px] font-bold leading-[1.15]">{title}</p>
      <ul className="grid gap-2.5 font-bold">
        {items.map((item) => (
          <li key={item.icon} className="flex items-center gap-2.5">
            <Icon name={item.icon} className="text-[22px] text-apc-blue" />
            {item.text}
          </li>
        ))}
      </ul>
    </>
  )
}

type Props = {
  app: ApplicationResult
  credentials: Credentials
  fanpage: string | undefined
  onChange: (app: ApplicationResult) => void
  /** đơn đã đổi ở nơi khác: tra lại bằng chính mã đang xem */
  onReload: () => void
}

/** Theo dõi đơn vào CLB: mỗi trạng thái một màn, một việc chính để bấm. */
export function ApplicationStatusView({ app, credentials, fanpage, onChange, onReload }: Props) {
  const [withdrawing, setWithdrawing] = useState(false)
  const state = applicationState(app)
  const name = app.applicantName.trim().split(/\s+/).at(-1)
  const step = STEP_OF[state]
  const [resultsBy, firstMeetingAt] = [ahead(app.resultsBy), ahead(app.firstMeetingAt)]

  if (state === 'rejected') return <Rejected fanpage={fanpage} />
  if (state === 'withdrawn') return <Withdrawn app={app} fanpage={fanpage} />

  return (
    <>
      <p className="font-code text-[14px] font-bold text-muted">đơn {formatCode(app.profileCode)}</p>
      {state === 'accepted' ? (
        <div className="mt-2 rounded-3xl bg-apc-blue px-[18px] pb-3.5 pt-2.5 text-center text-paper">
          <Mascot file="lua_the" className="h-[120px]" />
          <h1 className={`${titleClass} mx-auto mt-1 max-w-[9em]`}>{TITLES.accepted}</h1>
          <p className="mt-0.5 text-[17px]">
            {app.departmentName ? departmentLabel(app.departmentName) : 'Tụi mình'} đang chờ {name}.
          </p>
        </div>
      ) : (
        <h1 className={`${titleClass} mt-1 max-w-[12em]`}>{TITLES[state]}</h1>
      )}
      {step !== undefined && <Steps current={step} />}

      {state === 'reading' && (
        <Waiting label={resultsBy ? 'Kết quả có chậm nhất' : 'Tụi mình sẽ nhắn Zalo cho bạn'} big={resultsBy ? shortDate(resultsBy) : undefined}>
          {resultsBy ? 'Trước đó, tụi mình sẽ nhắn Zalo để hẹn nói chuyện với bạn.' : 'Đọc xong đơn, tụi mình sẽ hẹn nói chuyện với bạn.'}
        </Waiting>
      )}
      {state === 'invited' && <Waiting label="Bạn đã qua vòng đơn">Tụi mình đang xếp giờ và sẽ nhắn Zalo giờ hẹn cho bạn. Buổi nói chuyện chừng 15 tới 30 phút thôi.</Waiting>}
      {state === 'interview' && app.interview && <InterviewActions app={app} interview={app.interview} fanpage={fanpage} />}
      {state === 'interviewed' && (
        <Waiting label={resultsBy ? 'Kết quả có chậm nhất' : 'Tụi mình sẽ nhắn Zalo khi có kết quả'} big={resultsBy ? shortDate(resultsBy) : undefined}>
          Cảm ơn {name} đã nói chuyện với tụi mình.
        </Waiting>
      )}
      {state === 'waitlisted' && <Waiting label="Chưa có chỗ trống">Khi có chỗ trống, tụi mình sẽ nhắn Zalo cho bạn ngay. Nếu được mời, bạn có thể trả lời trực tiếp tại đây.</Waiting>}
      {state === 'accepted' && <Offer app={app} credentials={credentials} onChange={onChange} onReload={onReload} />}
      {state === 'joined' && (
        <>
          <div className="my-4 rounded-[18px] bg-apc-blue-pale p-4">
            <AfterReply title="Cảm ơn bạn đã nhận lời, tụi mình sẽ nhắn bạn:" portalNote=" (gửi qua Zalo)" firstMeetingAt={firstMeetingAt} />
          </div>
          <FanpageButton href={fanpage} />
        </>
      )}
      {(state === 'declined' || state === 'expired') && (
        <>
          <Mascot file={state === 'declined' ? 'song_vay' : 'nang_gio'} className="my-4 h-[195px]" />
          <p className="mb-[18px]">
            {state === 'declined'
              ? 'Tụi mình đã ghi nhận bạn không tham gia. Nếu đổi ý, bạn cứ nhắn fanpage cho tụi mình.'
              : `Hạn trả lời là ${formatDay(app.replyDueAt!)}. Nếu bạn vẫn muốn tham gia, bạn nhắn CLB để tụi mình kiểm tra xem còn chỗ không.`}
          </p>
          <FanpageButton href={fanpage} variant="primary" />
        </>
      )}

      {app.canWithdraw && (
        <>
          <p className="mt-2 text-center">
            <Button type="button" variant="text" onClick={() => setWithdrawing(true)}>
              Rút đơn
            </Button>
          </p>
          <ConfirmDialog
            keep
            open={withdrawing}
            reason="none"
            title="Bạn muốn rút đơn?"
            description={`Khi bạn rút đơn, tụi mình sẽ dừng xét đơn này. ${
              app.roundOpen
                ? `Nếu đổi ý, bạn sẽ cần nộp một đơn mới trước khi đợt tuyển đóng vào ngày ${shortDate(app.roundClosesAt)}.`
                : 'Đợt này đã đóng nên nếu đổi ý, bạn sẽ cần chờ đợt sau.'
            }`}
            cancelLabel="Giữ đơn lại"
            confirmLabel="Rút đơn"
            confirmIcon="logout"
            onConfirm={async () => onChange(await api<ApplicationResult>('/public/applications/withdraw', { body: credentials }))}
            onClose={() => setWithdrawing(false)}
            onReload={onReload}
          />
        </>
      )}
    </>
  )
}

/** Có giờ hẹn: vào link hoặc xem đường, thêm lịch, xin đổi giờ. */
function InterviewActions({ app, interview, fanpage }: { app: ApplicationResult; interview: Interview; fanpage: string | undefined }) {
  const toast = useToast()
  const online = interview.mode === 'ONLINE'
  const link = safeHttpUrl(interview.onlineUrl)

  // Web không tự nhận lời xin đổi giờ: chép sẵn tin rồi mở fanpage để hai bên thống nhất giờ khác.
  async function copyRequest() {
    const text = `Chào APC, mình là ${app.applicantName}, mã đơn ${formatCode(app.profileCode)}. Mình có hẹn phỏng vấn lúc ${formatTime(interview.startAt)} ${formatDay(interview.startAt)} nhưng bận giờ đó. Các bạn đổi giúp mình sang giờ khác được không?`
    toast((await copyText(text)) ? 'Đã chép sẵn tin nhắn, bạn dán vào khung chat nhé' : 'Bạn nhắn tụi mình tên, mã đơn và giờ bạn rảnh nhé')
  }

  return (
    <>
      <InterviewCard interview={interview} />
      {!online && interview.location?.includes(',') && (
        <p className="-mt-1 mb-4 flex items-center gap-2 font-bold">
          <Icon name="location_on" className="text-[22px] text-apc-blue" />
          {interview.location}
        </p>
      )}
      <div className="grid gap-3">
        {online && link && (
          <a href={link} target="_blank" rel="noopener noreferrer" className={buttonClass('primary', 'w-full')}>
            <Icon name="videocam" />
            Mở link phỏng vấn
          </a>
        )}
        {online && !link && <p className="text-center font-bold">Tụi mình sẽ nhắn link phỏng vấn cho bạn trước giờ hẹn.</p>}
        {!online && interview.location && (
          <a href={mapUrl(interview.location)} target="_blank" rel="noopener noreferrer" className={buttonClass('primary', 'w-full')}>
            <Icon name="directions" />
            Chỉ đường
          </a>
        )}
        <a
          href={calendarUrl({ title: 'Phỏng vấn vào APC', startAt: interview.startAt, endAt: interview.endAt, place: online ? link : interview.location })}
          target="_blank"
          rel="noopener noreferrer"
          className={buttonClass('outline', 'w-full')}
        >
          <Icon name="event_available" />
          Thêm vào lịch
        </a>
        <FanpageButton href={fanpage} label="Xin đổi giờ" onClick={() => void copyRequest()} />
        {fanpage && <p className="text-balance text-center text-[14.5px] text-muted">Khi bạn bấm Xin đổi giờ, tụi mình chép sẵn tin nhắn, bạn dán vào khung chat của fanpage rồi gửi nhé.</p>}
      </div>
    </>
  )
}

/** Lời mời đang chờ trả lời. */
function Offer({ app, credentials, onChange, onReload }: Omit<Props, 'fanpage'>) {
  const [declining, setDeclining] = useState(false)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const reply = async (answer: 'JOIN' | 'DECLINE') => onChange(await api<ApplicationResult>('/public/applications/reply', { body: { ...credentials, reply: answer } }))

  async function join() {
    setPending(true)
    setError(null)
    try {
      await reply('JOIN')
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : 'Tụi mình chưa ghi được câu trả lời, bạn thử lại nhé.')
      setPending(false)
      // 409: đơn vừa đổi ở nơi khác (hết hạn, đã trả lời), tra lại để hiện đúng màn.
      if (caught instanceof ApiError && caught.status === 409) onReload()
    }
  }

  return (
    <>
      <p className="mb-3.5 text-center font-extrabold">Bạn trả lời tụi mình {app.replyDueAt ? `chậm nhất ${formatDay(app.replyDueAt)}` : 'sớm'} nhé.</p>
      <div className="mb-5 rounded-2xl bg-soft px-4 py-3.5">
        <AfterReply title="Sau khi bạn trả lời, tụi mình sẽ nhắn bạn:" firstMeetingAt={ahead(app.firstMeetingAt)} />
      </div>
      <StickyAction>
        <div className="grid w-full gap-3 pb-1">
          {error && (
            <p role="alert" className="rounded-xl bg-apc-red-pale px-4 py-3 font-bold text-apc-red-deep">
              {error}
            </p>
          )}
          <Button type="button" onClick={() => void join()} disabled={pending}>
            {pending ? 'Đang ghi câu trả lời…' : 'Mình tham gia'}
          </Button>
          <Button type="button" variant="outline" onClick={() => setDeclining(true)} disabled={pending}>
            Mình không tham gia được
          </Button>
        </div>
      </StickyAction>
      <ConfirmDialog
        keep
        open={declining}
        reason="none"
        title="Bạn muốn từ chối lời mời?"
        description="Tụi mình sẽ mời bạn khác vào chỗ này. Nếu đổi ý, bạn cứ nhắn qua fanpage cho tụi mình."
        cancelLabel="Để mình nghĩ thêm"
        confirmLabel="Mình không tham gia"
        onConfirm={() => reply('DECLINE')}
        onClose={() => setDeclining(false)}
        onReload={onReload}
      />
    </>
  )
}

function Rejected({ fanpage }: { fanpage: string | undefined }) {
  return (
    <div className="text-center">
      <Mascot file="song_omvai" className="h-[200px]" />
      <h1 className={`${titleClass} mt-4`}>{TITLES.rejected}</h1>
      <p className="mb-5 mt-2">Cảm ơn bạn đã chia sẻ với tụi mình. Các sự kiện của APC vẫn mở, và đợt sau bạn cứ thoải mái nộp đơn lại nhé.</p>
      <div className="grid gap-3">
        <Link to="/events" className={buttonClass('primary', 'w-full')}>
          Xem sự kiện mở cho mọi người
        </Link>
        <FanpageButton href={fanpage} />
      </div>
    </div>
  )
}

function Withdrawn({ app, fanpage }: { app: ApplicationResult; fanpage: string | undefined }) {
  return (
    <div className="pt-6 text-center">
      <Mascot file="song_vay" className="h-[220px]" />
      <h1 className={`${titleClass} mt-4`}>{TITLES.withdrawn}</h1>
      <p className="mb-5 mt-2">
        {app.roundOpen
          ? `Đợt này vẫn mở tới ${shortDate(app.roundClosesAt)}. Nếu đổi ý, bạn cứ nộp đơn lại, tụi mình vẫn chờ bạn.`
          : 'Đợt này đã đóng rồi. Đợt sau bạn cứ thoải mái nộp đơn lại nhé.'}
      </p>
      <div className="grid gap-3">
        {app.roundOpen && (
          <Link to={`/recruitment/${app.roundSlug}/apply`} className={buttonClass('primary', 'w-full')}>
            Nộp đơn lại
          </Link>
        )}
        <EventsLink variant={app.roundOpen ? 'outline' : 'primary'} />
      </div>
      {fanpage && (
        <p className="mt-5 text-[14.5px] text-muted">
          Nếu bạn muốn xóa toàn bộ thông tin, bạn có thể{' '}
          <a href={fanpage} target="_blank" rel="noopener noreferrer" className="whitespace-nowrap font-extrabold text-apc-blue underline underline-offset-2">
            nhắn CLB
          </a>
          .
        </p>
      )}
    </div>
  )
}
