import { useState } from 'react'
import { Link } from 'react-router-dom'

import { Button } from '../../components/Button'
import { buttonClass } from '../../components/buttonClass'
import { ConfirmDialog } from '../../components/ConfirmDialog'
import { FanpageButton } from '../../components/FanpageButton'
import { Icon } from '../../components/Icon'
import { TicketCard } from '../../components/TicketCard'
import { DOWNLOAD } from '../../hooks/usePrint'
import { useToast } from '../../hooks/useToast'
import { api } from '../../lib/api'
import { calendarUrl } from '../../lib/calendar'
import { safeHttpUrl } from '../../lib/content'
import { eventPhoto } from '../../lib/eventVisual'
import { formatTime, formatWeekday } from '../../lib/format'
import { uploadedImage } from '../../lib/image'
import { formatDay } from '../../lib/when'
import { copyText } from '../../lib/zalo'
import { ContestTicket } from '../contests/ContestTicket'
import { cancellationOpen, type RegistrationLookupResult } from '../events/types'
import { flatButtons, ticketState, timeChange } from './states'
import type { Credentials } from './types'

const titleClass = 'text-balance font-display text-[32px] font-extrabold leading-[1.05] [overflow-wrap:anywhere]'

const PRESENCE: Record<RegistrationLookupResult['attendanceStatus'], { icon: string; title: string; text: string }> = {
  PRESENT: { icon: 'how_to_reg', title: 'Bạn đã có mặt', text: 'Cảm ơn bạn đã tới với tụi mình.' },
  EXCUSED: { icon: 'event_busy', title: 'Bạn đã báo bận', text: 'Hẹn gặp bạn ở buổi sau nhé.' },
  ABSENT: { icon: 'event_busy', title: 'Bạn chưa tới được buổi này', text: 'Hẹn gặp bạn ở buổi sau nhé.' },
  NOT_MARKED: { icon: 'event_available', title: 'Buổi này đã qua', text: 'Tụi mình đang cập nhật điểm danh.' },
}

const CERTIFICATE_SOON = 'Giấy tham gia sẽ hiện ở đây sau khi tụi mình chốt điểm danh.'

function EventsLink({ label, variant = 'primary' }: { label: string; variant?: 'primary' | 'outline' }) {
  return (
    <Link to="/events" className={buttonClass(variant, 'w-full')}>
      <Icon name="event" />
      {label}
    </Link>
  )
}

export type TicketViewProps = {
  ticket: RegistrationLookupResult
  credentials: Credentials
  fanpage: string | undefined
  onChange: (ticket: RegistrationLookupResult) => void
  /** vé đã đổi ở nơi khác: tra lại bằng chính mã đang xem */
  onReload: () => void
  /** vừa giữ chỗ xong, chưa phải xem lại */
  fresh?: boolean
}

/** Vé của khách: còn giữ chỗ, đã hủy, buổi bị hủy, buổi đã qua. */
export function TicketView(props: TicketViewProps) {
  const { ticket } = props
  if (ticket.contest && ticketState(ticket) !== 'eventCancelled') return <ContestTicket {...props} contest={ticket.contest} />
  switch (ticketState(ticket)) {
    case 'cancelled':
      return <Cancelled event={ticket.event} />
    case 'eventCancelled':
      return <EventCancelled event={ticket.event} />
    case 'past':
      return <Past ticket={ticket} credentials={props.credentials} />
    default:
      return <Seated {...props} />
  }
}

type TicketEvent = RegistrationLookupResult['event']

function Cancelled({ event }: { event: TicketEvent }) {
  return (
    <div className="pt-4 text-center">
      <img src="/assets/mascot/song_vay.webp" alt="" width={316} height={420} className="mx-auto h-[220px] w-auto" />
      <h1 className={`${titleClass} mx-auto mt-4 max-w-[8em]`}>Chỗ của bạn đã được hủy</h1>
      <p className="mb-5 mt-2">
        Buổi {event.title} vào {formatDay(event.startAt)}. Chỗ của bạn đã được mở lại cho bạn khác.
      </p>
      <EventsLink label="Xem buổi khác" />
    </div>
  )
}

