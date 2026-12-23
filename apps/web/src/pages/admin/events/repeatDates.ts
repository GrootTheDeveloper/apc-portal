// Ngày ở đây là chuỗi "2027-01-08" theo lịch Việt Nam, so sánh trực tiếp được.

const DAY_MS = 86_400_000
/** Khớp giới hạn của POST /admin/events/:id/repeat. */
export const MAX_REPEAT = 30

const plusDays = (day: string, count: number) => new Date(Date.parse(day) + count * DAY_MS).toISOString().slice(0, 10)

/** `count` ngày cách nhau `step` tuần, đúng nhịp của buổi gốc, bắt đầu từ lần kế tiếp sau hôm nay. */
export function everyWeeks(startDay: string, today: string, step: number, count: number): string[] {
  const behind = Math.max(0, Math.floor((Date.parse(today) - Date.parse(startDay)) / (7 * step * DAY_MS)))
  return Array.from({ length: count }, (_, index) => plusDays(startDay, (behind + 1 + index) * step * 7))
}

/** Thêm hoặc bỏ một ngày; đủ giới hạn thì không thêm nữa. */
export function toggleDay(days: readonly string[], day: string): string[] {
  if (days.includes(day)) return days.filter((item) => item !== day)
  return days.length >= MAX_REPEAT ? [...days] : [...days, day].sort()
}
