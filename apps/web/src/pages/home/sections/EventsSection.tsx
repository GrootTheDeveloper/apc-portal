import type { CSSProperties } from 'react'
import { Link } from 'react-router-dom'

import { Eyebrow } from '../../../components/Eyebrow'
import { Icon } from '../../../components/Icon'
import { useSiteText } from '../../../hooks/useSite'
import { eventIcon, eventWhen } from '../../../lib/eventVisual'
import { vnParts } from '../../../lib/format'
import type { HomeEvent } from '../../admin/organization/types'
import { shortTitle, typeLabel } from '../../events/text'
import { seatChip } from '../../events/types'

const WEEKDAYS = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7']

/** Ba sự kiện nổi bật hoặc sắp tới. Đang tải, lỗi hoặc chưa có sự kiện nào thì ẩn cả khối (FLOW-01, QĐ-4). */
export function EventsSection({ items = [] }: { items?: HomeEvent[] }) {
  const t = useSiteText('home')
  if (items.length === 0) return null

  return (
    <section className="screen flex items-center bg-soft px-4 py-[clamp(40px,8vh,96px)] md:px-8">
      <div className="mx-auto grid w-full max-w-container-max lg:grid-cols-[1fr_auto] lg:items-end">
        <div>
          <Eyebrow data-rv className="text-apc-blue">
            lịch sắp tới
          </Eyebrow>
          <h2
            data-rv
            className="mt-2 font-display text-[clamp(36px,min(4.4vw,8vh),68px)] font-extrabold leading-[1.05] tracking-[-0.02em]"
            style={{ '--d': '60ms' } as CSSProperties}
          >
            {t('events.title')} <span className="text-apc-red">{t('events.mark')}</span>
          </h2>
        </div>

        <ul className="swipe-row mt-3.5 grid gap-3 lg:col-span-2 lg:row-start-2 lg:mt-[clamp(18px,3.5vh,32px)]">
          {items.map((event, index) => {
            const start = vnParts(event.startAt)
            const weekday = WEEKDAYS[new Date(Date.UTC(start.year, start.month - 1, start.day)).getUTCDay()]
            const icon = eventIcon(event.eventType)
            const chip = seatChip(event)
            return (
              <li key={event.slug} data-rv style={{ '--d': `${120 + index * 90}ms` } as CSSProperties}>
                <Link
                  className="group grid h-full grid-cols-[76px_minmax(0,1fr)] items-center gap-3.5 rounded-[20px] bg-paper p-3 md:p-3.5 lg:grid-cols-[84px_84px_minmax(0,1fr)_200px_160px_30px] lg:gap-5 lg:pr-6"
                  to={`/events/${event.slug}`}
                >
                  <span className="rounded-xl bg-apc-blue pb-[9px] pt-[11px] text-center text-paper">
                    <b className="block font-display text-[35px] font-extrabold leading-[0.95] lg:text-[38px]">{String(start.day).padStart(2, '0')}</b>
                    <span className="text-[14px] font-extrabold">
                      {weekday}, Th{start.month}
                    </span>
                  </span>
                  <img alt="" loading="lazy" src={icon.src} width={icon.width} height={220} className="mx-auto h-20 w-auto max-w-[84px] object-contain max-lg:hidden" />
                  {/* Màn rộng thì các phần bên trong đứng thành từng cột của hàng */}
                  <span className="min-w-0 lg:contents">
                    <span className="block min-w-0">
                      <span className="flex items-center gap-[7px] font-code text-[13.5px] font-bold text-muted">
                        <img alt="" loading="lazy" src={icon.src} width={icon.width} height={220} className="h-[30px] w-auto max-w-8 object-contain lg:hidden" />
                        {typeLabel(event.eventType)}
                      </span>
                      <b className="mt-0.5 block font-display text-[21px] font-extrabold leading-[1.1] transition-colors group-hover:text-apc-red lg:text-[26px]">{shortTitle(event)}</b>
                    </span>
                    <span className="mt-1 block lg:mt-0">
                      <b className="lg:block">{eventWhen(event)}</b>
                      <span className="lg:hidden">, </span>
                      <span className="lg:text-muted">{event.location ?? (event.isOnline ? 'Online' : 'Chưa có địa điểm')}</span>
                    </span>
                    <span className="block max-lg:empty:hidden">
                      {chip && <span className={`mt-1.5 inline-block whitespace-nowrap rounded-[7px] px-2.5 py-[3px] text-[14.5px] font-extrabold lg:mt-0 ${chip.className}`}>{chip.label}</span>}
                    </span>
                    <Icon name="arrow_forward" className="text-[26px] transition-[translate] duration-300 group-hover:translate-x-1.5 max-lg:!hidden" />
                  </span>
                </Link>
              </li>
            )
          })}
        </ul>

        <Link
          data-rv
          className="mt-4 inline-flex min-h-11 items-center justify-self-start text-[17px] font-extrabold text-apc-red underline decoration-2 underline-offset-4 hover:text-apc-red-deep lg:col-start-2 lg:row-start-1 lg:mt-0"
          to="/events"
        >
          Xem tất cả sự kiện →
        </Link>
      </div>
    </section>
  )
}
