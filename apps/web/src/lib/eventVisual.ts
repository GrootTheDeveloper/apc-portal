// Ảnh minh hoạ theo loại sự kiện và nhãn trạng thái — dùng chung cho trang chủ, EventCard và trang chi tiết.
// Tách khỏi EventCard.tsx để file đó chỉ export component (react-refresh/only-export-components).

import { formatDate, formatDateTime, formatTime, vnParts } from './format'
import { daysUntil } from './vnTime'

export type EventCardStatus = 'PUBLISHED' | 'CANCELLED' | 'ENDED' | 'ARCHIVED'

// Ảnh minh hoạ theo loại, dùng khi sự kiện chưa có ảnh bìa.
const TYPE_PHOTOS: Record<string, string> = {
  Workshop: '/assets/home/photos/workshop.jpg',
  Training: '/assets/home/photos/training.jpg',
  'Tech Talk': '/assets/home/photos/techtalk.jpg',
  'Cuộc thi': '/assets/home/photos/award.jpg',
  Hackathon: '/assets/home/photos/hackathon.jpg',
}

// Class màu để literal (không nội suy) để Tailwind JIT nhận diện được.
export const EVENT_STATUS_STYLES: Record<EventCardStatus, { label: string; chipClass: string }> = {
  PUBLISHED: { label: 'Sắp diễn ra', chipClass: 'bg-apc-blue text-paper' },
  CANCELLED: { label: 'Đã hủy', chipClass: 'bg-apc-red text-paper' },
  ENDED: { label: 'Đã kết thúc', chipClass: 'bg-ink text-paper' },
  // Lưu trữ chỉ gặp ở dữ liệu tra cứu — trang công khai đã gỡ sự kiện này
  ARCHIVED: { label: 'Đã lưu trữ', chipClass: 'bg-muted text-paper' },
}

// Đồ vật 3D theo loại, đứng cạnh tên sự kiện trong danh sách. Ảnh cao 220px, nền trong; `tone` là nền của ô chứa nó ở quản trị.
const TYPE_ICONS: Record<string, { file: string; width: number; tone: string }> = {
  Workshop: { file: 'vat_workshop', width: 228, tone: 'bg-apc-gold-pale' },
  Training: { file: 'vat_training', width: 258, tone: 'bg-[#DCE9FA]' },
  'Tech Talk': { file: 'vat_techtalk', width: 127, tone: 'bg-apc-gold-pale' },
  'Cuộc thi': { file: 'vat_cuocthi', width: 239, tone: 'bg-[#DCE9FA]' },
  Hackathon: { file: 'vat_hackathon', width: 223, tone: 'bg-apc-gold-pale' },
}
const OTHER_ICON = { file: 'vat_giaoluu', width: 251, tone: 'bg-[#DCE9FA]' }

export function eventIcon(eventType: string) {
  const { file, ...rest } = TYPE_ICONS[eventType] ?? OTHER_ICON
  return { src: `/assets/mascot/${file}.webp`, ...rest }
}

type Seats = { capacity: number | null; registeredCount: number; status: EventCardStatus; endAt: string }

/** Nhãn chỗ còn; `null` khi sự kiện không giới hạn chỗ. Sự kiện đã xong hoặc đã hủy thì ghi tình trạng. */
export function seatsLabel({ capacity, registeredCount, status, endAt }: Seats, now = new Date()): { label: string; className: string } | null {
  if (status === 'CANCELLED') return { label: 'Đã hủy', className: 'bg-apc-red-pale text-apc-red-deep' }
  if (status !== 'PUBLISHED' || new Date(endAt) < now) return { label: 'Đã kết thúc', className: 'bg-soft text-muted' }
  if (capacity === null) return null
  const left = Math.max(0, capacity - registeredCount)
  if (left === 0) return { label: 'Hết chỗ', className: 'bg-soft text-muted' }
  return { label: `Còn ${left} chỗ`, className: left <= 5 ? 'bg-apc-red-pale text-apc-red-deep' : 'bg-apc-gold-pale text-[#6B4700]' }
}

export const partOfDay = (hour: number) => (hour < 11 ? 'sáng' : hour < 13 ? 'trưa' : hour < 18 ? 'chiều' : 'tối')

/** "18:30 tối nay", "19:00 – 21:00", hoặc cả ngày giờ hai đầu khi sự kiện kéo qua ngày khác. Theo giờ Việt Nam. */
export function eventWhen({ startAt, endAt }: { startAt: string; endAt: string }, now = new Date()): string {
  if (daysUntil(startAt, now) === 0 && new Date(startAt) > now) return `${formatTime(startAt)} ${partOfDay(vnParts(startAt).hour)} nay`
  if (new Date(startAt) <= now && now < new Date(endAt)) return 'Đang diễn ra'
  return formatDate(startAt) === formatDate(endAt) ? `${formatTime(startAt)} – ${formatTime(endAt)}` : `${formatDateTime(startAt)} – ${formatDateTime(endAt)}`
}

/** Ảnh bìa của sự kiện, chưa có thì lấy ảnh minh hoạ theo loại. */
export function eventPhoto(eventType: string, coverImageUrl?: string | null): string {
  return coverImageUrl ?? TYPE_PHOTOS[eventType] ?? TYPE_PHOTOS.Workshop
}
