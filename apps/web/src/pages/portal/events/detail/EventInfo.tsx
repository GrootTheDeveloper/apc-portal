import type { ReactNode } from 'react'

import { buttonClass } from '../../../../components/buttonClass'
import { Icon } from '../../../../components/Icon'
import { safeHttpUrl } from '../../../../lib/content'
import { formatTime, formatWeekday } from '../../../../lib/format'
import { downloadUrl } from '../../../admin/documents/types'
import { lowerFirst, placeText } from '../../../admin/events/eventText'
import { seatNote } from '../../feed/seats'
import { seatClause } from '../eventLook'
import { ATTENDANCE_CHIPS, type PortalEventDetail } from '../types'
import type { SessionView } from './session'
import { Banner } from './StatusCards'
import { audienceText, documentText, hostText, shiftText, timeRange } from './text'

// Phần thông tin của trang sự kiện: dải báo, nhãn, ngày giờ và nơi, nội dung, tài liệu, ảnh.

type Info = { event: PortalEventDetail; view: SessionView }

export function EventBanner({ event, view, justRegistered }: Info & { justRegistered: boolean }) {
  const day = formatWeekday(event.startAt)
  if (view.state === 'cancelled') {
    return (
      <Banner tone="red" icon="event_busy" title="Buổi này đã hủy">
        {day}
      </Banner>
    )
  }
  if (view.state === 'postponed') {
    return (
      <Banner tone="gold" icon="event_repeat" title="Buổi này đang tạm hoãn">
        {event.postponeReason && `${event.postponeReason.trim().replace(/\.$/, '')}. `}
        {event.myRegistration?.status === 'REGISTERED' ? 'Chỗ của bạn vẫn được giữ, khi có ngày mới tụi mình sẽ báo ngay.' : 'Khi có ngày mới, tụi mình sẽ mở giữ chỗ lại nhé.'}
      </Banner>
    )
  }
  if (view.state === 'past' || view.state === 'live') return null
  if (justRegistered) {
    return (
      <Banner tone="blue" icon="check_circle" title="Giữ chỗ thành công">
        Hẹn bạn {formatTime(event.startAt)} {lowerFirst(day)}
      </Banner>
    )
  }
  if (!event.previousStartAt) return null
  const sameDay = formatWeekday(event.previousStartAt) === day
  return (
    <Banner tone="gold" icon="schedule" title={`Giờ mới ${formatTime(event.startAt)}${sameDay ? '' : ` ${lowerFirst(day)}`}`}>
      {shiftText(event.previousStartAt, event.startAt)}
      {event.location && `, tại ${event.location}`}
    </Banner>
  )
}

const BLUE = 'bg-apc-blue-pale text-[#0B4A94]'
const PLAIN = 'bg-soft text-muted'

export function Chips({ event, view }: Info) {
  const chips: { label: string; className: string }[] = [{ label: event.eventType, className: BLUE }]
  if (view.state === 'past') {
    chips.unshift({ label: 'Đã diễn ra', className: PLAIN })
    // Có giấy thì khối giấy đã nói "Bạn đã có mặt".
    if (!event.certificateId) chips.push(ATTENDANCE_CHIPS[event.myAttendance])
  } else {
    if (event.isOnline) chips.push({ label: 'Online', className: BLUE })
    if (!event.needsSeat) chips.push({ label: 'Không cần giữ chỗ', className: PLAIN })
    else if (event.state !== 'registered' && event.state !== 'open') chips.push({ label: seatNote(event), className: PLAIN })
    else if (event.seatsLeft !== null) chips.push({ label: event.seatsLeft > 0 ? `Còn ${event.seatsLeft} chỗ` : 'Hết chỗ rồi', className: 'bg-apc-gold-pale text-[#6B4700]' })
  }
  return (
    <p className="mt-4 flex flex-wrap gap-[7px] max-lg:hidden">
      {chips.map((chip) => (
        <span key={chip.label} className={`rounded-[7px] px-[9px] py-0.5 text-[14px] font-extrabold ${chip.className}`}>
          {chip.label}
        </span>
      ))}
    </p>
  )
}

/** Ngày giờ, nơi, ai tham gia, hỏi ai. Điện thoại gom lại còn hai dòng. */
export function Facts({ event, view, now }: Info & { now: Date }) {
  const { state } = view
  const past = state === 'past'
  const place = event.location || event.isOnline ? placeText(event) : 'Chưa có địa điểm'
  const present = event.presentCount ?? 0

  // Phần thêm sau địa điểm, chỉ trên điện thoại vì máy tính có nhãn và cột phải.
  const extras = past
    ? [present > 0 ? `${present} bạn tham gia` : event.publicNote, event.myAttendance === 'PRESENT' && 'bạn đã có mặt']
    : state === 'open'
      ? [seatClause(event)]
      : state !== 'cancelled' && !event.needsSeat
        ? [event.audience === 'CLUB' ? 'cả CLB' : 'trong ban', 'không cần giữ chỗ']
        : []
  const turnout = present > 0 ? `${present}${event.registeredCount > present ? ` trên ${event.registeredCount}` : ''} bạn có mặt` : event.publicNote

  return (
    <ul className="grid gap-x-6 gap-y-1 font-bold lg:grid-cols-2 lg:gap-y-[11px] lg:text-[17px]">
      <Fact icon={past ? 'event' : 'schedule'}>
        <When event={event} view={view} now={now} />
      </Fact>
      <Fact icon={event.location ? 'location_on' : 'videocam'}>
        <span className="lg:hidden">{[place, ...extras].filter(Boolean).join(', ')}</span>
        <span className="max-lg:hidden">{view.meeting && !event.location ? 'Online, link họp ở bên phải' : place}</span>
      </Fact>
      {(!past || turnout) && (
        <Fact icon={past ? 'how_to_reg' : 'groups'} className="max-lg:hidden">
          {past ? turnout : audienceText(event)}
        </Fact>
      )}
      <Fact icon="chat" className="max-lg:hidden">
        {hostText(event)}
      </Fact>
    </ul>
  )
}

