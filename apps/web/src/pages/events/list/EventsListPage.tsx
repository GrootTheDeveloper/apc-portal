import { Link, useLocation, useSearchParams } from 'react-router-dom'

import { AsyncState } from '../../../components/AsyncState'
import { Icon } from '../../../components/Icon'
import { Seo } from '../../../components/Seo'
import { useApi } from '../../../hooks/useApi'
import type { Page } from '../../../lib/api'
import { currentMonthKey, parseMonthKey } from '../../../lib/vnTime'
import type { EventListItem } from '../types'
import { EventCalendar } from './EventCalendar'
import { EventsHero } from './EventsHero'
import { PastEvents } from './PastEvents'
import { UpcomingEvents } from './UpcomingEvents'

/** PAGE-PUB-05: sự kiện công khai. Tab, loại, lịch, trang đều nằm trên URL (Sitemap §15.1). */
export function EventsListPage() {
  const [params] = useSearchParams()
  const { pathname, search } = useLocation()
  const from = `${pathname}${search}`
  const calendar = params.get('view') === 'calendar'
  const past = !calendar && params.get('tab') === 'past'
  const type = params.get('type') ?? ''

  // Tải hết buổi sắp tới một lần rồi lọc theo loại trên web, đổi loại không phải chờ.
  const events = useApi<Page<EventListItem>>(past || calendar ? null : '/public/events?when=upcoming&pageSize=100')
  const featured = events.data?.items.find((event) => event.status === 'PUBLISHED' && !event.isPostponed)

  return (
    <main>
      <Seo title={past ? 'Sự kiện đã qua' : 'Sự kiện'} description="Workshop, tech talk, training, giao lưu và cuộc thi của CLB APC. Sinh viên UMT nào cũng có thể tham gia." path="/events" />
      <EventsHero past={past} overlap={!!featured} />
      <div className="px-4 pb-4 md:px-8">
        <div className="mx-auto w-full max-w-container-max">
          {calendar ? <MonthView /> : past ? <PastEvents from={from} /> : <UpcomingEvents events={events} featured={featured} type={type} from={from} />}
        </div>
      </div>
    </main>
  )
}

function MonthView() {
  const [params, setParams] = useSearchParams()
  const { pathname, search } = useLocation()
  const month = parseMonthKey(params.get('month')) ? params.get('month')! : currentMonthKey()
  const { data, loading, refreshing, error, reload } = useApi<Page<EventListItem>>(`/public/events?month=${month}&pageSize=100`, undefined, { keepPrevious: true })
  return (
    <div className="pt-4 max-sm:flex max-sm:flex-col sm:pt-6 lg:pt-10">
      <Link to="/events" className="max-sm:order-last max-sm:mt-3 max-sm:self-center sm:mb-4 inline-flex min-h-11 items-center gap-1.5 text-[15.5px] font-extrabold text-apc-blue hover:underline">
        <Icon name="view_agenda" className="text-[20px]" />
        Xem theo danh sách
      </Link>
      <AsyncState loading={loading} refreshing={refreshing} error={error} empty={false} onRetry={reload}>
        <EventCalendar
          monthKey={month}
          day={Number(params.get('day'))}
          events={data?.items ?? []}
          from={`${pathname}${search}`}
          onMonthChange={(next) => setParams({ view: 'calendar', month: next })}
          onDayChange={(day) => setParams({ view: 'calendar', month, day: String(day) }, { replace: true })}
        />
        {data?.items.length === 0 && <p className="mt-5 text-center text-muted">Tháng này chưa có buổi nào, bạn xem thử tháng khác nhé.</p>}
      </AsyncState>
    </div>
  )
}
