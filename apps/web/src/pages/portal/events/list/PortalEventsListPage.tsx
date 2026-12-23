import { useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'

import { AsyncState } from '../../../../components/AsyncState'
import { Button } from '../../../../components/Button'
import { DateBox } from '../../../../components/DateBox'
import { Icon } from '../../../../components/Icon'
import { SubTabs } from '../../../../components/SubTabs'
import { useApi } from '../../../../hooks/useApi'
import { useToast } from '../../../../hooks/useToast'
import { api, ApiError, type Page } from '../../../../lib/api'
import { formatTime } from '../../../../lib/format'
import { downloadIcs } from '../../../../lib/ics'
import { addMonths, currentMonthKey, monthKeyOf, parseMonthKey } from '../../../../lib/vnTime'
import { eventLook, isComing, seatClause } from '../eventLook'
import type { PortalEventListItem } from '../types'
import { PastEvents } from './PastEvents'
import { PortalEventCalendar } from './PortalEventCalendar'
import { PortalEventPanel } from './PortalEventPanel'

const TABS = [
  { to: '/portal/events', label: 'Sắp tới' },
  { to: '/portal/events?tab=past', label: 'Đã qua' },
]

const ARROW = 'grid h-11 w-11 place-items-center rounded-xl bg-soft text-ink hover:bg-apc-blue-pale'

/** PAGE-MEM-04: Sắp tới là lưới tháng (`?month=`, `?event=`), Đã qua là danh sách theo năm học (`?tab=past`). */
export function PortalEventsListPage() {
  const [params] = useSearchParams()
  const past = params.get('tab') === 'past'
  return (
    <main>
      {past ? (
        <>
          <div className="mb-2.5 lg:mb-3.5">
            <Head />
          </div>
          <PastEvents />
        </>
      ) : (
        <Calendar />
      )}
    </main>
  )
}

const Head = () => (
  <div className="max-sm:w-full max-sm:[&>.sub-tabs]:w-full lg:flex lg:items-end lg:gap-6">
    <h1 className="portal-title max-lg:sr-only lg:!mb-0">Sự kiện</h1>
    <SubTabs label="Sự kiện" tabs={TABS} />
  </div>
)

function Calendar() {
  const [params, setParams] = useSearchParams()
  const [now] = useState(() => new Date())
  const thisMonth = currentMonthKey()
  const month = parseMonthKey(params.get('month')) ? params.get('month')! : thisMonth
  const events = useApi<Page<PortalEventListItem>>(`/portal/events?month=${month}&pageSize=100`, undefined, { keepPrevious: true })
  // Đang chờ tháng mới thì dữ liệu còn là của tháng cũ.
  const items = (events.data?.items ?? []).filter((event) => monthKeyOf(event.startAt) === month)

  // Đang xem buổi nào: buổi trên URL, không có thì buổi gần nhất chưa xong, hết buổi thì buổi vừa qua.
  const selected = items.find((event) => event.id === params.get('event')) ?? items.find((event) => isComing(event, now)) ?? items.at(-1) ?? null
  const rest = items.filter((event) => event.id !== selected?.id && isComing(event, now))

  const goTo = (key: string) => setParams(key === thisMonth ? {} : { month: key })
  const select = (id: string) => setParams({ ...(month === thisMonth ? {} : { month }), event: id }, { replace: true })
  const { year, month: monthNumber } = parseMonthKey(month)!

  return (
    <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_350px] lg:items-start lg:gap-[26px] xl:grid-cols-[minmax(0,1fr)_370px]">
      <section className="min-w-0">
        <div className="mb-2.5 flex flex-wrap items-center justify-between gap-x-3 gap-y-1 lg:mb-3.5">
          <Head />
          <div className="flex items-center gap-1.5 max-sm:w-full">
            <h2 aria-live="polite" className="mr-auto font-display text-[25px] font-extrabold leading-tight sm:mr-1 sm:text-[26px]">
              Tháng {monthNumber}, {year}
            </h2>
            <button type="button" aria-label="Tháng trước" className={ARROW} onClick={() => goTo(addMonths(month, -1))}>
              <Icon name="chevron_left" />
            </button>
            <button type="button" aria-label="Tháng sau" className={ARROW} onClick={() => goTo(addMonths(month, 1))}>
              <Icon name="chevron_right" />
            </button>
            <Button type="button" variant="outline" className={month === thisMonth ? 'max-sm:hidden' : ''} onClick={() => goTo(thisMonth)}>
              Hôm nay
            </Button>
          </div>
        </div>
        <AsyncState loading={events.loading} error={events.error} refreshing={events.refreshing} empty={false} onRetry={events.reload}>
          <PortalEventCalendar monthKey={month} events={items} selected={selected} now={now} onSelect={select} />
        </AsyncState>
        <div className="max-lg:hidden">
          <CalendarFile />
        </div>
      </section>
      {events.data && (
        <aside className="min-w-0">
          {selected ? (
            <PortalEventPanel event={selected} now={now} />
          ) : (
            !events.refreshing && <p className="rounded-2xl bg-soft px-[18px] py-4 text-muted">Tháng này chưa có buổi nào. Bạn xem thử tháng khác nhé.</p>
          )}
          {rest.length > 0 && (
            <section className="mt-4 lg:mt-6">
              <h2 className="mb-2 font-display text-[21px] font-bold leading-tight">Các buổi còn lại trong tháng</h2>
              <ul className="grid gap-[11px]">
                {rest.map((event) => (
                  <li key={event.id}>
                    <Link to={`/portal/events/${event.id}`} className="group flex items-center gap-3 text-ink no-underline hover:text-ink">
                      <DateBox date={event.startAt} className={eventLook(event.eventType).box} />
                      <span className="min-w-0">
                        <b className="block text-[15.5px] font-extrabold [overflow-wrap:anywhere] group-hover:underline">{event.title}</b>
                        <span className="text-[14.5px] text-muted">
                          {formatTime(event.startAt)}
                          {event.location ? ` tại ${event.location}` : event.isOnline ? ' online' : ''}, {seatClause(event)}
                        </span>
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </aside>
      )}
      <div className="lg:hidden">
        <CalendarFile />
      </div>
    </div>
  )
}

/** Tải mọi buổi sắp tới thành một tệp lịch. */
function CalendarFile() {
  const toast = useToast()
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')

  async function download() {
    setPending(true)
    setError('')
    try {
      const { items } = await api<Page<PortalEventListItem>>('/portal/events?when=upcoming&pageSize=100')
      if (items.length === 0) return toast('Chưa có buổi nào sắp tới, bạn quay lại sau nhé')
      const saved = downloadIcs(items.map((event) => ({ ...event, location: event.location ?? (event.isOnline ? 'Online' : null), url: `${location.origin}/portal/events/${event.id}` })))
      if (saved) toast(`Đã tải lịch ${items.length} buổi, bạn mở tệp để thêm vào điện thoại nhé`)
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : 'Tụi mình chưa tải được lịch. Bạn thử lại giúp nhé.')
    } finally {
      setPending(false)
    }
  }

  return (
    <section className="mt-1 flex items-center gap-3 rounded-[14px] max-sm:flex-wrap bg-apc-blue-pale px-4 py-3.5 lg:mt-4 lg:gap-4 lg:px-[18px]">
      <Icon name="calendar_add_on" className="text-[30px] text-apc-blue lg:text-[34px]" />
      <div className="min-w-0 flex-1">
        <h2 className="font-display text-[19px] font-bold leading-tight">Thêm lịch APC vào điện thoại</h2>
        <p className="text-[15px] leading-snug lg:hidden">Khi có buổi mới hay đổi giờ, bạn tải lại là lịch cập nhật nhé.</p>
        <p className="max-lg:hidden">Bạn tải lịch các buổi sắp tới rồi mở bằng ứng dụng lịch. Khi có buổi mới hay đổi giờ, bạn tải lại là lịch cập nhật nhé.</p>
        {error && (
          <p role="alert" className="mt-1 font-bold text-apc-red-deep">
            {error}
          </p>
        )}
      </div>
      <Button type="button" variant="blue" disabled={pending} onClick={download} className="shrink-0 max-sm:w-full">
        <Icon name="download" className="text-[20px] max-lg:hidden" />
        {pending ? (
          'Đang tải…'
        ) : (
          <>
            <span className="lg:hidden">Thêm vào lịch</span>
            <span className="max-lg:hidden">Đưa lịch APC vào điện thoại</span>
          </>
        )}
      </Button>
    </section>
  )
}
