import { Link, useSearchParams } from 'react-router-dom'

import { AsyncState } from '../../../../components/AsyncState'
import { buttonClass } from '../../../../components/buttonClass'
import { Icon } from '../../../../components/Icon'
import { Pagination } from '../../../../components/Pagination'
import { useApi } from '../../../../hooks/useApi'
import type { Page } from '../../../../lib/api'
import { yearLabel } from '../../../../lib/clubYear'
import { formatDayMonth } from '../../../../lib/format'
import { placeText } from '../../../admin/events/eventText'
import { ATTENDANCE_CHIPS, type PortalEventListItem } from '../types'

const PAGE_SIZE = 50

/** Tab Đã qua: các buổi theo năm học, mới nhất trước, kèm mình có mặt hay không. */
export function PastEvents() {
  const [params, setParams] = useSearchParams()
  const page = Math.max(1, Number(params.get('page')) || 1)
  const { data, loading, refreshing, error, reload } = useApi<Page<PortalEventListItem>>(`/portal/events?when=past&page=${page}&pageSize=${PAGE_SIZE}`, undefined, { keepPrevious: true })

  const years = new Map<number, PortalEventListItem[]>()
  for (const event of data?.items ?? []) years.set(event.year, [...(years.get(event.year) ?? []), event])
  const totalPages = Math.ceil((data?.total ?? 0) / PAGE_SIZE)

  return (
    <AsyncState
      loading={loading}
      refreshing={refreshing}
      error={error}
      empty={data?.items.length === 0}
      emptyText="Chưa có buổi nào đã qua"
      emptyNote="Sau buổi đầu tiên, tụi mình ghi lại ở đây để bạn xem."
      emptyAction={
        <Link to="/portal/events" className={buttonClass('outline')}>
          Xem buổi sắp tới
        </Link>
      }
      onRetry={reload}
    >
      {[...years]
        .sort(([a], [b]) => b - a)
        .map(([year, events]) => (
          <section key={year} className="mb-4">
            <h2 className="font-display text-[21px] font-bold leading-tight lg:text-[23px]">{yearLabel(year)}</h2>
            <ul className="lg:grid lg:grid-cols-2 lg:gap-x-10">
              {events.map((event) => (
                <PastRow key={event.id} event={event} />
              ))}
            </ul>
          </section>
        ))}
      {totalPages > 1 && (
        <Pagination
          currentPage={page}
          totalPages={totalPages}
          onPageChange={(next) => setParams(next > 1 ? { tab: 'past', page: String(next) } : { tab: 'past' })}
        />
      )}
    </AsyncState>
  )
}

function PastRow({ event }: { event: PortalEventListItem }) {
  const chip = ATTENDANCE_CHIPS[event.myAttendance]
  return (
    <li className="border-b border-[#D5DDE8]">
      <Link to={`/portal/events/${event.id}`} className="group flex min-h-[74px] items-center gap-3 px-1 py-2 max-sm:grid max-sm:grid-cols-[48px_minmax(0,1fr)_24px] max-sm:gap-y-1 text-ink no-underline hover:text-ink">
        <span className="w-14 shrink-0 font-extrabold text-muted max-sm:w-auto max-sm:self-start lg:w-[60px]">{formatDayMonth(event.startAt)}</span>
        <span className="min-w-0 flex-1">
          <b className="block font-extrabold leading-snug [overflow-wrap:anywhere] group-hover:underline">{event.title}</b>
          <span className="text-[14.5px] text-muted">{placeText(event)}</span>
        </span>
        <span className={`shrink-0 whitespace-nowrap max-sm:col-start-2 max-sm:justify-self-start rounded-[7px] px-[9px] py-0.5 text-[14px] font-extrabold ${chip.className}`}>{chip.label}</span>
        <Icon name="chevron_right" className="text-[22px] max-sm:col-start-3 max-sm:row-span-2 max-sm:row-start-1" />
      </Link>
    </li>
  )
}
