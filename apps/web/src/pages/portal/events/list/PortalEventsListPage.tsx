import { useSearchParams } from 'react-router-dom'

import { AsyncState } from '../../../../components/AsyncState'
import { Button } from '../../../../components/Button'
import { EventCard } from '../../../../components/EventCard'
import { Pagination } from '../../../../components/Pagination'
import { useApi } from '../../../../hooks/useApi'
import type { Page } from '../../../../lib/api'
import { addMonths, currentMonthKey, monthKeyLabel, parseMonthKey } from '../../../../lib/vnTime'
import { EVENT_TYPES } from '../../../events/types'
import type { PortalEventListItem } from '../types'
import { PortalEventCalendar } from './PortalEventCalendar'
import { PortalEventPanel } from './PortalEventPanel'

const PAGE_SIZE = 20

const NAV_BUTTON = 'inline-flex min-h-11 items-center justify-center rounded-lg px-4 font-bold text-ink shadow-[inset_0_0_0_1px_#9FB0C6] hover:text-apc-blue'

/**
 * PAGE-MEM-04 — lịch và danh sách sự kiện cho thành viên (E5). Lịch tháng là chế độ mặc định (khớp Lich.dc.html): bấm một sự kiện
 * là đổi khung chi tiết bên phải (?event=); "Xem chi tiết" mở modal. Danh sách còn lại ở ?view=list. Tháng, loại, trang lưu trên URL.
 */
export function PortalEventsListPage() {
  const [searchParams, setSearchParams] = useSearchParams()

  const view = searchParams.get('view') === 'list' ? 'list' : 'calendar'
  const type = searchParams.get('type') ?? ''
  const page = Math.max(1, Number(searchParams.get('page')) || 1)
  const month = parseMonthKey(searchParams.get('month')) ? searchParams.get('month')! : currentMonthKey()
  const eventParam = searchParams.get('event')

  const updateParams = (changes: Record<string, string | null>, replace = false) => {
    const next = new URLSearchParams(searchParams)
    for (const [key, value] of Object.entries(changes)) {
      if (value === null || value === '') next.delete(key)
      else next.set(key, value)
    }
    setSearchParams(next, { replace })
  }

  const query = new URLSearchParams()
  if (view === 'calendar') {
    query.set('month', month)
    query.set('pageSize', '100')
  } else {
    query.set('page', String(page))
    query.set('pageSize', String(PAGE_SIZE))
  }
  if (type) query.set('type', type)
  const events = useApi<Page<PortalEventListItem>>(`/portal/events?${query}`, undefined, { keepPrevious: true })

  // Danh sách giữ thứ tự của API (sắp diễn ra trước, đã qua sau).
  const loaded = events.data?.items ?? []
  const items = view === 'list' ? loaded : [...loaded].sort((a, b) => a.startAt.localeCompare(b.startAt))
  const total = events.data?.total ?? 0
  const isFiltered = type !== ''
  const listEmpty = !events.loading && !events.error && items.length === 0
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE))

  // Sự kiện đang chọn: ?event= nếu nằm trong tháng, không thì sự kiện sắp diễn ra gần nhất, không có nữa thì sự kiện đầu tháng.
  const now = new Date().toISOString()
  const selectedId =
    items.find((event) => event.id === eventParam)?.id ??
    (items.find((event) => event.status === 'PUBLISHED' && event.endAt >= now) ?? items[0])?.id ??
    null

  // Lọc loại và đổi kiểu xem nằm gọn cạnh tiêu đề để lưới tháng bắt đầu ngay dưới.
  const tools = (
    <div className="flex flex-wrap items-center gap-3">
      <select
        aria-label="Lọc theo loại sự kiện"
        value={type}
        onChange={(e) => updateParams({ type: e.target.value || null, page: null, event: null })}
        className="min-h-11 rounded-lg bg-paper px-3 text-[15px] font-bold text-ink shadow-[inset_0_0_0_1px_#9FB0C6]"
      >
        <option value="">Mọi loại</option>
        {EVENT_TYPES.map((eventType) => (
          <option key={eventType}>{eventType}</option>
        ))}
      </select>
      <button
        type="button"
        onClick={() => updateParams({ view: view === 'list' ? null : 'list', page: null, event: null })}
        className="min-h-11 text-[15px] font-bold text-apc-blue hover:underline"
      >
        {view === 'list' ? 'Xem dạng lịch' : 'Xem dạng danh sách'}
      </button>
    </div>
  )

  if (view === 'list') {
    return (
      <main>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <h1 className="font-display text-[28px] font-bold leading-tight">Sự kiện của CLB</h1>
          {tools}
        </div>
        <AsyncState
          loading={events.loading}
          error={events.error}
          refreshing={events.refreshing}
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
          <div className="grid grid-cols-2 gap-x-3 gap-y-5 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 max-sm:[&_.right-3]:bottom-3 max-sm:[&_.right-3]:top-auto [&_.photo]:rounded-md [&_h3]:text-[16px] [&_p]:mt-1 [&_p]:text-[13px]">
            {items.map((event) => (
              <EventCard
                key={event.id}
                slug={event.slug}
                title={event.title}
                eventType={event.eventType}
                startAt={event.startAt}
                endAt={event.endAt}
                location={event.location}
                isOnline={event.isOnline}
                coverImageUrl={event.coverImageUrl}
                status={event.status}
                to={`/portal/events/${event.id}`}
              />
            ))}
          </div>
          {totalPages > 1 && (
            <Pagination
              currentPage={page}
              totalPages={totalPages}
              onPageChange={(nextPage) => updateParams({ page: nextPage <= 1 ? null : String(nextPage) })}
            />
          )}
        </AsyncState>
      </main>
    )
  }

  return (
    <main className="flex flex-wrap items-start gap-6">
      <section className="min-w-0 flex-[999_1_560px]">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <h1 className="font-display text-[28px] font-bold leading-tight">{monthKeyLabel(month)}</h1>
          <div className="mr-auto">{tools}</div>
          <div className="flex gap-1.5">
            <button type="button" className={NAV_BUTTON} onClick={() => updateParams({ month: addMonths(month, -1), event: null })}>
              Trước
            </button>
            <button type="button" className={NAV_BUTTON} onClick={() => updateParams({ month: null, event: null })}>
              Tháng này
            </button>
            <button type="button" className={NAV_BUTTON} onClick={() => updateParams({ month: addMonths(month, 1), event: null })}>
              Sau
            </button>
          </div>
        </div>
        <AsyncState loading={events.loading} error={events.error} refreshing={events.refreshing} empty={false} onRetry={events.reload}>
          <PortalEventCalendar
            monthKey={month}
            events={items}
            selectedId={selectedId}
            onSelect={(id) => updateParams({ event: id }, true)}
          />
        </AsyncState>
      </section>
      <aside className="w-full min-w-0 flex-[1_1_300px] max-lg:basis-full lg:max-w-[380px]">
        {events.data && <PortalEventPanel eventId={selectedId} />}
      </aside>
    </main>
  )
}