function EventCancelled({ event }: { event: TicketEvent }) {
  return (
    <div className="text-center">
      <img src="/assets/mascot/song_day.webp" alt="" width={274} height={320} className="mx-auto h-[200px] w-auto" />
      <h1 className={`${titleClass} mt-4`}>Buổi này đã hủy</h1>
      <p className="mb-4 mt-1.5">
        {event.title}
        {event.startAt && (
          <>
            <br />
            {formatWeekday(event.startAt)}, {formatTime(event.startAt)}
          </>
        )}
      </p>
      <div className="mb-5 rounded-2xl bg-apc-red-pale px-4 py-3 text-left">
        {event.cancelReason && (
          <>
            <b className="block text-apc-red-deep">Lý do</b>
            <p className="whitespace-pre-line">{event.cancelReason}</p>
          </>
        )}
        <p>Tụi mình rất xin lỗi bạn, chỗ bạn đã giữ cũng được hủy theo nên bạn không cần làm gì thêm.</p>
      </div>
      <EventsLink label="Xem buổi khác" />
    </div>
  )
}

function Past({ ticket, credentials }: Pick<TicketViewProps, 'ticket' | 'credentials'>) {
  const { event, certificateCode } = ticket
  const presence = PRESENCE[ticket.attendanceStatus]
  return (
    <>
      <img {...uploadedImage(eventPhoto(event.eventType, event.coverImageUrl), '460px')} alt="" width={460} height={190} className="h-[190px] w-full rounded-[20px] object-cover" />
      <h1 className={`${titleClass} mb-1 mt-3.5`}>{event.title}</h1>
      <p className="text-muted">
        {formatWeekday(event.startAt)}, {event.location ?? 'online'}
      </p>
      <div className="mb-[18px] mt-4 flex items-center gap-3.5 rounded-[18px] bg-apc-blue px-4 py-3.5 text-paper">
        <Icon name={presence.icon} className="text-[34px] text-apc-gold-soft" />
        <p className="leading-[1.35]">
          <b className="block font-display text-[21px] font-bold leading-[1.12]">{presence.title}</b>
          {certificateCode ? 'Giấy tham gia đã sẵn sàng.' : ticket.attendanceStatus === 'PRESENT' && event.guestCertificate ? CERTIFICATE_SOON : presence.text}
        </p>
      </div>
      <div className="grid gap-3">
        {certificateCode && (
          <Link to={`/certificates/${certificateCode}`} state={{ ...credentials, ...DOWNLOAD }} className={buttonClass('primary', 'w-full')}>
            <Icon name="download" />
            Tải giấy
          </Link>
        )}
        <EventsLink label="Xem buổi sắp tới" variant={certificateCode ? 'outline' : 'primary'} />
      </div>
      {certificateCode && <p className="mt-3 text-center text-[14.5px] text-muted">Bạn có thể tải lại lúc nào cũng được.</p>}
    </>
  )
}

