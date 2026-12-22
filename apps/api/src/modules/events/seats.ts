import type { Prisma } from '../../db/generated/client.js'

// Sự kiện rút gọn kèm tình trạng chỗ của người xem, cho Bảng tin và khối Sự kiện sắp tới. Không trả link họp.

export const seatSelect = (userId: string) =>
  ({
    id: true,
    title: true,
    startAt: true,
    endAt: true,
    location: true,
    status: true,
    postponedAt: true,
    audience: true,
    capacity: true,
    registrationOpensAt: true,
    registrationClosesAt: true,
    _count: { select: { registrations: { where: { status: 'REGISTERED' } } } },
    registrations: { where: { userId }, select: { status: true } },
  }) satisfies Prisma.EventSelect
type SeatRow = Prisma.EventGetPayload<{ select: ReturnType<typeof seatSelect> }>

export type SeatState = 'registered' | 'open' | 'full' | 'free' | 'not_open' | 'closed' | 'ended' | 'cancelled' | 'postponed'

function stateOf(row: SeatRow, now: Date): SeatState {
  if (row.status === 'CANCELLED') return 'cancelled'
  if (row.status === 'PUBLISHED' && row.postponedAt) return 'postponed'
  if (row.status !== 'PUBLISHED' || row.endAt <= now) return 'ended'
  // Sự kiện nội bộ không giới hạn chỗ thì cứ tới, không cần giữ chỗ; có dòng đăng ký thì đó là lời báo bận hoặc lượt điểm danh.
  if (row.audience !== 'PUBLIC' && row.capacity === null) return 'free'
  if (row.registrations[0]?.status === 'REGISTERED') return 'registered'
  if (row.registrationOpensAt && now < row.registrationOpensAt) return 'not_open'
  if (row.registrationClosesAt && now > row.registrationClosesAt) return 'closed'
  return row.capacity !== null && row._count.registrations >= row.capacity ? 'full' : 'open'
}

export function toSeat(row: SeatRow, now = new Date()) {
  return {
    id: row.id,
    title: row.title,
    startAt: row.startAt,
    endAt: row.endAt,
    location: row.location,
    state: stateOf(row, now),
    /** null là không giới hạn chỗ */
    seatsLeft: row.capacity === null ? null : Math.max(0, row.capacity - row._count.registrations),
  }
}

/** Link họp mở trước giờ bắt đầu 15 phút. */
export const MEETING_OPENS_BEFORE = 15 * 60 * 1000

type Meeting = { onlineUrl: string | null; status: string; postponedAt: Date | null; startAt: Date; endAt: Date }

/** Link họp chỉ trả cho người có chỗ, từ 15 phút trước giờ bắt đầu tới khi buổi kết thúc. */
export function openMeetingUrl(event: Meeting, hasSeat: boolean, now = new Date()) {
  const opened = event.status === 'PUBLISHED' && !event.postponedAt && now.getTime() >= event.startAt.getTime() - MEETING_OPENS_BEFORE && now < event.endAt
  return hasSeat && opened ? event.onlineUrl : null
}
