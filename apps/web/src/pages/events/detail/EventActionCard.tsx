import { type ReactNode, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'

import { Button } from '../../../components/Button'
import { buttonClass } from '../../../components/buttonClass'
import { ConfirmDialog } from '../../../components/ConfirmDialog'
import { FanpageButton } from '../../../components/FanpageButton'
import { Icon } from '../../../components/Icon'
import { SeatBar } from '../../../components/SeatBar'
import { StickyAction } from '../../../components/StickyAction'
import { useAuth } from '../../../hooks/useAuth'
import { useApi } from '../../../hooks/useApi'
import { useToast } from '../../../hooks/useToast'
import { api, ApiError } from '../../../lib/api'
import { guardRedirect } from '../../../lib/auth'
import { calendarUrl } from '../../../lib/calendar'
import { formatDate, formatTime, isDateOnly, vnParts, weekdayName } from '../../../lib/format'
import { loginUrl } from '../../../lib/returnTo'
import { capitalize, formatDay } from '../../../lib/when'
import { shortName } from '../../portal/feed/text'
import type { PortalEventDetail } from '../../portal/events/types'
import { timeLeft } from '../text'
import { type EventDetail, guestState } from '../types'

const TONES = {
  white: { box: 'bg-paper text-ink', icon: '' },
  red: { box: 'bg-apc-red text-paper', icon: 'bg-paper text-apc-red' },
  pale: { box: 'bg-apc-red-pale text-ink', icon: 'bg-paper text-apc-red-deep' },
}
const BLUE_ICON = 'bg-apc-blue-pale text-apc-blue'
const GOLD_ICON = 'bg-apc-gold-pale text-[#6B4700]'
const GREY_ICON = 'bg-soft text-muted'

type PanelProps = { tone?: keyof typeof TONES; icon: string; iconClass?: string; title: string; children: ReactNode; action?: ReactNode }

/** Tình trạng của buổi và việc bạn làm được lúc này. */
function Panel({ tone = 'white', icon, iconClass, title, children, action }: PanelProps) {
  return (
    <div className={`mt-[18px] rounded-2xl p-[18px] ${TONES[tone].box}`}>
      <span aria-hidden className={`grid h-12 w-12 place-items-center rounded-[13px] max-sm:hidden ${iconClass ?? TONES[tone].icon}`}>
        <Icon name={icon} className="text-[26px]" />
      </span>
      <h2 className="text-balance font-display text-[25px] font-extrabold leading-[1.1] sm:mt-2.5">{title}</h2>
      <div className="mt-0.5 [overflow-wrap:anywhere]">{children}</div>
      {action && <div className="mt-4">{action}</div>}
    </div>
  )
}

const OtherEvents = () => (
  <Link to="/events" className={buttonClass('outline', 'w-full')}>
    <Icon name="event" />
    Xem buổi khác
  </Link>
)

type EventActionCardProps = {
  event: EventDetail
  fanpage: string | undefined
  /** tải lại số chỗ sau khi giữ, hủy, hoặc khi API báo buổi vừa đổi */
  onChanged: () => void
  /** quản trị xem trước: luôn hiện như khách thấy */
  preview?: boolean
}

/** Thẻ giờ, số chỗ và nút giữ chỗ. Thành viên đã đăng nhập giữ chỗ một chạm, khách thì sang biểu mẫu. */
export function EventActionCard({ event, fanpage, onChanged, preview = false }: EventActionCardProps) {
  const { user } = useAuth()
  const member = !preview && guardRedirect(user).action === 'allow' ? user : null
  // API của thành viên cho biết mình có chỗ chưa; lỗi thì vẫn bấm giữ chỗ được, API trả lời lúc đó.
  const mine = useApi<PortalEventDetail>(member ? `/portal/events/${event.id}` : null)
  const now = new Date()
  const state = guestState(member ? { ...event, allowGuestRegistration: true } : event, now)
  const seated = mine.data?.myRegistration?.status === 'REGISTERED'

  function changed() {
    mine.reload()
    onChanged()
  }

  function body() {
    switch (state) {
      case 'cancelled':
        return (
          <Panel tone="pale" icon="event_busy" title="Buổi này đã hủy" action={<OtherEvents />}>
            {event.cancelReason ? `${event.cancelReason.trim().replace(/\.$/, '')}. Tụi mình xin lỗi bạn nhiều.` : 'Buổi này không diễn ra nữa, tụi mình xin lỗi bạn nhiều.'}
          </Panel>
        )
      case 'past':
        return (
          <Panel
            icon="event_available"
            iconClass={GREY_ICON}
            title="Buổi này đã qua rồi"
            action={
              event.recapSlug ? (
                <Link to={`/news/${event.recapSlug}`} className={buttonClass('blue', 'w-full')}>
                  <Icon name="menu_book" />
                  Đọc tổng kết
                </Link>
              ) : (
                <OtherEvents />
              )
            }
          >
            {event.recapSlug ? 'Bạn xem lại ảnh và bài kể lại của tụi mình nhé.' : 'Hẹn gặp bạn ở một buổi khác nhé.'}
          </Panel>
        )
      case 'postponed':
        return (
          <Panel icon="event_repeat" iconClass={GOLD_ICON} title="Buổi này đang hoãn" action={seated ? <Link to={`/portal/events/${event.id}`} className={buttonClass('blue', 'w-full')}>Xem lại vé</Link> : <OtherEvents />}>
            {event.postponeReason && `${event.postponeReason.trim().replace(/\.$/, '')}. `}
            {seated ? 'Chỗ của bạn vẫn được giữ, khi có ngày mới tụi mình sẽ báo ngay.' : 'Khi có ngày mới, tụi mình sẽ nhận giữ chỗ lại nhé.'}
          </Panel>
        )
      case 'live':
        return <Live event={event} member={member !== null} />
    }
    if (seated) return <Seated event={event} registration={mine.data!} now={now} onChanged={changed} />
    switch (state) {
      case 'walk_in':
        return (
          <Panel
            icon="waving_hand"
            iconClass={GOLD_ICON}
            title="Mời bạn cứ đến"
            action={
              <a href={calendarUrl({ title: event.title, startAt: event.startAt, endAt: event.endAt, place: event.location })} target="_blank" rel="noopener noreferrer" className={buttonClass('outline', 'w-full')}>
                <Icon name="event_available" />
                Thêm vào lịch
                <span className="sr-only"> (mở tab mới)</span>
              </a>
            }
          >
            Buổi này không giới hạn chỗ, khi nào rảnh bạn cứ ghé tham gia cùng tụi mình.
          </Panel>
        )
      case 'members_only':
        // Cựu thành viên đã đăng nhập rồi, mời đăng nhập nữa thì quay vòng về đúng trang này.
        return !preview && user?.alumni ? (
          <Panel icon="lock" iconClass={BLUE_ICON} title="Buổi dành riêng cho APC" action={<OtherEvents />}>
            Buổi này dành cho các bạn đang sinh hoạt. Hẹn gặp bạn ở một buổi mở cho khách nhé.
          </Panel>
        ) : (
          <MembersOnly slug={event.slug} />
        )
      case 'not_open':
        return (
          <Panel icon="schedule" iconClass={BLUE_ICON} title="Chưa mở giữ chỗ" action={<OtherEvents />}>
            Tụi mình nhận giữ chỗ từ {formatTime(event.registrationOpensAt!)} {formatDay(event.registrationOpensAt!)}, bạn nhớ quay lại nhé.
          </Panel>
        )
      case 'closed':
        return (
          <Panel icon="hourglass_bottom" iconClass={GREY_ICON} title="Đã hết hạn giữ chỗ rồi" action={<FanpageButton href={fanpage} />}>
            Tụi mình nhận giữ chỗ tới {formatTime(event.registrationClosesAt!)} {formatDay(event.registrationClosesAt!)}. Nếu bạn vẫn muốn tham gia, bạn nhắn hỏi thử tụi mình nhé.
          </Panel>
        )
      case 'full':
        return (
          <Panel icon="group" iconClass={BLUE_ICON} title={`Đủ ${event.capacity} bạn rồi`} action={<OtherEvents />}>
            Khi có bạn hủy, tụi mình sẽ mở lại chỗ nên bạn ghé xem lại nhé.
            <progress aria-label="Số chỗ đã giữ" className="seat-bar mt-3" max={1} value={1} />
          </Panel>
        )
      case 'open':
        return member ? (
          <OneTap event={event} name={shortName(member.fullName)} waiting={mine.loading || mine.refreshing} onChanged={changed} />
        ) : (
          <GuestSeat event={event} />
        )
    }
  }

  return (
    <div className="rounded-[20px] bg-ink p-[18px] text-paper lg:p-[26px]">
      <When event={event} off={state === 'cancelled' || state === 'postponed'} />
      {body()}
    </div>
  )
}

function When({ event, off }: { event: EventDetail; off: boolean }) {
  const { day, month, year } = vnParts(event.startAt)
  const otherYear = year !== vnParts(new Date()).year
  const sameDay = formatDate(event.startAt) === formatDate(event.endAt)
  const place = event.location ?? (event.isOnline ? 'online' : 'chưa có địa điểm')
  const dateOnly = isDateOnly(event)
  return (
    <div className={`flex items-center gap-4 ${off ? 'opacity-70' : ''}`}>
      <span aria-hidden className="w-20 shrink-0 rounded-xl bg-apc-gold py-[9px] text-center text-ink">
        <b className="block font-display text-[42px] font-extrabold leading-[0.95]">{String(day).padStart(2, '0')}</b>
        <b className="block text-[15px]">Th{month}</b>
        {otherYear && <b className="block text-[15px]">{year}</b>}
      </span>
      <p className={`min-w-0 ${off ? 'line-through' : ''}`}>
        <b className="block font-display text-[21px] font-bold leading-[1.12] lg:text-[24px]">
          {weekdayName(event.startAt)}
          <span className="sr-only">
            {' '}
            {day}/{month}
            {otherYear && `/${year}`}
          </span>
          {!dateOnly && `, ${formatTime(event.startAt)}`}
        </b>
        <span className="text-apc-blue-pale [overflow-wrap:anywhere]">
          {[dateOnly ? '' : `đến ${formatTime(event.endAt)}`, sameDay ? '' : `${dateOnly ? 'đến ' : ''}${formatDay(event.endAt)}`].filter(Boolean).join(' ')}
          {dateOnly && sameDay ? capitalize(place) : `, ${place}`}
        </span>
      </p>
    </div>
  )
}

function Seats({ event }: { event: EventDetail }) {
  if (event.capacity === null) return null
  const left = Math.max(0, event.capacity - event.registeredCount)
  return (
    <>
      <p className="mb-1.5 mt-[18px] flex justify-between gap-3 font-extrabold lg:mt-[22px]">
        <span>
          {event.registeredCount} trên {event.capacity} chỗ đã giữ
        </span>
        <span className="whitespace-nowrap text-apc-gold-soft">Còn {left} chỗ</span>
      </p>
      <SeatBar taken={event.registeredCount} capacity={event.capacity} />
    </>
  )
}

/** Hạn tự hủy chỗ đúng như API cho phép. */
function CancelNote({ event }: { event: EventDetail }) {
  const { registrationClosesAt: closesAt } = event
  const until = closesAt && new Date(closesAt) < new Date(event.startAt) ? `${formatTime(closesAt)} ${formatDay(closesAt)}` : 'giờ bắt đầu'
  return <p className="mt-3 text-balance text-center text-[15px] text-apc-blue-pale">Nếu có việc bận, bạn vẫn có thể hủy chỗ cho tới {until}.</p>
}

function GuestSeat({ event }: { event: EventDetail }) {
  const { state } = useLocation()
  return (
    <>
      <Seats event={event} />
      <div className="max-sm:contents lg:mt-[22px]">
        <StickyAction>
          <Link to={`/events/${event.slug}/register`} state={state} className={buttonClass('primary', 'w-full sm:mt-[18px] lg:mt-0')}>
            Giữ chỗ cho mình
          </Link>
        </StickyAction>
      </div>
      <CancelNote event={event} />
    </>
  )
}

function OneTap({ event, name, waiting, onChanged }: { event: EventDetail; name: string; waiting: boolean; onChanged: () => void }) {
  const toast = useToast()
  const [pending, setPending] = useState(false)
  const [problem, setProblem] = useState('')

  async function take() {
    setPending(true)
    setProblem('')
    try {
      await api(`/portal/events/${event.id}/registrations`, { method: 'POST' })
      toast('Đã giữ chỗ cho bạn rồi nhé')
      onChanged()
    } catch (caught) {
      setProblem(caught instanceof ApiError ? caught.message : 'Tụi mình chưa giữ được chỗ, bạn thử lại giúp nhé.')
      if (caught instanceof ApiError && caught.status === 409) onChanged()
    } finally {
      setPending(false)
    }
  }

  return (
    <>
      <Seats event={event} />
      <Panel
        icon="bolt"
        iconClass={GOLD_ICON}
        title={`${name} có đi không?`}
        action={
          <div className="max-sm:contents">
            <StickyAction>
              <Button type="button" className="w-full" disabled={pending || waiting} onClick={() => void take()}>
                <Icon name="bolt" />
                {pending ? 'Đang giữ chỗ…' : 'Giữ chỗ một chạm'}
              </Button>
            </StickyAction>
          </div>
        }
      >
        Bạn không cần điền thêm gì, bấm nút để giữ chỗ ngay.
        {problem && (
          <p role="alert" className="mt-2.5 rounded-xl bg-apc-red-pale px-3.5 py-2.5 font-bold text-apc-red-deep">
            {problem}
          </p>
        )}
      </Panel>
    </>
  )
}

function Seated({ event, registration, now, onChanged }: { event: EventDetail; registration: PortalEventDetail; now: Date; onChanged: () => void }) {
  const toast = useToast()
  const [asking, setAsking] = useState(false)
  const cancellable = !registration.registrationClosesAt || now < new Date(registration.registrationClosesAt)
  return (
    <>
      <Panel
        icon="check"
        iconClass="bg-apc-blue text-paper"
        title="Bạn có chỗ rồi"
        action={
          <>
            <StickyAction>
              <Link to={`/portal/events/${event.id}`} className={buttonClass('blue', 'w-full')}>
                <Icon name="confirmation_number" />
                Xem lại vé
              </Link>
            </StickyAction>
            {cancellable && (
              <Button type="button" variant="text" className="mt-2 w-full" onClick={() => setAsking(true)}>
                Hủy giữ chỗ
              </Button>
            )}
          </>
        }
      >
        {new Date(event.startAt) <= now ? 'Buổi đang diễn ra rồi, bạn mở vé để vào nhé.' : `Còn ${timeLeft(event.startAt, now)} nữa là tụi mình gặp nhau.`}
      </Panel>
      <ConfirmDialog
        keep
        open={asking}
        reason="none"
        title="Bạn muốn hủy chỗ này?"
        description={`Buổi ${event.title} lúc ${formatTime(event.startAt)} ${formatDay(event.startAt)}. Nếu bạn hủy, chỗ này sẽ được mở lại cho bạn khác.`}
        cancelLabel="Giữ lại chỗ"
        confirmLabel="Hủy giữ chỗ"
        confirmIcon="event_busy"
        onConfirm={async () => {
          await api(`/portal/events/${event.id}/registrations/cancel`, { method: 'POST' })
          toast('Đã hủy giữ chỗ, hẹn bạn buổi khác nhé')
          onChanged()
        }}
        onClose={() => setAsking(false)}
        onReload={onChanged}
      />
    </>
  )
}

function Live({ event, member }: { event: EventDetail; member: boolean }) {
  if (!event.location)
    return (
      <Panel tone="red" icon="sensors" title="Đang diễn ra rồi!" action={<Link to={member ? `/portal/events/${event.id}` : '/lookup'} className={buttonClass('gold', 'w-full')}>Xem lại vé</Link>}>
        Buổi này diễn ra online, nếu đã giữ chỗ thì bạn mở vé để vào nhé.
      </Panel>
    )
  return (
    <Panel
      tone="red"
      icon="sensors"
      title="Đang diễn ra rồi!"
      action={
        <div className="max-sm:contents">
          <StickyAction>
            <Link to="/check-in" state={{ eventTitle: event.title }} className={buttonClass('gold', 'w-full')}>
              <Icon name="dialpad" />
              Nhập mã điểm danh
            </Link>
          </StickyAction>
        </div>
      }
    >
      Bạn cứ đến thẳng {event.location}. Để điểm danh, bạn mở camera quét mã trên màn chiếu, hoặc bấm nút dưới đây rồi nhập 6 số.
    </Panel>
  )
}

function MembersOnly({ slug }: { slug: string }) {
  return (
    <Panel
      icon="lock"
      iconClass={BLUE_ICON}
      title="Buổi dành riêng cho APC"
      action={
        <StickyAction>
          <Link to={loginUrl(`/events/${slug}`)} className={buttonClass('blue', 'w-full')}>
            <Icon name="login" />
            Đăng nhập để giữ chỗ
          </Link>
        </StickyAction>
      }
    >
      Nếu là thành viên, bạn đăng nhập để giữ chỗ. Nếu chưa vào CLB, bạn có thể{' '}
      <Link to="/recruitment" className="font-extrabold text-apc-blue underline underline-offset-2">
        nộp đơn
      </Link>
      .
    </Panel>
  )
}
