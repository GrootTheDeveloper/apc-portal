// Chữ và số dùng chung của cuộc thi: trang công khai, xem lại đăng ký, portal và quản trị.

import { formatDayMonth, formatTime, vnParts } from './format'

export type RoundScore = { points: number; seconds: number }
/** Kết quả của một bạn, chỉ có sau khi báo. */
export type ContestResult = RoundScore & { qualifier: RoundScore | null; final: RoundScore | null; rank: number | null; prize: string | null }

/** 9660 giây → "2:41" (giờ, phút). */
export const clock = (seconds: number) => `${Math.floor(seconds / 3600)}:${String(Math.floor((seconds % 3600) / 60)).padStart(2, '0')}`

/** "Hạng 3, giải Ba"; khách không xét giải thì không có hạng. */
export const resultText = ({ rank, prize }: Pick<ContestResult, 'rank' | 'prize'>) => [rank === null ? 'Khách, không xét giải' : `Hạng ${rank}`, prize && `giải ${prize}`].filter(Boolean).join(', ')

/** "APC Contest 2" → tên và lần thứ mấy; tên không có số ở cuối thì `edition` trống. */
export function splitEdition(title: string): { name: string; edition: string } {
  const [, name, edition] = /^(.*\S)\s+(\d{1,3})$/.exec(title.trim()) ?? []
  return name && edition ? { name, edition } : { name: title.trim(), edition: '' }
}

/** Hạn đăng ký đọc như lời nói: "hết ngày 15/03", hạn giữa ngày thì "17:00 ngày 15/03". */
export function deadline(value: string): string {
  // Hạn đúng 0 giờ nghĩa là hết ngày hôm trước.
  const last = new Date(new Date(value).getTime() - 60_000)
  const { hour, minute } = vnParts(last)
  return hour === 23 && minute >= 58 ? `hết ngày ${formatDayMonth(last)}` : `${formatTime(value)} ngày ${formatDayMonth(value)}`
}
