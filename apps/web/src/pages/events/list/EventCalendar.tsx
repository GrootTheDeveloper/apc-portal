import { Link } from 'react-router-dom'

import { buttonClass } from '../../../components/buttonClass'
import { EventCard } from '../../../components/EventCard'
import { formatDayMonth, formatTime, formatWeekday, isDateOnly, vnParts } from '../../../lib/format'
import { addMonths, calendarCells, monthKeyLabel, parseMonthKey, vnTodayParts } from '../../../lib/vnTime'
import { eventLook } from '../../portal/events/eventLook'
import type { EventListItem } from '../types'

// Class màu để literal (không nội suy) để Tailwind JIT nhận diện được.
const STATUS_CHIP: Record<EventListItem['status'], string> = {
  PUBLISHED: 'bg-apc-blue text-paper hover:bg-apc-blue-deep',
  CANCELLED: 'bg-apc-red/10 text-apc-red line-through hover:bg-apc-red/20',
  ENDED: 'bg-ink/10 text-ink/70 hover:bg-ink/15',
  // Lịch công khai không có sự kiện lưu trữ; giữ nhãn trung tính nếu dữ liệu tra cứu trả về
  ARCHIVED: 'bg-ink/10 text-ink/70 hover:bg-ink/15',
}

const WEEKDAYS = ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN']
const MAX_CHIPS_PER_DAY = 2

const MONTH_BUTTON = buttonClass('outline', 'px-5 max-sm:!min-h-11 max-sm:!w-12 max-sm:!px-0')

type EventCalendarProps = {
  monthKey: string
  /** ngày đang chọn trên điện thoại; ngày không có buổi thì lấy ngày gần nhất có buổi */
  day: number
  events: readonly EventListItem[]
  /** đường dẫn để nút về từ trang chi tiết mở lại đúng ngày */
  from: string
  onMonthChange: (monthKey: string) => void
  onDayChange: (day: number) => void
}

/**
 * Lưới tháng tự dựng bằng CSS grid (PUB-04), không dùng thư viện lịch.
 * Mỗi ngày liệt kê tên sự kiện theo ngày Việt Nam (BR-14); đổi tháng do trang cha ghi lên URL (?month=).
 * Dưới 640px mỗi ngày có buổi là một nút kèm chấm màu theo loại, các buổi của ngày đang chọn nằm dưới lưới.
 */
