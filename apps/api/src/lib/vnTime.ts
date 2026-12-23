// Giờ Việt Nam = UTC + 7h cố định, không có giờ mùa hè (BR-14): một nguồn định dạng ngày giờ
// dùng chung cho thông báo từ chối và email, thay vì mỗi nơi tự dựng Intl.DateTimeFormat.

const VN_DATE_TIME = new Intl.DateTimeFormat('vi-VN', {
  timeZone: 'Asia/Ho_Chi_Minh',
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
})

/** Ngày giờ sự kiện theo giờ Việt Nam, dùng trong thông báo và email gửi người dùng. */
export const formatVnDateTime = (value: Date) => VN_DATE_TIME.format(value)

const VN_TIME = new Intl.DateTimeFormat('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh', hour: '2-digit', minute: '2-digit' })

/** "19:00" */
export const formatVnTime = (value: Date) => VN_TIME.format(value)

const WEEKDAYS = ['chủ nhật', 'thứ Hai', 'thứ Ba', 'thứ Tư', 'thứ Năm', 'thứ Sáu', 'thứ Bảy']

/** "thứ Sáu 08/01", viết giữa câu. */
export function formatVnDay(value: Date): string {
  const vn = new Date(value.getTime() + 7 * 60 * 60 * 1000)
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${WEEKDAYS[vn.getUTCDay()]} ${pad(vn.getUTCDate())}/${pad(vn.getUTCMonth() + 1)}`
}

/** Ngày theo lịch Việt Nam, dạng "2027-06-01". */
export const vnDay = (value: Date | string) => new Date(new Date(value).getTime() + 7 * 60 * 60 * 1000).toISOString().slice(0, 10)

/** 0 giờ Việt Nam của ngày chứa `value`. */
export const startOfVnDay = (value: Date | string) => new Date(`${vnDay(value)}T00:00:00+07:00`)

/** Hết ngày (23:59:59 giờ Việt Nam) của ngày chứa `value`. "2027-06-01" → 2027-06-01T16:59:59Z. */
export function endOfVnDay(value: Date | string): Date {
  return new Date(`${vnDay(value)}T23:59:59+07:00`)
}
