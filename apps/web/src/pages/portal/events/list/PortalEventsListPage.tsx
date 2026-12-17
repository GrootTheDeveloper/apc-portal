import { useSearchParams } from 'react-router-dom'

import { AdminPanel } from '../../../../components/AdminPanel'
import { AsyncState } from '../../../../components/AsyncState'
import { Button } from '../../../../components/Button'
import { EventCard } from '../../../../components/EventCard'
import { Pagination } from '../../../../components/Pagination'
import { pillClass } from '../../../../components/buttonClass'
import { useApi } from '../../../../hooks/useApi'
import type { Page } from '../../../../lib/api'
import { currentMonthKey } from '../../../../lib/vnTime'
import { EventCalendar } from '../../../events/list/EventCalendar'
import { EVENT_TYPES } from '../../../events/types'
import type { PortalEventListItem } from '../types'

const PAGE_SIZE = 20

const VIEWS = [
  { key: 'list', label: 'Danh sách' },
  { key: 'calendar', label: 'Lịch tháng' },
] as const

/**
 * PAGE-MEM-04 — danh sách và lịch sự kiện cho thành viên (E5): gồm cả sự kiện nội bộ người đó được xem
 * (toàn CLB và ban mình). Hai chế độ xem, bộ lọc, phân trang và tháng đều lưu trên URL như trang công khai.
 */
export function PortalEventsListPage() {
  const [searchParams, setSearchParams] = useSearchParams()

  const view = searchParams.get('view') === 'calendar' ? 'calendar' : 'list'
  const type = searchParams.get('type') ?? ''
  const page = Math.max(1, Number(searchParams.get('page')) || 1)
  const month = searchParams.get('month') ?? currentMonthKey()

  const updateParams = (changes: Record<string, string | null>) => {
    const next = new URLSearchParams(searchParams)
    for (const [key, value] of Object.entries(changes)) {
      if (value === null || value === '') next.delete(key)
      else next.set(key, value)
    }
    setSearchParams(next)
  }

  // Chế độ lịch lấy cả tháng hiện tại (?month=), chế độ danh sách lấy từng trang (?page=); cả hai lọc theo ?type=.
  const query = new URLSearchParams()
  if (view === 'calendar') {
    query.set('month', month)
    query.set('pageSize', '100')
  } else {
    query.set('page', String(page))
    query.set('pageSize', String(PAGE_SIZE))
  }
  if (type) query.set('type', type)
  const events = useApi<Page<PortalEventListItem>>(`/portal/events?${query}`)

  const items = events.data?.items ?? []
  const total = events.data?.total ?? 0
  const isFiltered = type !== ''
  const listEmpty = !events.loading && !events.error && items.length === 0
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE))

  const filters = [{ label: 'Tất cả', value: '' }, ...EVENT_TYPES.map((eventType) => ({ label: eventType, value: eventType }))]

  return (
    <main>
      <h1 className="sr-only">Sự kiện của CLB</h1>
      <AdminPanel
        filters={
          <div role="group" aria-label="Lọc theo loại sự kiện" className="flex flex-wrap gap-1">
            {filters.map((filter) => (
              <button
                key={filter.label}
                type="button"
                aria-pressed={type === filter.value}
                onClick={() => updateParams({ type: filter.value || null, page: null })}
                className={pillClass(type === filter.value)}
              >
                {filter.label}
              </button>
            ))}
          </div>
        }
        actions={
          <div role="group" aria-label="Chế độ xem" className="flex gap-1">
            {VIEWS.map(({ key, label }) => (
              <button
                key={key}
                type="button"
                aria-pressed={view === key}
                onClick={() => updateParams({ view: key === 'list' ? null : key, page: null })}
                className={pillClass(view === key)}
              >
                {label}
              </button>
            ))}
          </div>
        }
      >
        {view === 'calendar' ? (
          <AsyncState loading={events.loading} error={events.error} empty={false} onRetry={events.reload}>
            <div className="admin-body [&_h2]:text-[18px]">
              {listEmpty && <p className="mb-2 text-muted">Không có sự kiện nào{isFiltered ? ' khớp bộ lọc' : ''} trong tháng này.</p>}
              <EventCalendar
                monthKey={month}
                events={items}
                onMonthChange={(nextMonth) => updateParams({ month: nextMonth })}
                to={(event) => `/portal/events/${event.id}`}
              />
            </div>
          </AsyncState>
        ) : (
          <AsyncState
            loading={events.loading}
            error={events.error}
            empty={listEmpty}
            emptyText={isFiltered ? 'Không có sự kiện nào khớp bộ lọc.' : 'Chưa có sự kiện nào.'}
            emptyAction={
              isFiltered && (
                <Button variant="outline" onClick={() => updateParams({ type: null, page: null })}>
                  Xóa bộ lọc
                </Button>
              )
            }
            onRetry={events.reload}
          >
            {/* Thẻ chung với trang công khai, thu nhỏ theo khung portal. */}
            <div className="admin-body grid grid-cols-2 gap-x-3 gap-y-5 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 max-sm:[&_.right-3]:bottom-3 max-sm:[&_.right-3]:top-auto [&_.photo]:rounded-md [&_h3]:text-[16px] [&_p]:mt-1 [&_p]:text-[13px]">
              {items.map((event) => (
                <EventCard
                  key={event.id}
                  slug={event.slug}
                  title={event.title}
                  eventType={event.eventType}
                  startAt={event.startAt}
                  endAt={event.endAt}
                  location={event.location}
                  onlineUrl={event.onlineUrl}
                  coverImageUrl={event.coverImageUrl}
                  status={event.status}
                  to={`/portal/events/${event.id}`}
                />
              ))}
            </div>
            {totalPages > 1 && (
              <div className="admin-body">
                <Pagination
                  currentPage={page}
                  totalPages={totalPages}
                  onPageChange={(nextPage) => updateParams({ page: nextPage <= 1 ? null : String(nextPage) })}
                />
              </div>
            )}
          </AsyncState>
        )}
      </AdminPanel>
    </main>
  )
}
