// BR-14: database lưu UTC, giao diện luôn hiển thị giờ Việt Nam (kể cả khi máy người xem đặt múi giờ khác).
export const TIME_ZONE = 'Asia/Ho_Chi_Minh'

const dateFormat = new Intl.DateTimeFormat('vi-VN', {
  timeZone: TIME_ZONE,
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
})

const dateTimeFormat = new Intl.DateTimeFormat('vi-VN', {
  timeZone: TIME_ZONE,
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
})

const timeFormat = new Intl.DateTimeFormat('vi-VN', {
  timeZone: TIME_ZONE,
  hour: '2-digit',
  minute: '2-digit',
})

const partsFormat = new Intl.DateTimeFormat('en-GB', {
  timeZone: TIME_ZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
})

/** "2026-09-27T17:30:00Z" → "28/09/2026" */
export const formatDate = (value: string | Date) => dateFormat.format(new Date(value))

/** "Tháng 8/2026", không rõ tháng thì "Năm 2026" */
export const monthYear = (year: number, month: number | null | undefined) => (month ? `Tháng ${month}/${year}` : `Năm ${year}`)

/** "2026-09-27T17:30:00Z" → "00:30 28/09/2026" */
export const formatDateTime = (value: string | Date) => dateTimeFormat.format(new Date(value))

/** "2026-09-27T17:30:00Z" → "00:30" */
export const formatTime = (value: string | Date) => timeFormat.format(new Date(value))

/** Buổi ghi từ 00:00 tới 23:59 là buổi không nhớ giờ: chỉ hiện ngày. */
export const isDateOnly = ({ startAt, endAt }: { startAt: string; endAt: string }) => formatTime(startAt) === '00:00' && formatTime(endAt) === '23:59'

const WEEKDAYS = ['Chủ Nhật', 'Thứ Hai', 'Thứ Ba', 'Thứ Tư', 'Thứ Năm', 'Thứ Sáu', 'Thứ Bảy']

/** "2026-12-25T12:00:00Z" → "25/12" */
export const formatDayMonth = (value: string | Date) => formatDate(value).slice(0, 5)

/** "2026-12-25T12:00:00Z" → "Thứ Sáu" */
export function weekdayName(value: string | Date): string {
  const { year, month, day } = vnParts(value)
  return WEEKDAYS[new Date(Date.UTC(year, month - 1, day)).getUTCDay()]!
}

/** "2026-12-25T12:00:00Z" → "Thứ Sáu 25/12" */
export const formatWeekday = (value: string | Date) => `${weekdayName(value)} ${formatDayMonth(value)}`

/** Tiêu đề khi bị chặn vì thử nhiều lần: 870 giây → "Thử lại sau 15 phút nhé". */
export function waitText(seconds: number | undefined): string {
  if (seconds === undefined) return 'Bạn chờ một lát rồi thử lại nhé'
  const minutes = Math.max(1, Math.ceil(seconds / 60))
  return `Bạn thử lại sau ${minutes < 60 ? `${minutes} phút` : `${Math.ceil(minutes / 60)} giờ`} nhé`
}

export type VnParts = { year: number; month: number; day: number; hour: number; minute: number }

/** Ngày giờ theo lịch Việt Nam dạng số, dùng khi cần so sánh ngày hoặc xếp vào lịch tháng. */
export function vnParts(value: string | Date): VnParts {
  const parts = partsFormat.formatToParts(new Date(value))
  const pick = (type: Intl.DateTimeFormatPartTypes) => Number(parts.find((part) => part.type === type)?.value)
  return { year: pick('year'), month: pick('month'), day: pick('day'), hour: pick('hour'), minute: pick('minute') }
}

/** "7k2f9mxd3hq8" → "7K2F 9MXD 3HQ8"; mã gõ tay kiểu gì cũng về một dạng, API nhận lại cả dạng có dấu cách. */
export const formatCode = (code: string) =>
  code
    .replace(/[\s-]/g, '')
    .toUpperCase()
    .replace(/(.{4})(?=.)/g, '$1 ')

/**
 * Đổi từ chuỗi ISO (UTC) từ DB sang dạng "YYYY-MM-DDTHH:mm" theo giờ Việt Nam (+07:00)
 * để gán vào thuộc tính value của <input type="datetime-local" />
 */
export function toVnDatetimeInput(value: string | Date | null | undefined): string {
  if (!value) return ''
  const p = vnParts(value)
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${p.year}-${pad(p.month)}-${pad(p.day)}T${pad(p.hour)}:${pad(p.minute)}`
}

/**
 * Đổi chuỗi "YYYY-MM-DDTHH:mm" người dùng nhập (giờ VN) sang chuỗi ISO UTC để gửi lên API
 */
export function fromVnDatetimeInput(value: string): string {
  if (!value) return ''
  return new Date(`${value}:00+07:00`).toISOString()
}