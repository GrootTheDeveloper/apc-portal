import { Link } from 'react-router-dom'

import { buttonClass } from '../../../components/buttonClass'
import { Icon } from '../../../components/Icon'
import { SeatBar } from '../../../components/SeatBar'
import { useAuth } from '../../../hooks/useAuth'
import { guardRedirect } from '../../../lib/auth'
import { formatTime, isDateOnly } from '../../../lib/format'
import { capitalize, dayLabel } from '../../../lib/when'
import { EventCover } from '../../portal/events/EventCover'
import { shortTitle, typeLabel } from '../text'
import { type EventListItem, guestState, seatChip } from '../types'

const CHIP = 'whitespace-nowrap rounded-[7px] px-[9px] py-0.5 text-[14px] font-extrabold'
export const featuredClass = 'relative -mt-[62px] min-h-[346px] overflow-hidden rounded-[20px] bg-ink text-paper lg:-mt-[106px]'

/** Buổi gần nhất: thẻ lớn nhô lên đầu trang. */
export function FeaturedEvent({ event, from }: { event: EventListItem; from: string }) {
  const { user } = useAuth()
  const state = guestState(event)
  const to = `/events/${event.slug}`
  const seats = event.capacity === null ? null : { capacity: event.capacity, left: Math.max(0, event.capacity - event.registeredCount) }
  const who = state === 'members_only' ? 'dành cho thành viên APC' : 'ai cũng tham gia được'
  const note = seats || state === 'open' ? null : seatChip(event)?.label
  return (
    <article className={`${featuredClass} grid lg:grid-cols-[430px_minmax(0,1fr)]`}>
      <div className="relative h-[132px] sm:h-[184px] lg:h-auto">
        <EventCover event={event} sizes="(min-width: 1024px) 430px, 100vw" className="absolute inset-0 h-full" />
      </div>
      <div className="flex min-w-0 flex-col justify-center px-[18px] pb-[18px] pt-4 lg:px-[38px] lg:py-8">
        <p className="mb-1.5 flex flex-wrap gap-[7px] lg:mb-2">
          <span className={`${CHIP} bg-apc-gold text-ink`}>{state === 'live' ? 'Đang diễn ra' : capitalize(dayLabel(event.startAt))}</span>
          <span className={`${CHIP} bg-apc-blue-pale text-[#0B4A94]`}>{typeLabel(event.eventType)}</span>
        </p>
        {!isDateOnly(event) && <p className="font-display text-[44px] font-extrabold leading-[1.05] text-apc-gold lg:text-[62px]">{formatTime(event.startAt)}</p>}
        <h2 className="mb-2 mt-0.5 text-balance font-display text-[28px] font-extrabold leading-[1.05] [overflow-wrap:anywhere] lg:mb-3 lg:text-[38px]">
          <Link to={to} state={{ from }} className="text-paper hover:text-paper hover:underline">
            {shortTitle(event)}
          </Link>
        </h2>
        <p className="flex items-start gap-2 font-bold">
          <Icon name={!event.location && event.isOnline ? 'videocam' : 'location_on'} className="mt-0.5 text-[21px] text-apc-gold-soft" />
          {event.location ?? (event.isOnline ? 'Online' : 'Chưa có địa điểm')}, {who}
        </p>
        {seats && (
          <>
            <p className="mb-1.5 mt-3 flex justify-between gap-3 font-extrabold lg:mt-[18px]">
              <span>
                {event.registeredCount} trên {seats.capacity} bạn đã giữ chỗ
              </span>
              <span className="whitespace-nowrap text-apc-gold-soft">{seats.left > 0 ? `Còn ${seats.left} chỗ` : 'Hết chỗ'}</span>
            </p>
            <SeatBar taken={event.registeredCount} capacity={seats.capacity} />
          </>
        )}
        {note && <p className="mt-3 font-extrabold text-apc-gold-soft">{note}</p>}
        <div className="mt-3.5 flex flex-wrap items-center gap-x-[18px] gap-y-1 lg:mt-5">
          {state === 'open' ? (
            <>
              {/* Thành viên giữ chỗ một chạm ngay ở trang của buổi, không phải điền gì. */}
              <Link to={guardRedirect(user).action === 'allow' ? to : `${to}/register`} state={{ from }} className={buttonClass('primary', 'max-lg:w-full')}>
                Giữ chỗ cho mình
              </Link>
              <Link to={to} state={{ from }} className="inline-flex min-h-11 items-center text-[17px] font-extrabold text-paper underline decoration-2 underline-offset-[5px] hover:text-apc-gold-soft max-lg:hidden">
                Xem chi tiết
              </Link>
            </>
          ) : (
            <Link to={to} state={{ from }} className={buttonClass('gold', 'max-lg:w-full')}>
              Xem chi tiết
            </Link>
          )}
        </div>
      </div>
    </article>
  )
}
