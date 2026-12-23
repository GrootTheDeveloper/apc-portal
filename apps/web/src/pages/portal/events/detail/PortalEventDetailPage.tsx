import { type ReactNode, useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'

import { AsyncState } from '../../../../components/AsyncState'
import { Button } from '../../../../components/Button'
import { buttonClass } from '../../../../components/buttonClass'
import { ConfirmDialog } from '../../../../components/ConfirmDialog'
import { Icon } from '../../../../components/Icon'
import { MascotState } from '../../../../components/MascotState'
import { PageTitle } from '../../../../components/Seo'
import { StickyAction } from '../../../../components/StickyAction'
import { WithSite } from '../../../../components/WithSite'
import { useApi } from '../../../../hooks/useApi'
import { DOWNLOAD } from '../../../../hooks/usePrint'
import { isPhone } from '../../../../hooks/usePortalMobile'
import { useToast } from '../../../../hooks/useToast'
import { api, ApiError } from '../../../../lib/api'
import { safeHttpUrl } from '../../../../lib/content'
import { downloadIcs } from '../../../../lib/ics'
import { hasPage, PORTAL_MENU } from '../../../../lib/menu'
import { EventCover } from '../EventCover'
import type { PortalEventDetail } from '../types'
import { CheckInBox } from './CheckInBox'
import { About, Album, Chips, Documents, EventBanner, Facts } from './EventInfo'
import { MyPart } from './MyPart'
import { nextMoment, type SessionView, sessionView } from './session'
import { ContestCard } from './ContestCard'
import { CancelButton, CancelledCard, CertificateBox, FreeCard, MeetingCard, PeopleCard, PresentCard, SeatsCard, SurveyBox, TicketCard } from './StatusCards'

const DAY = 86_400_000

/** PAGE-MEM-05: trang sự kiện chính là vé. Trạng thái và nút chính do `sessionView` chọn. */
export function PortalEventDetailPage() {
  const { id } = useParams()
  // key theo id: mở sự kiện khác là dựng lại từ đầu, dải "Giữ chỗ thành công" không dính sang sự kiện mới.
  return <EventPage key={id} eventId={id!} />
}

function EventPage({ eventId }: { eventId: string }) {
  const { data: event, loading, refreshing, error, reload } = useApi<PortalEventDetail>(`/portal/events/${eventId}`)
  // Đổi số này là đọc lại giờ và tải lại dữ liệu cùng lúc.
  const [now, setNow] = useState(() => new Date())
  const refresh = () => {
    setNow(new Date())
    reload()
  }

  // Tới giờ mở link, giờ bắt đầu, giờ kết thúc thì trang tự đổi, không bắt người xem tải lại. Mốc xa hơn một ngày thì khỏi hẹn.
  useEffect(() => {
    const next = event && nextMoment(event, now)
    const wait = next ? next.getTime() - Date.now() : Infinity
    if (wait > DAY) return
    const timer = setTimeout(refresh, Math.max(0, wait) + 1000)
    return () => clearTimeout(timer)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `refresh` là hàm mới ở mỗi lần vẽ
  }, [event, now])

  const view = event && sessionView(event, now)
  return (
    <main>
      <Link data-back to={view?.state === 'past' ? '/portal/events?tab=past' : '/portal/events'} className="mb-1 inline-flex min-h-11 items-center gap-1.5 font-extrabold text-apc-blue hover:underline">
        <Icon name="arrow_back" className="text-[20px]" />
        Sự kiện
      </Link>
      {error?.status === 404 ? (
        <>
          <PageTitle title="Không tìm thấy buổi này" />
          <MascotState
            kind="search"
            title="Không tìm thấy buổi này"
            text="Buổi này có thể đã được gỡ, hoặc dành riêng cho một ban khác."
            action={
              <Link className={buttonClass('outline')} to="/portal/events">
                Xem buổi khác
              </Link>
            }
          />
        </>
      ) : (
        <AsyncState loading={loading} error={error} empty={false} onRetry={refresh}>
          {event && view && <EventView event={event} view={view} now={now} refreshing={refreshing} reload={refresh} />}
        </AsyncState>
      )}
    </main>
  )
}

const MAIN = '!min-h-[52px] w-full !rounded-xl !text-[17px] !shadow-[0_4px_0_#9A2A16]'

type ViewProps = { event: PortalEventDetail; view: SessionView; now: Date; refreshing: boolean; reload: () => void }

function EventView({ event, view, now, refreshing, reload }: ViewProps) {
  const toast = useToast()
  const [justRegistered, setJustRegistered] = useState(false)
  const [codeOpen, setCodeOpen] = useState(false)
  const [confirming, setConfirming] = useState(false)
  const [pending, setPending] = useState(false)
  const [problem, setProblem] = useState('')

  const { state, meeting } = view
  const past = state === 'past'
  const stopped = state === 'cancelled' || state === 'postponed'
  const hasTicket = state === 'registered' || (state === 'postponed' && event.needsSeat && event.myRegistration?.status === 'REGISTERED')
  const certificateTo = event.certificateId && hasPage(PORTAL_MENU, '/portal/certificates/:id') ? `/portal/certificates/${event.certificateId}` : null
  const meetingUrl = safeHttpUrl(event.onlineUrl)

  async function register() {
    if (pending || refreshing) return
    setPending(true)
    setProblem('')
    try {
      await api(`/portal/events/${event.id}/registrations`, { method: 'POST' })
      setJustRegistered(true)
      reload()
      // Dải báo và vé nằm ở đầu trang.
      if (isPhone()) window.scrollTo(0, 0)
    } catch (caught) {
      setProblem(caught instanceof ApiError ? caught.message : 'Tụi mình chưa giữ được chỗ. Bạn thử lại giúp nhé.')
      // Vừa hết chỗ hay vừa hết hạn: lấy tình trạng mới để nút đổi theo.
      if (caught instanceof ApiError && caught.status === 409) reload()
    } finally {
      setPending(false)
    }
  }

  async function cancel() {
    await api(`/portal/events/${event.id}/registrations/cancel`, { method: 'POST' })
    setJustRegistered(false)
    reload()
    toast('Đã hủy giữ chỗ, hẹn bạn buổi khác nhé')
  }

  function addToCalendar() {
    const saved = downloadIcs([{ ...event, location: event.location ?? (event.isOnline ? 'Online' : null), url: `${location.origin}/portal/events/${event.id}` }], `${event.slug}.ics`)
    if (saved) toast('Đã tải tệp lịch, bạn mở tệp để thêm vào lịch nhé')
  }

  const mains: Record<NonNullable<SessionView['main']>, ReactNode> = {
    register: (
      // aria-disabled: khóa hẳn lúc chờ là mất tiêu điểm, xong việc bàn phím bị đẩy ra khỏi trang.
      <Button type="button" className={MAIN} aria-disabled={pending || refreshing} onClick={register}>
        <Icon name="confirmation_number" />
        {pending || (justRegistered && refreshing) ? 'Đang giữ chỗ…' : 'Giữ chỗ'}
      </Button>
    ),
    calendar: (
      <Button type="button" className={MAIN} onClick={addToCalendar}>
        <Icon name="event_available" />
        Thêm vào lịch
      </Button>
    ),
    'update-calendar': (
      <Button type="button" className={MAIN} onClick={addToCalendar}>
        <Icon name="edit_calendar" />
        Cập nhật lịch trong máy
      </Button>
    ),
    meeting: meetingUrl && (
      <a href={meetingUrl} target="_blank" rel="noopener noreferrer" className={buttonClass('primary', MAIN)}>
        <Icon name="videocam" />
        Vào họp
        <span className="sr-only">(mở tab mới)</span>
      </a>
    ),
    certificate: certificateTo && (
      <Link to={certificateTo} state={DOWNLOAD} className={buttonClass('primary', MAIN)}>
        <Icon name="download" />
        Tải giấy xác nhận
      </Link>
    ),
    others: (
      <Link to="/portal/events" className={buttonClass('primary', MAIN)}>
        <Icon name="event" />
        Xem buổi khác
      </Link>
    ),
  }
  const main = view.main && mains[view.main]
  // Trên máy tính hai việc này đã có nút ngay trong khối của nó.
  const mainInCard = view.main === 'meeting' || view.main === 'certificate'

  return (
    <>
      <PageTitle title={event.title} />
      <EventBanner event={event} view={view} justRegistered={justRegistered && event.state === 'registered'} />
      <div className="grid grid-cols-[minmax(0,1fr)] gap-x-[30px] lg:grid-cols-[minmax(0,1fr)_380px] lg:grid-rows-[auto_1fr]">
        <div className="min-w-0">
          <EventCover
            event={event}
            compact
            className={`h-[104px] rounded-2xl sm:h-[220px] lg:rounded-[20px] ${past ? '' : 'lg:h-[290px]'} ${state === 'cancelled' ? 'opacity-60 grayscale' : ''}`}
          />
          <Chips event={event} view={view} />
          <h1 className="mb-1.5 mt-2.5 text-balance font-display text-[28px] font-extrabold leading-[1.05] [overflow-wrap:anywhere] lg:mb-3 lg:mt-1.5 lg:text-[46px]">{event.title}</h1>
          <Facts event={event} view={view} now={now} />
        </div>

        <div className="mt-2.5 grid grid-cols-[minmax(0,1fr)] content-start gap-2.5 lg:col-start-2 lg:row-span-2 lg:row-start-1 lg:mt-0 lg:gap-3.5">
          {state === 'cancelled' && <CancelledCard event={event} />}
          {meeting && <MeetingCard event={event} onEnterCode={event.canCheckIn && !codeOpen ? () => setCodeOpen(true) : undefined} />}
          {event.canCheckIn && (
            <div className={meeting === 'open' && !codeOpen ? 'lg:hidden' : ''}>
              <CheckInBox eventId={event.id} live={state === 'live'} online={!!meeting} onDone={reload} />
            </div>
          )}
          {state === 'live' && !event.canCheckIn && <PresentCard event={event} />}
          {event.contest && event.myRegistration?.status === 'REGISTERED' && !stopped && (
            <WithSite>
              <ContestCard contest={event.contest} />
            </WithSite>
          )}
          {hasTicket && <TicketCard event={event} canCancel={view.canCancel} onCancel={() => setConfirming(true)} />}
          {(state === 'open' || state === 'full' || state === 'not_open' || state === 'closed') && <SeatsCard event={event} />}
          {state === 'free' && !meeting && <FreeCard event={event} />}
          {past && event.askSurvey && <SurveyBox eventId={event.id} title={event.title} onAnswered={reload} />}
          {past && certificateTo && <CertificateBox to={certificateTo} />}

          {problem && (
            <p role="alert" className="rounded-[14px] bg-apc-red-pale px-3.5 py-2.5 font-bold text-apc-red-deep">
              {problem}
            </p>
          )}
          {main && (
            // Dính đáy màn điện thoại thì không chiếm một hàng trong lưới.
            <div className={`max-sm:contents ${mainInCard ? 'lg:hidden' : ''}`}>
              <StickyAction>{main}</StickyAction>
            </div>
          )}
          {/* Giữ, hủy chỗ, điểm danh xong hay buổi vừa chốt thì phần này đổi theo. */}
          {!stopped && (
            <MyPart
              key={`${event.myRegistration?.status}-${event.myAttendance}-${event.canCheckIn}`}
              eventId={event.id}
              canCancel={view.canCancel}
              calendar={
                meeting === 'open' && (
                  <Button type="button" variant="outline" className="!px-3" onClick={addToCalendar}>
                    <Icon name="event_available" className="text-[20px]" />
                    Thêm vào lịch
                  </Button>
                )
              }
            />
          )}
          {!stopped && <PeopleCard event={event} past={past} className="max-lg:hidden" />}
        </div>

        <div className="mt-2.5 grid grid-cols-[minmax(0,1fr)] content-start gap-3 lg:mt-5 lg:gap-6">
          {past && <Album albumUrl={event.albumUrl} />}
          <About event={event} muted={state === 'cancelled'} />
          <Documents event={event} past={past} />
          {!past && !stopped && (
            <p className="flex items-center gap-3 rounded-[14px] border-2 border-dashed border-[#9FB0C6] px-4 py-[13px] text-muted max-lg:hidden">
              <Icon name="photo_library" className="text-[26px]" />
              <span>
                <b className="text-ink">Sau buổi</b> ảnh và giấy xác nhận sẽ hiện ngay ở đây.
              </span>
            </p>
          )}
          {hasTicket && view.canCancel && <CancelButton className="w-full lg:hidden" onClick={() => setConfirming(true)} />}
        </div>
      </div>

      <ConfirmDialog
        open={confirming}
        danger
        reason="none"
        title="Hủy giữ chỗ?"
        description={`Chỗ của bạn ở ${event.title} sẽ nhường cho bạn khác. ${state === 'postponed' ? 'Buổi có ngày mới thì bạn giữ lại được nếu còn chỗ.' : 'Nếu còn chỗ, bạn vẫn giữ lại được.'}`}
        cancelLabel="Giữ lại"
        confirmLabel="Hủy giữ chỗ"
        onConfirm={cancel}
        onClose={() => setConfirming(false)}
        onReload={reload}
      />
    </>
  )
}
