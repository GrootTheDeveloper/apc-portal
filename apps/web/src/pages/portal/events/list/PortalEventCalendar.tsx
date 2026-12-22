import { calendarCells, monthKeyLabel, parseMonthKey, vnTodayParts } from '../../../../lib/vnTime'
import { vnParts } from '../../../../lib/format'
import type { PortalEventListItem } from '../types'

// Màu nhãn theo loại sự kiện (class literal để Tailwind nhận diện).
const TYPE_CHIP: Record<string, string> = {
  Workshop: 'bg-apc-blue text-paper',
  Hackathon: 'bg-apc-red text-paper',
  'Tech Talk': 'bg-apc-gold text-ink',
  Training: 'bg-apc-gold text-ink',
}
const DEFAULT_CHIP = 'bg-apc-blue-pale text-apc-blue-deep'

const WEEKDAYS = ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN']

type Props = {
  monthKey: string
  events: readonly PortalEventListItem[]
  selectedId: string | null
  onSelect: (id: string) => void
}

/**
 * Lưới tháng của portal (khớp Lich.dc.html): 7 cột, thứ Hai đầu tuần, ô ngoài tháng để trống nền nhạt, hôm nay viền xanh.
 * Bấm nhãn sự kiện là chọn sự kiện (đổi khung chi tiết bên phải), không điều hướng. Màn hẹp: nhãn rút thành chấm màu.
 */
export function PortalEventCalendar({ monthKey, events, selectedId, onSelect }: Props) {
  const parsed = parseMonthKey(monthKey)
  if (!parsed) return null
  const { year, month } = parsed

  const byDay = new Map<number, PortalEventListItem[]>()
  for (const event of events) {
    const parts = vnParts(event.startAt)
    if (parts.year !== year || parts.month !== month) continue
    byDay.set(parts.day, [...(byDay.get(parts.day) ?? []), event])
  }

  const today = vnTodayParts()
  const all = calendarCells(year, month)
  // Bỏ hàng cuối nếu toàn ô ngoài tháng (tháng chỉ cần 5 hàng).
  const cells = all.slice(0, all.slice(35).some((cell) => cell.inMonth) ? 42 : 35)

  return (
    <div>
      <div className="mb-1 grid grid-cols-7 gap-1 text-center text-[13px] font-extrabold text-[#4F6178]" aria-hidden>
        {WEEKDAYS.map((weekday) => (
          <span key={weekday}>{weekday}</span>
        ))}
      </div>
      <div className="grid grid-cols-7 gap-1" role="grid" aria-label={monthKeyLabel(monthKey)}>
        {cells.map((cell, index) => {
          if (!cell.inMonth) return <div key={index} className="min-h-[84px] rounded-md bg-[#F7F9FC] max-sm:min-h-14" />
          const isToday = today.year === year && today.month === month && today.day === cell.day
          return (
            <div
              key={index}
              className={`flex min-h-[98px] min-w-0 flex-col rounded-md border border-[#D5DDE8] px-2 py-1.5 max-sm:min-h-14 max-sm:px-1 ${
                isToday ? 'shadow-[inset_0_0_0_2px_#1568C9]' : ''
              }`}
            >
              <span className={`text-[15px] ${isToday ? 'font-extrabold' : 'font-semibold'}`}>{cell.day}</span>
              <div className="flex flex-col gap-1 pt-1 max-sm:flex-row max-sm:flex-wrap max-sm:gap-0.5">
                {(byDay.get(cell.day) ?? []).map((event) => (
                  <button
                    key={event.id}
                    type="button"
                    title={event.title}
                    aria-pressed={event.id === selectedId}
                    onClick={() => onSelect(event.id)}
                    className={`block truncate rounded px-1.5 py-0.5 text-left text-[12px] font-bold max-sm:h-2.5 max-sm:w-2.5 max-sm:rounded-full max-sm:p-0 max-sm:text-[0px] ${
                      TYPE_CHIP[event.eventType] ?? DEFAULT_CHIP
                    } ${event.status === 'CANCELLED' ? 'line-through opacity-50' : ''} ${
                      event.id === selectedId ? 'outline outline-2 outline-offset-1 outline-ink' : ''
                    }`}
                  >
                    {event.title}
                  </button>
                ))}
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}
