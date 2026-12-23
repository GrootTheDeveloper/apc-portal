import { formatDate, formatDayMonth, formatTime, isDateOnly, vnParts, weekdayName } from '../../lib/format'
import { daysUntil } from '../../lib/vnTime'
import { capitalize, weekdayDate } from '../../lib/when'
import type { EventListItem } from './types'

// Chữ của các trang sự kiện công khai: loại, ngày giờ, số bạn có mặt.

/** Loại viết như lời nói: "Tech Talk" → "Tech talk". */
export const typeLabel = (eventType: string) => (eventType === 'Tech Talk' ? 'Tech talk' : eventType)

/** Tên buổi khi loại đã đứng ngay bên trên: "Tech talk: Đi thực tập năm hai" → "Đi thực tập năm hai". */
export function shortTitle({ title, eventType }: Pick<EventListItem, 'title' | 'eventType'>) {
  const prefix = `${eventType}:`
  return title.toLowerCase().startsWith(prefix.toLowerCase()) ? capitalize(title.slice(prefix.length).trim()) : title
}

type Timed = Pick<EventListItem, 'startAt' | 'endAt'>

/** "Thứ Sáu, 19:00 đến 21:00", "Hôm nay, 18:30 đến 20:30"; buổi đã qua ghi đủ ngày; kéo qua ngày khác thì kèm ngày kết thúc. */
export function eventTime({ startAt, endAt }: Timed, now = new Date()) {
  const days = daysUntil(startAt, now)
  const day = days < 0 ? formatDate(startAt) : days === 0 ? 'Hôm nay' : days === 1 ? 'Ngày mai' : weekdayName(startAt)
  if (isDateOnly({ startAt, endAt })) return formatDate(startAt) === formatDate(endAt) ? day : `${day} đến ${formatDate(endAt)}`
  const end = formatDate(startAt) === formatDate(endAt) ? formatTime(endAt) : `${formatTime(endAt)} ${weekdayDate(endAt)}`
  return `${day}, ${formatTime(startAt)} đến ${end}`
}

/** "13/12", năm trước thì "15/11/2025"; cuộc thi nhiều vòng thì "11/2025 tới 02/2026". */
export function pastDate({ startAt, qualifierStartAt }: Pick<EventListItem, 'startAt'> & { qualifierStartAt?: string | null }, now = new Date()) {
  const last = vnParts(startAt)
  const month = ({ month: value }: { month: number }) => String(value).padStart(2, '0')
  if (qualifierStartAt) {
    const first = vnParts(qualifierStartAt)
    if (first.year !== last.year) return `${month(first)}/${first.year} tới ${month(last)}/${last.year}`
    if (first.month !== last.month) return `${month(first)} tới ${month(last)}/${last.year}`
  }
  return last.year === vnParts(now).year ? formatDayMonth(startAt) : formatDate(startAt)
}

/** "24 trên 32 bạn có mặt", hoặc câu viết tay cho buổi cũ không điểm danh. Chưa có số thì chuỗi rỗng. */
export function turnout({ publicNote, attendedCount, registeredCount, capacity }: Pick<EventListItem, 'publicNote' | 'attendedCount' | 'registeredCount' | 'capacity'>) {
  if (publicNote) return publicNote
  if (!attendedCount) return ''
  return capacity !== null && registeredCount > attendedCount ? `${attendedCount} trên ${registeredCount} bạn có mặt` : `${attendedCount} bạn ghé chơi`
}

/** "3 ngày 8 giờ", "5 giờ 20 phút", "12 phút" */
export function timeLeft(startAt: string, now = new Date()) {
  const minutes = Math.max(1, Math.ceil((new Date(startAt).getTime() - now.getTime()) / 60_000))
  const [days, hours, rest] = [Math.floor(minutes / 1440), Math.floor((minutes % 1440) / 60), minutes % 60]
  return (days > 0 ? [`${days} ngày`, hours > 0 && `${hours} giờ`] : [hours > 0 && `${hours} giờ`, rest > 0 && `${rest} phút`]).filter(Boolean).join(' ')
}
