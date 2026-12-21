import { vnParts } from '../../../lib/format'

export type StreakEvent = { endAt: string; present: boolean }

/** Số thứ tự tuần (thứ Hai đến Chủ nhật, giờ Việt Nam) của một thời điểm. 1/1/1970 là thứ Năm nên cộng 3. */
export function weekIndex(iso: string): number {
  const { year, month, day } = vnParts(iso)
  return Math.floor((Date.UTC(year, month - 1, day) / 86_400_000 + 3) / 7)
}

/**
 * Chuỗi tuần liên tiếp. Chỉ xét sự kiện đã đăng ký và đã diễn ra (truyền vào đã lọc).
 * Tuần có ít nhất một buổi có mặt thì tính tiếp; tuần có đăng ký mà không có mặt buổi nào thì đứt;
 * tuần không có sự kiện đăng ký thì bỏ qua. `current`: chuỗi tới tuần gần nhất; `longest`: chuỗi dài nhất.
 */
export function weeklyStreak(events: StreakEvent[]): { current: number; longest: number } {
  const weeks = new Map<number, boolean>()
  for (const event of events) {
    const week = weekIndex(event.endAt)
    weeks.set(week, (weeks.get(week) ?? false) || event.present)
  }
  let current = 0
  let longest = 0
  for (const week of [...weeks.keys()].sort((a, b) => a - b)) {
    current = weeks.get(week) ? current + 1 : 0
    longest = Math.max(longest, current)
  }
  return { current, longest }
}
