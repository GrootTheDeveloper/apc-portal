import { formatDate, vnParts } from '../../../lib/format'
import { daysUntil } from '../../../lib/vnTime'
import { capitalize, dayMonth, weekdayDate } from '../../../lib/when'

/** "vừa xong", "5 phút trước", "2 giờ trước", "Hôm qua", "Thứ Bảy 19/12", "15/12"; khác năm thì đủ ngày (giờ Việt Nam). */
export function timeAgo(value: string, now = Date.now()): string {
  const minutes = Math.floor((now - new Date(value).getTime()) / 60_000)
  if (minutes < 1) return 'vừa xong'
  if (minutes < 60) return `${minutes} phút trước`
  const today = new Date(now)
  const days = -daysUntil(value, today)
  if (days === 0 || minutes < 6 * 60) return `${Math.floor(minutes / 60)} giờ trước`
  if (days === 1) return 'Hôm qua'
  if (days < 7) return capitalize(weekdayDate(value))
  return vnParts(value).year === vnParts(today).year ? dayMonth(value) : formatDate(value)
}