function Seated({ ticket, credentials, fanpage, onChange, onReload, fresh }: TicketViewProps) {
  const toast = useToast()
  const [asking, setAsking] = useState(false)
  const { event } = ticket
  const onlineUrl = safeHttpUrl(event.onlineUrl)
  const groupUrl = safeHttpUrl(event.groupUrl)
  const cancellable = cancellationOpen(ticket)
  const here = ticket.attendanceStatus === 'PRESENT'
  const notice = event.postponedAt ? 'Buổi này đang hoãn, khi có giờ mới tụi mình sẽ báo bạn' : timeChange(event.previousStartAt, event.startAt)

  async function invite() {
    const url = `${window.location.origin}/events/${event.slug}`
    if (navigator.share) {
      // Đóng bảng chia sẻ mà không gửi cũng ném lỗi, không phải hỏng.
      await navigator.share({ title: event.title, url }).catch(() => undefined)
      return
    }
    toast((await copyText(url)) ? 'Đã chép link buổi này, bạn gửi cho bạn mình nhé' : `Bạn gửi link này cho bạn mình nhé: ${url}`)
  }

  return (
    <div className={flatButtons}>
      {fresh ? (
        <div className="mb-2 flex items-center gap-3.5">
          <img src="/assets/mascot/nang_ve.webp" alt="" width={406} height={420} className="h-[138px] w-auto shrink-0" />
          <div>
            <h1 className={titleClass}>Bạn đã giữ được chỗ rồi!</h1>
            <p className="mt-1">Bạn chụp màn hình vé này để tiện xem lại nhé.</p>
          </div>
        </div>
      ) : (
        <h1 className={`${titleClass} mb-3 max-w-[8em]`}>{here ? 'Bạn đã được ghi có mặt' : 'Chỗ của bạn vẫn được giữ'}</h1>
      )}
      {notice && (
        <p className="mb-2 flex items-center gap-2 rounded-[14px] bg-apc-gold px-3.5 py-2.5 font-extrabold">
          <Icon name="schedule" />
          {notice}
        </p>
      )}
      <TicketCard event={event} code={credentials.code} />
      {here && event.guestCertificate && <p className="mt-3 text-center font-bold">{CERTIFICATE_SOON}</p>}
      <div className="mt-[18px] grid gap-3">
        {!event.postponedAt && !here && (
          <a href={calendarUrl({ title: event.title, startAt: event.startAt, endAt: event.endAt, place: event.location ?? onlineUrl })} target="_blank" rel="noopener noreferrer" className={buttonClass('primary', 'w-full')}>
            <Icon name="event_available" />
            Thêm vào lịch
          </a>
        )}
        {onlineUrl && (
          <a href={onlineUrl} target="_blank" rel="noopener noreferrer" className={buttonClass('blue', 'w-full')}>
            <Icon name="videocam" />
            Mở link buổi online
          </a>
        )}
        {groupUrl && (
          <>
            <a href={groupUrl} target="_blank" rel="noopener noreferrer" className={buttonClass('blue', 'w-full')}>
              <Icon name="group" />
              Vào nhóm Zalo của buổi
            </a>
            <p className="text-balance text-center text-[14.5px] text-muted">Chỉ những bạn đã giữ chỗ mới xem được link nhóm này.</p>
          </>
        )}
        <div className="grid grid-cols-2 gap-3">
          <Button type="button" variant="outline" className="!px-2" onClick={() => void invite()}>
            <Icon name="share" className="text-[20px]" />
            Rủ bạn đi cùng
          </Button>
          {cancellable ? (
            <Button type="button" variant="danger" className="!px-2" onClick={() => setAsking(true)}>
              <Icon name="event_busy" className="text-[20px]" />
              Hủy giữ chỗ
            </Button>
          ) : (
            <FanpageButton href={fanpage} className="!px-2" />
          )}
        </div>
        {!cancellable && !here && <p className="text-balance text-center text-[14.5px] text-muted">Hạn tự hủy chỗ của buổi này đã qua. Nếu không đi được, bạn nhắn fanpage giúp tụi mình nhé.</p>}
      </div>
      <ul className="mt-4 grid gap-2 text-[14.5px] text-muted">
        <li className="flex gap-2">
          <Icon name="confirmation_number" className="text-[20px]" />
          Bạn có thể dùng mã trên vé để xem lại{cancellable && ' hoặc hủy giữ chỗ'}.
        </li>
        <li className="flex gap-2">
          <Icon name="photo_camera" className="text-[20px]" />
          Buổi này có chụp ảnh để đăng fanpage. Nếu bạn không muốn lên hình, bạn cứ báo ban tổ chức nhé.
        </li>
      </ul>
      <ConfirmDialog
        keep
        open={asking}
        reason="none"
        title="Bạn muốn hủy chỗ này?"
        description={`Buổi ${event.title} ${event.postponedAt ? 'đang hoãn' : `lúc ${formatTime(event.startAt)} ${formatDay(event.startAt)}`}. Nếu bạn hủy, chỗ này sẽ được mở lại cho bạn khác.`}
        cancelLabel="Giữ lại chỗ"
        confirmLabel="Hủy giữ chỗ"
        confirmIcon="event_busy"
        onConfirm={async () => onChange(await api<RegistrationLookupResult>('/public/event-registrations/cancel', { body: credentials }))}
        onClose={() => setAsking(false)}
        onReload={onReload}
      />
    </div>
  )
}
