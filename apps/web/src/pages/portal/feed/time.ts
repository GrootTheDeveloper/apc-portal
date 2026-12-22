import { formatDate } from '../../../lib/format'

/** "vừa xong", "5 phút trước", "2 giờ trước", "Hôm qua", sau đó là ngày (giờ Việt Nam). */
export function timeAgo(value: string, now = Date.now()): string {
  const minutes = Math.floor((now - new Date(value).getTime()) / 60_000)
  if (minutes < 1) return 'vừa xong'
  if (minutes < 60) return `${minutes} phút trước`
  if (minutes < 24 * 60) return `${Math.floor(minutes / 60)} giờ trước`
  if (minutes < 48 * 60) return 'Hôm qua'
  return formatDate(value)
}
