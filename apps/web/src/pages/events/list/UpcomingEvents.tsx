import { Link } from 'react-router-dom'

import { AsyncState } from '../../../components/AsyncState'
import { buttonClass, pillClass } from '../../../components/buttonClass'
import { EventCard } from '../../../components/EventCard'
import { Icon } from '../../../components/Icon'
import type { useApi } from '../../../hooks/useApi'
import type { Page } from '../../../lib/api'
import { eventIcon } from '../../../lib/eventVisual'
import { vnParts } from '../../../lib/format'
import { typeLabel } from '../text'
import { CONTEST_TYPE, type EventListItem } from '../types'
import { RecentEvents } from './PastEvents'
import { FeaturedEvent, featuredClass } from './FeaturedEvent'

const TYPES = ['Workshop', 'Tech Talk', 'Training', 'Giao lưu', CONTEST_TYPE]

type Props = {
  events: ReturnType<typeof useApi<Page<EventListItem>>>
  featured: EventListItem | undefined
  type: string
  from: string
}

/** Tab Sắp tới: buổi gần nhất, lọc theo loại, các buổi còn lại, rồi tới cuộc thi. */
export function UpcomingEvents({ events: { data, loading, error, reload }, featured, type, from }: Props) {
  const all = data?.items ?? []
  // Lọc theo loại thì mọi buổi khớp vào lưới; xem tất cả thì buổi gần nhất và cuộc thi đã có chỗ riêng.
  const contests = type ? [] : all.filter((event) => event !== featured && event.eventType === CONTEST_TYPE && event.status === 'PUBLISHED' && !event.isPostponed)
  const grid = all.filter((event) => (type ? event.eventType === type : event !== featured && !contests.includes(event)))

  return (
    <>
      {loading && <div aria-hidden className={`${featuredClass} animate-pulse`} />}
      {featured && <FeaturedEvent event={featured} from={from} />}
      {data && all.length === 0 && (
        <>
          <div className="mt-6 flex items-center gap-4 rounded-[20px] bg-apc-gold-pale px-5 py-4 lg:mt-10 lg:gap-6 lg:px-7">
            <img alt="" src="/assets/mascot/nang_hop.webp" width={120} height={110} className="h-[84px] w-auto shrink-0 lg:h-[104px]" />
            <p>
              <b className="block font-display text-[21px] font-bold leading-tight lg:text-[26px]">Tụi mình đang chuẩn bị buổi mới</b>
              Khi có lịch, tụi mình sẽ đăng ở đây. Trong lúc chờ, bạn xem lại vài buổi gần đây nhé.
            </p>
          </div>
          <RecentEvents from={from} />
        </>
      )}
      <div className={`pt-6 lg:pt-10 ${data && all.length === 0 ? 'hidden' : ''}`}>
        <AsyncState
          loading={loading}
          skeleton="cards"
          error={error}
          empty={false}
          onRetry={reload}
        >
          <div className="flex items-center justify-between gap-x-5 gap-y-1 max-lg:flex-wrap">
            <nav aria-label="Lọc theo loại sự kiện" className="flex gap-2 max-lg:-mx-4 max-lg:max-w-[100vw] max-lg:overflow-x-auto max-lg:px-4 max-lg:py-1 max-lg:[scrollbar-width:none]">
              {['', ...TYPES].map((value) => (
                <Link
                  key={value}
                  to={value ? `/events?type=${encodeURIComponent(value)}` : '/events'}
                  preventScrollReset
                  aria-current={type === value ? 'true' : undefined}
                  className={`${pillClass(type === value)} !min-h-11 shrink-0 whitespace-nowrap !px-[15px]`}
                >
                  {value ? typeLabel(value) : 'Tất cả'}
                </Link>
              ))}
            </nav>
            <Link to="/events?view=calendar" className="inline-flex min-h-11 shrink-0 items-center gap-1.5 text-[15.5px] font-extrabold text-apc-blue hover:underline">
              <Icon name="calendar_month" className="text-[20px]" />
              Xem theo lịch
            </Link>
          </div>
          {grid.length > 0 && (
            <ul className="mt-3 grid gap-x-[22px] gap-y-[18px] sm:grid-cols-2 sm:gap-y-[26px] lg:mt-[26px] lg:grid-cols-3">
              {grid.map((event) => (
                <li key={event.slug} className="min-w-0">
                  <EventCard event={event} linkState={{ from }} />
                </li>
              ))}
            </ul>
          )}
          {type && grid.length === 0 && (
            <div className="py-12 text-center">
              <p className="font-display text-[22px] font-bold">Chưa có buổi {typeLabel(type)} nào sắp tới</p>
              <p className="mb-4 text-muted">Bạn xem thử các buổi khác của tụi mình nhé.</p>
              <Link to="/events" preventScrollReset className={buttonClass('outline')}>
                Xem tất cả
              </Link>
            </div>
          )}
          {contests.map((event) => (
            <Contest key={event.slug} event={event} />
          ))}
        </AsyncState>
      </div>
    </>
  )
}

function Contest({ event }: { event: EventListItem }) {
  return (
    <section className="relative mt-6 flex items-center gap-[34px] rounded-[20px] bg-apc-blue px-[18px] py-[18px] text-paper lg:mt-[92px] lg:py-[26px] lg:pl-[34px] lg:pr-9">
      <img
        alt=""
        loading="lazy"
        src={eventIcon(CONTEST_TYPE).src}
        width={239}
        height={220}
        className="pointer-events-none h-[214px] w-auto shrink-0 max-lg:absolute max-lg:bottom-3.5 max-lg:right-2 max-lg:h-[112px] lg:-mb-2.5 lg:-mt-[78px]"
      />
      <div className="relative min-w-0 flex-1 lg:flex lg:items-center lg:gap-[34px]">
        <div className="min-w-0 flex-1">
          <p className="font-code text-[15px] font-bold text-apc-gold-pale">
            <span aria-hidden className="opacity-60">
              {'// '}
            </span>
            cuộc thi
          </p>
          <h2 className="mb-1.5 mt-0.5 text-balance font-display text-[27px] font-extrabold leading-[1.05] tracking-[-0.02em] [overflow-wrap:anywhere] lg:text-[44px]">{event.title}</h2>
          <p className="font-bold max-lg:pr-[118px] lg:text-[18px]">
            <span className="lg:hidden">Tháng {vnParts(event.startAt).month}. </span>
            <span className="max-lg:hidden">
              Diễn ra vào tháng {vnParts(event.startAt).month}
              {event.qualifierStartAt && ', gồm vòng sơ loại và chung kết'}.{' '}
            </span>
            {event.summary}
          </p>
        </div>
        <Link to={`/contests/${event.slug}`} className={buttonClass('gold', 'max-lg:mt-3.5 lg:!min-h-14 lg:shrink-0 lg:!text-[18px]')}>
          Xem cuộc thi
          <Icon name="arrow_forward" className="text-[21px] max-lg:hidden" />
        </Link>
      </div>
    </section>
  )
}
