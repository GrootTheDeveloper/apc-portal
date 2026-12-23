import type { PortalEventDetail } from '../types'

// Trang sự kiện là vé: một trang, nhiều trạng thái. Mọi chỗ trên trang hỏi `sessionView`, không tự so giờ.

export type SessionState =
  | 'cancelled'
  | 'postponed'
  | 'past'
  /** đã bắt đầu, hoặc bạn tới sớm và đã điểm danh */
  | 'live'
  /** trước giờ, đã có chỗ */
  | 'registered'
  /** trước giờ, khỏi giữ chỗ */
  | 'free'
  /** trước giờ, chưa giữ chỗ: còn chỗ, hết chỗ, chưa mở, hết hạn */
  | 'open'
  | 'full'
  | 'not_open'
  | 'closed'

export type SessionView = {
  state: SessionState
  hasSeat: boolean
  /** khối họp trực tuyến: link chưa mở, hoặc vào được rồi */
  meeting: 'locked' | 'open' | null
  /** nút chính của trang; null khi khối của trạng thái đó đã có nút riêng */
  main: 'register' | 'meeting' | 'calendar' | 'update-calendar' | 'certificate' | 'others' | null
  /** còn tự hủy chỗ được */
  canCancel: boolean
}

type Session = Pick<
  PortalEventDetail,
  'status' | 'state' | 'startAt' | 'endAt' | 'needsSeat' | 'isOnline' | 'onlineUrl' | 'previousStartAt' | 'registrationClosesAt' | 'certificateId' | 'myAttendance'
> & { myRegistration: Pick<NonNullable<PortalEventDetail['myRegistration']>, 'status'> | null }

export function sessionView(event: Session, now: Date): SessionView {
  const state = stateOf(event, now)
  const hasSeat = !event.needsSeat || event.state === 'registered'
  const coming = state !== 'cancelled' && state !== 'postponed' && state !== 'past'
  const meeting = coming && event.isOnline && hasSeat ? (event.onlineUrl ? 'open' : 'locked') : null
  return {
    state,
    hasSeat,
    meeting,
    main: mainOf(event, state, meeting),
    canCancel:
      event.needsSeat &&
      // Đang hoãn thì ngày giờ và hạn cũ không còn nghĩa, nên lúc nào cũng trả chỗ được.
      (state === 'postponed' ? event.myRegistration?.status === 'REGISTERED' : coming && event.state === 'registered' && (!event.registrationClosesAt || now < new Date(event.registrationClosesAt))),
  }
}

function stateOf(event: Session, now: Date): SessionState {
  if (event.status === 'CANCELLED') return 'cancelled'
  if (event.state === 'postponed') return 'postponed'
  if (event.status !== 'PUBLISHED' || new Date(event.endAt) <= now) return 'past'
  if (new Date(event.startAt) <= now || event.myAttendance === 'PRESENT') return 'live'
  if (!event.needsSeat) return 'free'
  return event.state === 'registered' || event.state === 'full' || event.state === 'not_open' || event.state === 'closed' ? event.state : 'open'
}

function mainOf(event: Session, state: SessionState, meeting: SessionView['meeting']): SessionView['main'] {
  if (state === 'past') return event.certificateId ? 'certificate' : null
  if (meeting === 'open') return 'meeting'
  // Buổi trực tuyến đã bắt đầu mà chưa có chỗ: giữ chỗ xong mới thấy link.
  if (state === 'live') return event.isOnline && event.needsSeat && event.state === 'open' ? 'register' : null
  if (state === 'open') return 'register'
  if (state === 'registered' || state === 'free') return event.previousStartAt ? 'update-calendar' : 'calendar'
  return 'others'
}

type Moments = Pick<PortalEventDetail, 'startAt' | 'endAt' | 'onlineOpensAt' | 'registrationOpensAt' | 'registrationClosesAt'>

/** Mốc gần nhất làm trang đổi trạng thái, để trang tự tải lại đúng lúc (link họp vừa mở, buổi vừa bắt đầu...). */
export function nextMoment(event: Moments, now: Date): Date | null {
  const times = [event.startAt, event.endAt, event.onlineOpensAt, event.registrationOpensAt, event.registrationClosesAt]
    .flatMap((value) => (value ? [new Date(value).getTime()] : []))
    .filter((time) => time > now.getTime())
  return times.length > 0 ? new Date(Math.min(...times)) : null
}
