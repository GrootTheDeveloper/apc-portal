import { Link } from 'react-router-dom'

import { seatsLabel } from '../lib/eventVisual'
import { vnParts } from '../lib/format'
import { EventCover } from '../pages/portal/events/EventCover'
import { eventTime, typeLabel } from '../pages/events/text'
import { type EventListItem, seatChip } from '../pages/events/types'

type EventCardProps = {
  event: Pick<EventListItem, 'slug' | 'title' | 'eventType' | 'status' | 'startAt' | 'endAt' | 'location' | 'isOnline' | 'coverImageUrl'> & Partial<EventListItem>
  /** Gắn ngữ cảnh danh sách để nút về từ chi tiết giữ nguyên bộ lọc (Sitemap §15.3). */
  linkState?: { from: string }
  /** chiều cao bìa trên màn rộng */
  coverClass?: string
}

/** Nơi có đủ thông tin chỗ thì ghi chỗ còn; kết quả tìm kiếm chỉ có tình trạng buổi. */
const chipOf = (event: EventCardProps['event']) =>
  event.registeredCount === undefined ? seatsLabel({ ...event, capacity: null, registeredCount: 0 }) : seatChip(event as EventListItem)

/** Một buổi trong danh sách: thẻ có bìa trên màn rộng, một dòng với bìa nhỏ trên điện thoại. */
export function EventCard({ event, linkState, coverClass = 'sm:h-[230px]' }: EventCardProps) {
  const { day, month } = vnParts(event.startAt)
  const chip = chipOf(event)
  const place = event.location ?? (event.isOnline ? 'Online' : null)
  const off = event.status !== 'PUBLISHED' || event.isPostponed
  return (
    <Link to={`/events/${event.slug}`} state={linkState} className="group flex min-w-0 items-center gap-3.5 text-ink hover:text-ink sm:block">
      <span className="relative block w-[116px] shrink-0 overflow-hidden rounded-2xl sm:w-auto sm:rounded-[20px]">
        <EventCover event={event} compact lazy sizes="(min-width: 1024px) 400px, (min-width: 640px) 50vw, 116px" className={`h-28 ${coverClass} ${off ? 'opacity-60 grayscale' : ''}`} />
        <span aria-hidden className="absolute left-[7px] top-[7px] w-11 rounded-[9px] bg-paper pb-[3px] pt-1 text-center sm:left-3.5 sm:top-3.5 sm:w-[62px] sm:rounded-xl sm:pb-[5px] sm:pt-1.5">
          <b className="block font-display text-[20px] font-extrabold leading-[0.95] sm:text-[30px]">{String(day).padStart(2, '0')}</b>
          <span className="block text-[12px] font-extrabold leading-tight sm:text-[13.5px] sm:leading-normal">Th{month}</span>
        </span>
      </span>
      <div className="min-w-0 flex-1 sm:px-0.5 sm:pt-[13px]">
        <p className="font-code text-[13.5px] font-bold lowercase text-apc-blue max-sm:hidden">{typeLabel(event.eventType)}</p>
        <h3 className="text-balance font-display text-[18.5px] font-bold leading-[1.12] [overflow-wrap:anywhere] group-hover:text-apc-red sm:mb-1.5 sm:mt-0.5 sm:text-[22px]">{event.title}</h3>
        <p className="text-[15px] leading-[1.45] max-sm:mt-0.5 max-sm:text-muted sm:text-[16px] sm:font-bold sm:leading-normal">
          <span className="sr-only">
            Ngày {day}/{month}.{' '}
          </span>
          {eventTime(event)}
          {place && <span className="sm:hidden">, {place}</span>}
        </p>
        {place && <p className="text-muted [overflow-wrap:anywhere] max-sm:hidden">{place}</p>}
        {chip && <p className={`mt-1.5 inline-block whitespace-nowrap rounded-[7px] px-[9px] py-0.5 text-[14px] font-extrabold sm:mt-2 ${chip.className}`}>{chip.label}</p>}
      </div>
    </Link>
  )
}
