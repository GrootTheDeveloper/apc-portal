import { formatTime } from '../../lib/format'
import { formatDay } from '../../lib/when'
import { daysUntil } from '../../lib/vnTime'
import type { RegistrationLookupResult } from '../events/types'
import type { ApplicationResult, Credentials } from './types'

const HANDED_MS = 30 * 60_000

/**
 * Mã và email nằm trong `state` của trang, không lên URL vì URL bị ghi log (OPS-11). Tải lại hay bấm Lùi vẫn mở được đơn,
 * nhưng quá 30 phút từ lúc mở thì thôi: máy dùng chung, người ngồi sau không mở được. `fresh` là vừa được đưa sang, lịch sử chưa ghi giờ.
 */
export function handedOver(state: unknown, now = Date.now()): (Credentials & { at: number; fresh: boolean }) | 'expired' | null {
  const { email, code, at } = (state ?? {}) as Partial<Record<keyof Credentials | 'at', unknown>>
  if (typeof email !== 'string' || typeof code !== 'string') return null
  if (typeof at !== 'number') return { email, code, at: now, fresh: true }
  return now - at < HANDED_MS ? { email, code, at, fresh: false } : 'expired'
}

export type ApplicationState =
  | 'reading'
  /** đã qua vòng đơn, chưa có giờ hẹn */
  | 'invited'
  | 'interview'
  /** nói chuyện xong, chờ kết quả */
  | 'interviewed'
  | 'waitlisted'
  | 'accepted'
  | 'joined'
  | 'declined'
  /** được nhận nhưng quá hạn trả lời */
  | 'expired'
  | 'rejected'
  | 'withdrawn'

/** Màn hiện cho ứng viên. Quá giờ hẹn, quá hạn trả lời tính lúc xem, không cần API đổi trạng thái. */
export function applicationState(app: Pick<ApplicationResult, 'status' | 'interview' | 'offerReply' | 'replyDueAt'>, now = new Date()): ApplicationState {
  switch (app.status) {
    case 'WAITLISTED':
      return 'waitlisted'
    case 'REJECTED':
      return 'rejected'
    case 'WITHDRAWN':
      return 'withdrawn'
    case 'ACCEPTED':
      if (app.offerReply) return app.offerReply === 'JOIN' ? 'joined' : 'declined'
      return app.replyDueAt && new Date(app.replyDueAt) < now ? 'expired' : 'accepted'
    default:
      if (app.interview) return new Date(app.interview.endAt) <= now ? 'interviewed' : 'interview'
      return app.status === 'INTERVIEW' ? 'invited' : 'reading'
  }
}

export type TicketState = 'seated' | 'cancelled' | 'eventCancelled' | 'past'

export function ticketState(ticket: Pick<RegistrationLookupResult, 'status'> & { event: Pick<RegistrationLookupResult['event'], 'status' | 'postponedAt' | 'endAt' | 'cancelReason'> }, now = new Date()): TicketState {
  // Buổi đã hủy rồi lưu trữ thì vẫn là đã hủy.
  if (ticket.event.status === 'CANCELLED' || ticket.event.cancelReason) return 'eventCancelled'
  if (ticket.status === 'CANCELLED') return 'cancelled'
  // Đang hoãn thì chưa diễn ra, dù ngày cũ đã qua.
  if (ticket.event.status === 'PUBLISHED' && ticket.event.postponedAt) return 'seated'
  return ticket.event.status !== 'PUBLISHED' || new Date(ticket.event.endAt) <= now ? 'past' : 'seated'
}

/** "Giờ mới là 19:00, trễ hơn 30 phút"; dời sang ngày khác thì ghi ngày. Không đổi giờ thì `null`. */
export function timeChange(previousStartAt: string | null, startAt: string): string | null {
  if (!previousStartAt) return null
  const minutes = Math.round((new Date(startAt).getTime() - new Date(previousStartAt).getTime()) / 60_000)
  if (minutes === 0) return null
  if (daysUntil(startAt, new Date(previousStartAt)) !== 0) return `Buổi dời sang ${formatTime(startAt)} ${formatDay(startAt)}`
  const [hours, rest] = [Math.floor(Math.abs(minutes) / 60), Math.abs(minutes) % 60]
  const length = [hours && `${hours} giờ`, rest && `${rest} phút`].filter(Boolean).join(' ')
  return `Giờ mới là ${formatTime(startAt)}, ${minutes > 0 ? 'trễ' : 'sớm'} hơn ${length}`
}

export const onCampus = (place: string) => /phòng|tòa|lầu|giảng đường|sân trường|hội trường/i.test(place)

/** Bản đồ cho nơi hẹn. Phòng trong trường thì tìm trường, vì bản đồ không biết số phòng. */
export function mapUrl(place: string): string {
  const query = onCampus(place) ? 'Trường Đại học Quản lý và Công nghệ TP.HCM' : place
  return `https://www.google.com/maps/search/?${new URLSearchParams({ api: '1', query })}`
}

/** Ở màn vé và màn đơn chỉ nút đỏ có mép nổi, các nút phụ phẳng và nhỏ chữ hơn. */
export const flatButtons =
  '[&_:is(.btn-outline,.btn-blue,.btn-danger)]:!rounded-[9px] [&_:is(.btn-outline,.btn-blue,.btn-danger)]:!text-[15.5px] [&_.btn-outline]:!shadow-[inset_0_0_0_1.5px_#9FB0C6] [&_.btn-blue]:!shadow-none [&_.btn-danger]:!shadow-[inset_0_0_0_2px_#C23B22]'
