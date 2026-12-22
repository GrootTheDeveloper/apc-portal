import type { SeatEvent, SeatState } from './types'

export const SEAT_LABELS: Record<SeatState, string> = {
  registered: 'Bạn có chỗ rồi',
  open: 'Còn chỗ',
  full: 'Hết chỗ rồi',
  free: 'Bạn cứ tới nhé',
  not_open: 'Chưa mở giữ chỗ',
  closed: 'Đã hết hạn giữ chỗ',
  ended: 'Đã xong',
  cancelled: 'Đã hủy',
  postponed: 'Đang tạm hoãn',
}

/** "Còn 6 chỗ", hoặc nhãn theo tình trạng. */
export const seatNote = (event: SeatEvent) => (event.state === 'open' && event.seatsLeft !== null ? `Còn ${event.seatsLeft} chỗ` : SEAT_LABELS[event.state])
