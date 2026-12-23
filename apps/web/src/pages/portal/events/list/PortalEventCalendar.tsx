import { formatDayMonth, formatTime, vnParts } from '../../../../lib/format'
import { calendarCells, monthKeyLabel, parseMonthKey } from '../../../../lib/vnTime'
import { eventLook, isComing } from '../eventLook'
import type { PortalEventListItem } from '../types'

const WEEKDAYS = ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN']

type Props = {
  monthKey: string
  events: readonly PortalEventListItem[]
  selected: PortalEventListItem | null
  now: Date
  onSelect: (id: string) => void
}

/**
 * Lưới tháng, thứ Hai đầu tuần, theo ngày Việt Nam. Bấm một sự kiện là chọn, không chuyển trang. Dưới 640px mỗi ngày là
 * một nút kèm chấm, bấm lại thì chuyển sang sự kiện kế tiếp cùng ngày.
 */
export function PortalEventCalendar({ monthKey, events, selected, now, onSelect }: Props) {
  const parsed = parseMonthKey(monthKey)
  if (!parsed) return null
  const { year, month } = parsed

  const byDay = new Map<number, PortalEventListItem[]>()
  for (const event of events) {
    const { day } = vnParts(event.startAt)
    byDay.set(day, [...(byDay.get(day) ?? []), event])
  }

  const today = vnParts(now)
  const all = calendarCells(year, month)
  // Bỏ các hàng cuối toàn ô ngoài tháng.
  const cells = all.slice(0, Math.ceil((all.findLastIndex((cell) => cell.inMonth) + 1) / 7) * 7)

  return (
    <div role="group" aria-label={monthKeyLabel(monthKey)}>
      <div className="mb-1.5 grid grid-cols-7 gap-1 text-center text-[14.5px] font-extrabold text-muted sm:gap-1.5 sm:text-[16px]" aria-hidden>
        {WEEKDAYS.map((weekday) => (
          <span key={weekday}>{weekday}</span>
        ))}
      </div>
      <div className="grid grid-cols-7 gap-1 sm:gap-1.5">
        {cells.map((cell, index) => {
          if (!cell.inMonth) return <span key={index} className="min-h-[54px] rounded-[9px] bg-soft sm:min-h-24 sm:rounded-xl" />
          const dayEvents = byDay.get(cell.day) ?? []
          const isToday = today.year === year && today.month === month && today.day === cell.day
          const picked = dayEvents.findIndex((event) => event.id === selected?.id)
          const active = picked >= 0
          return (
            <div
              key={index}
              className={`relative flex min-h-[54px] min-w-0 flex-col items-center justify-center gap-1 rounded-[9px] sm:min-h-24 sm:items-stretch sm:justify-between sm:rounded-xl sm:px-1.5 sm:pb-1.5 sm:pt-[7px] ${
                active ? 'bg-apc-blue text-paper' : 'shadow-[inset_0_0_0_1px_#D5DDE8]'
              }`}
            >
              <span
                className={`grid min-w-[30px] place-items-center self-center text-[16px] font-bold leading-none sm:h-[30px] sm:self-start sm:rounded-full ${
                  isToday ? (active ? 'sm:bg-apc-red' : 'text-apc-red-deep sm:bg-apc-red sm:text-paper') : ''
                }`}
              >
                {cell.day}
                {isToday && <span className="sr-only"> (hôm nay)</span>}
              </span>
              {dayEvents.length > 0 && (
                <>
                  <span aria-hidden className="flex gap-1 sm:hidden">
                    {dayEvents.slice(0, 3).map((event) => (
                      <span key={event.id} className={`h-[9px] w-[9px] rounded-full ${active ? 'bg-paper' : eventLook(event.eventType).dot}`} />
                    ))}
                  </span>
                  <button
                    type="button"
                    aria-pressed={active}
                    aria-label={`${formatDayMonth(dayEvents[0]!.startAt)}: ${dayEvents.map((event) => event.title).join(', ')}`}
                    onClick={() => onSelect(dayEvents[(picked + 1) % dayEvents.length]!.id)}
                    className="absolute inset-0 rounded-[9px] sm:hidden"
                  />
                  <div className="grid gap-1 max-sm:hidden">
                    {dayEvents.map((event) => {
                      const coming = isComing(event, now)
                      const tone = event.id === selected?.id ? 'bg-paper text-apc-red-deep' : coming ? eventLook(event.eventType).chip : 'bg-soft text-muted'
                      return (
                        <button
                          key={event.id}
                          type="button"
                          title={event.title}
                          aria-pressed={event.id === selected?.id}
                          onClick={() => onSelect(event.id)}
                          className={`block w-full rounded-lg px-2 py-1 text-left text-[14px] font-extrabold leading-tight hover:underline ${tone} ${event.status === 'CANCELLED' ? 'line-through' : ''}`}
                        >
                          {coming && <span className="block font-bold">{formatTime(event.startAt)}</span>}
                          <span className="line-clamp-2 [overflow-wrap:anywhere]">{event.title}</span>
                        </button>
                      )
                    })}
                  </div>
                </>
              )}
            </div>
          )
        })}
      </div>
    </div>
  )
}
