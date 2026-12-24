import { formatTime, formatWeekday, vnParts } from '../../../lib/format'
import { daysUntil } from '../../../lib/vnTime'
import type { PortalEventListItem } from './types'

// Màu và chữ của một sự kiện trong khu thành viên: lịch tháng, thẻ sự kiện, ảnh bìa mặc định.

type Look = { chip: string; /** chấm trên lịch điện thoại */ dot: string; /** ô ngày trong danh sách */ box: string; cover: string; mascot: string }

const RED_CHIP = 'bg-apc-red-pale text-apc-red-deep'
const BLUE_CHIP = 'bg-apc-blue-pale text-[#0B4A94]'
const RED = { chip: RED_CHIP, box: RED_CHIP, dot: 'bg-apc-red' }
const BLUE = { chip: BLUE_CHIP, box: BLUE_CHIP, dot: 'bg-apc-blue' }
const GOLD = { chip: 'bg-apc-gold text-ink', box: 'bg-[#FCE7C4] text-[#6B4700]', dot: 'bg-apc-gold' }

const LOOKS: Record<string, Look> = {
  Workshop: { ...RED, cover: 'bg-apc-blue', mascot: 'nang_laptop' },
  'Tech Talk': { ...RED, cover: 'bg-apc-gold', mascot: 'song_mic' },
  Training: { ...BLUE, cover: 'bg-apc-red', mascot: 'song_sach' },
  'Cuộc thi': { ...GOLD, cover: 'bg-ink', mascot: 'lua_cup' },
  Hackathon: { ...GOLD, cover: 'bg-ink', mascot: 'song_code' },
  'Giao lưu': { ...GOLD, cover: 'bg-apc-red-pale', mascot: 'nhom_daptay' },
}
const OTHER: Look = { ...BLUE, cover: 'bg-apc-red-pale', mascot: 'nhom_daptay' }

export const eventLook = (eventType: string) => LOOKS[eventType] ?? OTHER

/** Còn diễn ra: chưa kết thúc, không hủy, không hoãn. */
export const isComing = (event: Pick<PortalEventListItem, 'status' | 'state' | 'endAt'>, now: Date) =>
  event.status === 'PUBLISHED' && event.state !== 'postponed' && new Date(event.endAt) > now

/** "Hôm nay 22/12, 18:30", "Ngày mai 23/12, 20:00", xa hơn thì "Thứ Sáu 25/12, 19:00"; đã qua từ năm trước thì kèm năm. */
export function dayAndTime(value: string, now: Date): string {
  const days = daysUntil(value, now)
  const date = withYear(formatWeekday(value), value, now)
  const day = days === 0 ? date.replace(/^\S+ \S+/, 'Hôm nay') : days === 1 ? date.replace(/^\S+ \S+/, 'Ngày mai') : date
  return `${day}, ${formatTime(value)}`
}

/** Thêm "/2025" vào sau ngày tháng của buổi các năm trước. */
export function withYear(text: string, value: string, now: Date) {
  const { year } = vnParts(value)
  return year >= vnParts(now).year ? text : `${text}/${year}`
}

/** Tình trạng chỗ viết thành vế cuối của câu: "bạn đã giữ chỗ", "còn 6 chỗ". */
export function seatClause({ state, seatsLeft, audience }: Pick<PortalEventListItem, 'state' | 'seatsLeft' | 'audience'>): string {
  switch (state) {
    case 'registered':
      return 'bạn đã giữ chỗ'
    case 'open':
      return seatsLeft === null ? 'còn chỗ' : `còn ${seatsLeft} chỗ`
    case 'full':
      return 'hết chỗ rồi'
    case 'free':
      return audience === 'DEPARTMENT' ? 'chỉ thành viên trong ban thấy' : 'bạn không cần giữ chỗ trước'
    case 'not_open':
      return 'chưa mở giữ chỗ'
    case 'closed':
      return 'đã hết hạn giữ chỗ'
    case 'postponed':
      return 'đang tạm hoãn'
    case 'cancelled':
      return 'đã hủy'
    case 'ended':
      return 'đã xong'
  }
}
