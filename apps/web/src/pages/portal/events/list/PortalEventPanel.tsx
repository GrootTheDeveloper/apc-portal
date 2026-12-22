import { Link } from 'react-router-dom'

import { buttonClass } from '../../../../components/buttonClass'
import { Icon } from '../../../../components/Icon'
import { placeText } from '../../../admin/events/eventText'
import { seatNote } from '../../feed/seats'
import { dayAndTime, isComing, seatClause } from '../eventLook'
import { EventCover } from '../EventCover'
import { ATTENDANCE_CHIPS, type PortalEventListItem } from '../types'

const CHIP = 'rounded-[7px] px-[9px] py-0.5 text-[14px] font-extrabold'

/** Thẻ của sự kiện đang chọn trên lịch. Giữ chỗ, hủy chỗ nằm ở trang sự kiện. */
export function PortalEventPanel({ event, now }: { event: PortalEventListItem; now: Date }) {
  const past = event.state === 'ended'
  const status = past ? ATTENDANCE_CHIPS[event.myAttendance] : { label: seatNote(event), className: event.status === 'CANCELLED' ? 'bg-apc-red-pale text-apc-red-deep' : 'bg-apc-gold-pale text-[#6B4700]' }
  const place = placeText(event)
  const note = past ? ATTENDANCE_CHIPS[event.myAttendance].label.toLowerCase() : event.state === 'registered' ? 'bạn có chỗ rồi' : seatClause(event)
  const when = dayAndTime(event.startAt, now)
  const rows = [
    { icon: 'schedule', text: when },
    { icon: event.location ? 'location_on' : 'videocam', text: place },
    ...(event.registeredCount > 0 ? [{ icon: 'group', text: `${event.registeredCount} bạn đã giữ chỗ` }] : []),
  ]
  return (
    <section aria-live="polite" className="overflow-hidden rounded-2xl border border-[#D5DDE8]">
      <EventCover event={event} className={`h-44 max-lg:hidden ${isComing(event, now) ? '' : 'opacity-60 grayscale'}`} />
      <div className="px-4 py-[13px] lg:px-[18px] lg:pb-[18px] lg:pt-4">
        <p className="flex flex-wrap gap-1.5 max-lg:hidden">
          <span className={`${CHIP} bg-apc-blue-pale text-[#0B4A94]`}>{event.eventType}</span>
          <span className={`${CHIP} ${status.className}`}>{status.label}</span>
        </p>
        <p className="font-extrabold text-apc-blue lg:hidden">{when}</p>
        <h2 className="text-balance font-display text-[23px] font-bold leading-[1.12] [overflow-wrap:anywhere] lg:mb-2.5 lg:mt-[7px] lg:text-[27px] lg:font-extrabold lg:leading-[1.05]">{event.title}</h2>
        <p className="text-muted lg:hidden">
          {place}, {note}
        </p>
        <ul className="mb-3 grid gap-[7px] max-lg:hidden">
          {rows.map((row) => (
            <li key={row.icon} className="flex items-center gap-3 font-bold">
              <Icon name={row.icon} className="text-[24px] text-apc-blue" />
              <span className="min-w-0 [overflow-wrap:anywhere]">{row.text}</span>
            </li>
          ))}
        </ul>
        <Link to={`/portal/events/${event.id}`} className={buttonClass('primary', 'mt-2.5 !min-h-[52px] w-full !rounded-xl !text-[17.5px] !shadow-[0_4px_0_#9A2A16] lg:mt-0')}>
          Mở buổi
        </Link>
      </div>
    </section>
  )
}
