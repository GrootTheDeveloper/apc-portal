import { Link, useSearchParams } from 'react-router-dom'

import { AsyncState } from '../../../components/AsyncState'
import { buttonClass } from '../../../components/buttonClass'
import { Icon } from '../../../components/Icon'
import { Pagination } from '../../../components/Pagination'
import { useApi } from '../../../hooks/useApi'
import type { Page } from '../../../lib/api'
import { yearLabel } from '../../../lib/clubYear'
import { pastDate, turnout } from '../text'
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
        emptyNote="Sau buổi đầu tiên, tụi mình sẽ kể lại ở đây để bạn xem."
        emptyAction={
          <Link to="/events" className={buttonClass('outline')}>
            Xem buổi sắp tới
          </Link>
        }
        onRetry={reload}
      >
        <div className="grid gap-8 lg:gap-10">
          {[...years]
            .sort(([a], [b]) => b - a)
            .map(([year, events]) => (
              <section key={year}>
                <h2 className="mb-3 font-display text-[31px] font-extrabold leading-[1.04] tracking-[-0.02em] lg:mb-6 lg:text-[44px]">
                  Năm học <span className="text-apc-red">{yearLabel(year)}</span>
                </h2>
                <ul>
                  {events.map((event) => (
                    <PastRow key={event.slug} event={event} from={from} />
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

function PastRow({ event, from }: { event: EventListItem; from: string }) {
  const [date, note] = [pastDate(event), turnout(event)]
  return (
    <li className="border-t border-[#D5DDE8]">
      <Link
        to={event.recapSlug ? `/news/${event.recapSlug}` : `/events/${event.slug}`}
        state={{ from }}
        className="group flex min-h-[72px] items-center gap-3 py-2.5 text-ink hover:text-ink lg:grid lg:grid-cols-[230px_minmax(0,1fr)_250px_170px] lg:gap-5"
      >
        <b className="font-display text-[22px] font-extrabold leading-[1.05] max-lg:hidden">{date}</b>
        <span className="min-w-0 flex-1">
          <b className="block font-display text-[19px] font-bold leading-[1.12] [overflow-wrap:anywhere] group-hover:underline lg:text-[22px]">{event.title}</b>
          <span className="text-[15px] text-muted lg:hidden">{[date, note].filter(Boolean).join(', ')}</span>
        </span>
        <span className="max-lg:hidden">{note}</span>
        <span className="whitespace-nowrap font-extrabold text-apc-red">
          <span className="max-lg:sr-only">{event.recapSlug ? 'Đọc tổng kết →' : 'Xem buổi này →'}</span>
          <Icon name="chevron_right" className="text-[24px] lg:hidden" />
        </span>
      </Link>
    </li>
  )
}