export function EventCalendar({ monthKey, day, events, from, onMonthChange, onDayChange }: EventCalendarProps) {
  const parsed = parseMonthKey(monthKey)
  if (!parsed) return null
  const { year, month } = parsed

  const eventsByDay = new Map<number, EventListItem[]>()
  for (const event of events) {
    const { year: eventYear, month: eventMonth, day } = vnParts(event.startAt)
    if (eventYear !== year || eventMonth !== month) continue
    const bucket = eventsByDay.get(day)
    if (bucket) bucket.push(event)
    else eventsByDay.set(day, [event])
  }

  const today = vnTodayParts()
  const isThisMonth = today.year === year && today.month === month

  const days = [...eventsByDay.keys()].sort((a, b) => a - b)
  const chosen = days.includes(day) ? day : ((isThisMonth ? days.find((item) => item >= today.day) : days[0]) ?? days.at(-1))
  const chosenEvents = chosen ? eventsByDay.get(chosen)! : []

  // Màn rộng luôn 6 hàng x 7 ô để lịch không nhảy chiều cao giữa các tháng; điện thoại bỏ các hàng cuối toàn ô ngoài tháng.
  const cells = calendarCells(year, month)
  const usedCells = Math.ceil((cells.findLastIndex((cell) => cell.inMonth) + 1) / 7) * 7

  return (
    <div>
      <div className="mb-3 flex items-center justify-between gap-4 sm:mb-6 sm:flex-wrap">
        <h2 className="font-display text-[clamp(28px,3vw,40px)] font-extrabold capitalize leading-none max-sm:text-[25px] tracking-[-0.02em]">
          {monthKeyLabel(monthKey)}
        </h2>
        <div className="flex gap-2 sm:gap-3">
          <button type="button" onClick={() => onMonthChange(addMonths(monthKey, -1))} className={MONTH_BUTTON}>
            ← <span className="max-sm:sr-only">Tháng trước</span>
          </button>
          <button type="button" onClick={() => onMonthChange(addMonths(monthKey, 1))} className={MONTH_BUTTON}>
            <span className="max-sm:sr-only">Tháng sau</span> →
          </button>
        </div>
      </div>

      <div className="grid grid-cols-7 gap-1 sm:gap-1.5" role="grid" aria-label={monthKeyLabel(monthKey)}>
        {WEEKDAYS.map((weekday) => (
          <div key={weekday} className="pb-1 text-center font-code text-[13px] font-bold text-muted" role="columnheader">
            {weekday}
          </div>
        ))}
        {cells.map((cell, index) => {
          const dayEvents = cell.inMonth ? (eventsByDay.get(cell.day) ?? []) : []
          const active = cell.inMonth && chosen === cell.day
          const isToday = isThisMonth && cell.inMonth && today.day === cell.day
          return (
            <div
              key={index}
              className={`relative flex min-h-12 flex-col gap-1 rounded-xl max-sm:items-center max-sm:justify-center sm:min-h-24 sm:p-1.5 md:p-2 ${cell.inMonth ? 'bg-soft' : ''} ${
                isToday ? 'shadow-[inset_0_0_0_2px_#C23B22]' : ''
              } ${active ? 'max-sm:bg-apc-blue max-sm:text-paper' : ''} ${index >= usedCells ? 'max-sm:hidden' : ''}`}
            >
              <span className={`font-code text-[13px] font-bold max-sm:text-[16px] max-sm:leading-none ${cell.inMonth ? '' : 'text-ink/30'} ${isToday ? (active ? 'sm:text-apc-red' : 'text-apc-red') : ''}`}>
                {cell.day}
              </span>
              {dayEvents.length > 0 && (
                <>
                  <span aria-hidden className="flex gap-1 sm:hidden">
                    {dayEvents.slice(0, 3).map((event) => (
                      <span key={event.slug} className={`h-2 w-2 rounded-full ${active ? 'bg-paper' : eventLook(event.eventType).dot}`} />
                    ))}
                  </span>
                  <button
                    type="button"
                    aria-pressed={active}
                    aria-label={`${formatDayMonth(dayEvents[0]!.startAt)}: ${dayEvents.map((event) => event.title).join(', ')}`}
                    onClick={() => {
                      if (!active) onDayChange(cell.day)
                    }}
                    className="absolute inset-0 rounded-xl sm:hidden"
                  />
                </>
              )}
              {dayEvents.slice(0, MAX_CHIPS_PER_DAY).map((event) => (
                <Link
                  key={event.slug}
                  to={`/events/${event.slug}`}
                  title={event.title}
                  className={`block truncate rounded-md max-sm:hidden px-1.5 py-0.5 text-[11px] font-bold leading-tight transition-colors ${STATUS_CHIP[event.status]}`}
                >
                  {isDateOnly(event) ? '' : `${formatTime(event.startAt)} `}
                  {event.title}
                </Link>
              ))}
              {dayEvents.length > MAX_CHIPS_PER_DAY && (
                <span className="font-code text-[11px] font-bold text-muted max-sm:hidden">+{dayEvents.length - MAX_CHIPS_PER_DAY} nữa</span>
              )}
            </div>
          )
        })}
      </div>

      {chosenEvents.length > 0 && (
        <section aria-live="polite" className="mt-4 sm:hidden">
          <h3 className="mb-2.5 font-display text-[21px] font-bold leading-tight">{formatWeekday(chosenEvents[0]!.startAt)}</h3>
          <ul className="grid gap-3.5">
            {chosenEvents.map((event) => (
              <li key={event.slug} className="min-w-0">
                <EventCard event={event} linkState={{ from }} />
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  )
}
