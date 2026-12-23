import { Link, useSearchParams } from 'react-router-dom'

import { AsyncState } from '../../../components/AsyncState'
import { buttonClass } from '../../../components/buttonClass'
import { Loading } from '../../../components/Loading'
import { EventCover } from '../../portal/events/EventCover'
import { Pagination } from '../../../components/Pagination'
import { useApi } from '../../../hooks/useApi'
import type { Page } from '../../../lib/api'
import { yearLabel } from '../../../lib/clubYear'
import { pastDate, turnout, typeLabel } from '../text'
import type { EventListItem } from '../types'

const PAGE_SIZE = 50

/** Tab Đã qua: các buổi theo năm học, mới nhất trước, mỗi buổi dẫn tới bài kể lại. */
export function PastEvents({ from }: { from: string }) {
  const [params, setParams] = useSearchParams()
  const page = Math.max(1, Number(params.get('page')) || 1)
  const { data, loading, refreshing, error, reload } = useApi<Page<EventListItem>>(`/public/events?when=past&page=${page}&pageSize=${PAGE_SIZE}`, undefined, { keepPrevious: true })

  const years = new Map<number, EventListItem[]>()
  for (const event of data?.items ?? []) years.set(event.year, [...(years.get(event.year) ?? []), event])
  const totalPages = Math.ceil((data?.total ?? 0) / PAGE_SIZE)

  return (
    <div className="pt-7 lg:pt-[60px]">
      <AsyncState
        loading={loading}
        refreshing={refreshing}
        error={error}
        empty={data?.items.length === 0}
        emptyText="Chưa có buổi nào đã qua"
        emptyNote="Buổi nào xong, bạn sẽ xem lại được ở đây."
        emptyAction={
          <Link to="/events" className={buttonClass('outline')}>
            Xem buổi sắp tới
          </Link>
        }
        onRetry={reload}
      >
        <div className="grid gap-12 lg:gap-16">
          {[...years]
            .sort(([a], [b]) => b - a)
            .map(([year, events]) => (
              <section key={year}>
                <h2 className="mb-3 font-display text-[31px] font-extrabold leading-[1.04] tracking-[-0.02em] lg:mb-6 lg:text-[44px]">
                  Năm học <span className="text-apc-red">{yearLabel(year)}</span>
                </h2>
                <ul className={gridClass}>
                  {events.map((event) => (
                    <li key={event.slug} className="min-w-0">
                      <PastCard event={event} from={from} />
                    </li>
                  ))}
                </ul>
              </section>
            ))}
        </div>
        {totalPages > 1 && (
          <div className="mt-8">
            <Pagination currentPage={page} totalPages={totalPages} onPageChange={(next) => setParams(next > 1 ? { tab: 'past', page: String(next) } : { tab: 'past' })} />
          </div>
        )}
      </AsyncState>
    </div>
  )
}

/** Một buổi đã qua: ảnh thật của buổi, ngày, tên và số bạn tham gia. */
function PastCard({ event, from }: { event: EventListItem; from: string }) {
  const note = turnout(event)
  return (
    <Link to={event.recapSlug ? `/news/${event.recapSlug}` : `/events/${event.slug}`} state={{ from }} className="group flex h-full min-w-0 flex-col text-ink hover:text-ink">
      <span className="relative block overflow-hidden rounded-[20px]">
        <EventCover event={event} compact lazy sizes="(min-width: 1024px) 460px, (min-width: 640px) 50vw, 100vw" className="h-[190px] transition-transform duration-300 group-hover:scale-[1.03] motion-reduce:transform-none lg:h-[230px]" />
        <b className="absolute left-3 top-3 rounded-xl bg-paper px-3 py-1 font-display text-[17px] font-extrabold">{pastDate(event)}</b>
      </span>
      <span className="px-0.5 pt-3">
        <span className="block font-code text-[13.5px] font-bold lowercase text-apc-blue">{typeLabel(event.eventType)}</span>
        <b className="mt-0.5 block text-balance font-display text-[21px] font-bold leading-[1.14] [overflow-wrap:anywhere] group-hover:text-apc-red lg:text-[23px]">{event.title}</b>
        {note && <span className="mt-1 block text-muted">{note}</span>}
        {event.recapSlug && <span className="mt-1 block font-extrabold text-apc-red">Đọc bài kể lại →</span>}
      </span>
    </Link>
  )
}

const gridClass = 'grid gap-x-[22px] gap-y-8 sm:grid-cols-2 lg:grid-cols-3 lg:gap-y-10'

/** Vài buổi gần nhất, hiện ở tab Sắp tới khi chưa có buổi mới. */
export function RecentEvents({ from }: { from: string }) {
  const { data, loading } = useApi<Page<EventListItem>>('/public/events?when=past&pageSize=6')
  const items = data?.items ?? []
  // Giữ chỗ lúc chờ, để dải mời và chân trang bên dưới không hiện ra rồi bị đẩy đi.
  if (loading) return <Loading />
  if (items.length === 0) return null
  return (
    <section className="pt-10 lg:pt-14">
      <div className="mb-4 flex flex-wrap items-end justify-between gap-x-5 lg:mb-6">
        <h2 className="font-display text-[31px] font-extrabold leading-[1.04] tracking-[-0.02em] lg:text-[44px]">
          Tụi mình <span className="text-apc-red">vừa làm</span>
        </h2>
        <Link to="/events?tab=past" className="inline-flex min-h-11 items-center font-extrabold text-apc-red underline decoration-2 underline-offset-4 hover:text-apc-red-deep">
          Xem mọi buổi đã qua →
        </Link>
      </div>
      <ul className={gridClass}>
        {items.map((event) => (
          <li key={event.slug} className="min-w-0">
            <PastCard event={event} from={from} />
          </li>
        ))}
      </ul>
    </section>
  )
}
