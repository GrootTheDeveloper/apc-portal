import { formatDayMonth, formatTime, vnParts } from './format'
import { daysUntil } from './vnTime'

// Ngày giờ viết như lời nói, theo lịch Việt Nam: "18:30 tối nay", "tối mai", "thứ Hai 28/12".

const WEEKDAYS = ['chủ nhật', 'thứ Hai', 'thứ Ba', 'thứ Tư', 'thứ Năm', 'thứ Sáu', 'thứ Bảy'] as const

/** "thứ Sáu" */
export function weekday(value: string | Date): string {
  const { year, month, day } = vnParts(value)
  return WEEKDAYS[new Date(Date.UTC(year, month - 1, day)).getUTCDay()]!
}

/** "28/12" */
export function dayMonth(value: string | Date): string {
  const { month, day } = vnParts(value)
  return `${day}/${month}`
}

/** "thứ Hai 28/12" */
export const weekdayDate = (value: string | Date) => `${weekday(value)} ${dayMonth(value)}`

/** "thứ Sáu 08/01", ngày tháng đủ hai chữ số như trong thư và trên giấy hẹn */
export const formatDay = (value: string | Date) => `${weekday(value)} ${formatDayMonth(value)}`

const partOfDay = (hour: number) => (hour < 11 ? 'sáng' : hour < 13 ? 'trưa' : hour < 18 ? 'chiều' : 'tối')

/** "tối nay", "sáng mai", xa hơn thì "thứ Sáu 25/12". */
export function dayLabel(value: string | Date, now: Date = new Date()): string {
  const days = daysUntil(value, now)
  if (days === 0 || days === 1) return `${partOfDay(vnParts(value).hour)} ${days === 0 ? 'nay' : 'mai'}`
  return weekdayDate(value)
}

/** "18:30 tối nay" */
export const timeAndDay = (value: string | Date, now?: Date) => `${formatTime(value)} ${dayLabel(value, now)}`

export const capitalize = (text: string) => text.charAt(0).toUpperCase() + text.slice(1)

/** "Thứ Ba 29/12, 08:00, Phòng 402" */
export const eventLine = (event: { startAt: string; location: string | null }) =>
  [capitalize(weekdayDate(event.startAt)), formatTime(event.startAt), event.location ?? 'Trực tuyến'].join(', ')