function When({ event, view, now }: Info & { now: Date }) {
  const range = timeRange(event, now)
  if (view.state === 'cancelled') return <s className="text-muted">{range.split(' đến ')[0]}</s>
  if (view.state === 'postponed') return 'Chưa có ngày mới'
  if (view.state === 'past') return range.split(' đến ')[0]
  if (view.state === 'live') {
    return (
      <>
        {range}
        {view.meeting && new Date(event.startAt) <= now && ', đang diễn ra'}
      </>
    )
  }
  const day = formatWeekday(event.startAt)
  if (!event.previousStartAt || formatWeekday(event.previousStartAt) !== day) return range
  return (
    <>
      {day}, <s className="font-normal text-muted">{formatTime(event.previousStartAt)}</s> <span className="text-apc-red-deep">{formatTime(event.startAt)}</span>
      {range.slice(range.indexOf(' đến '))}
    </>
  )
}

const Fact = ({ icon, className = '', children }: { icon: string; className?: string; children: ReactNode }) => (
  <li className={`flex items-center gap-2.5 lg:gap-3 ${className}`}>
    <Icon name={icon} className="text-[22px] text-apc-blue lg:text-[24px]" />
    <span className="min-w-0 [overflow-wrap:anywhere]">{children}</span>
  </li>
)

const H2 = 'font-display text-[21px] font-bold leading-tight lg:text-[24px]'

export function About({ event, muted }: { event: PortalEventDetail; muted: boolean }) {
  const notes = [
    { label: 'Người chia sẻ', text: event.speaker && [event.speaker, event.speakerNote].filter(Boolean).join('. ') },
    { label: 'Có mặt từ', text: event.arriveAt && formatTime(event.arriveAt) },
    { label: event.location ? 'Mang theo' : 'Chuẩn bị', text: event.bringNote },
  ]
  return (
    <section className={muted ? 'text-muted' : ''}>
      <h2 className={`${H2} mb-1.5 max-lg:sr-only`}>Trong buổi này có gì?</h2>
      <p className="whitespace-pre-line [overflow-wrap:anywhere]">{event.description}</p>
      {event.agenda.length > 0 && (
        <ul className="mt-2 grid gap-[3px]">
          {event.agenda.map((item, index) => (
            <li key={index} className="flex gap-2.5 lg:pl-1">
              <Icon name="check" className="mt-0.5 text-[20px] text-apc-blue" />
              <span className="min-w-0 [overflow-wrap:anywhere]">{item}</span>
            </li>
          ))}
        </ul>
      )}
      {notes.map(
        ({ label, text }) =>
          text && (
            <p key={label} className="mt-2 [overflow-wrap:anywhere]">
              <b className="font-extrabold">{label}:</b> {text.trim().replace(/\.$/, '')}.
            </p>
          ),
      )}
    </section>
  )
}

export function Documents({ event, past }: { event: PortalEventDetail; past: boolean }) {
  if (event.documents.length === 0) return null
  return (
    <section>
      <h2 className={`${H2} mb-2.5 max-lg:sr-only`}>Tài liệu của buổi{past && ' này'}</h2>
      <ul className="grid gap-2">
        {event.documents.map((document) => {
          const link = safeHttpUrl(document.linkUrl)
          const href = link ?? (document.versionId && downloadUrl(document.id, document.versionId))
          return (
            <li key={document.id} className="flex items-center gap-3 rounded-[14px] bg-soft py-[9px] pl-[13px] pr-2.5 lg:rounded-xl lg:py-2.5">
              <Icon name={link ? 'link' : 'description'} className="text-[26px] text-apc-blue lg:text-[28px]" />
              <span className="min-w-0 flex-1 leading-snug">
                <b className="block font-extrabold [overflow-wrap:anywhere]">{document.title}</b>
                <span className="text-[14.5px] text-muted">{documentText(document)}</span>
              </span>
              {href && (
                <a href={href} target="_blank" rel="noopener noreferrer" className={buttonClass('outline', '!px-3 lg:!px-4')}>
                  <Icon name="open_in_new" className="text-[20px]" />
                  Mở<span className="sr-only"> {document.title} (tab mới)</span>
                </a>
              )}
            </li>
          )
        })}
      </ul>
    </section>
  )
}

export function Album({ albumUrl }: { albumUrl: string | null }) {
  const url = safeHttpUrl(albumUrl)
  if (!url) return null
  return (
    <section>
      <h2 className={`${H2} mb-2.5`}>Ảnh của buổi này</h2>
      <a href={url} target="_blank" rel="noopener noreferrer" className={buttonClass('outline', 'max-sm:w-full')}>
        <Icon name="photo_library" />
        Xem ảnh của buổi
        <span className="sr-only">(mở tab mới)</span>
      </a>
      <p className="mt-2 flex items-start gap-2 text-[14.5px] text-muted">
        <Icon name="photo_camera" className="text-[20px]" />
        Ảnh do Ban Truyền thông chụp. Nếu bạn không muốn lên hình, bạn cứ báo để tụi mình gỡ ảnh xuống nhé.
      </p>
    </section>
  )
}
