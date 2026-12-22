import { formatTime } from '../../../lib/format'
import { daysUntil } from '../../../lib/vnTime'
import { capitalize, weekdayDate } from '../../../lib/when'

export type BusyReason = 'EXAM' | 'STUDY' | 'HOMETOWN' | 'WORK' | 'OTHER'

/** GET /portal/events/:id/my-attendance: phần của mình ở một buổi. */
export type MyAttendance = {
  event: { id: string; title: string; startAt: string; location: string | null; isOnline: boolean }
  /** trưởng ban của buổi, người thấy lời báo khi điểm danh; trống thì là Ban Chủ nhiệm */
  host: { fullName: string; avatarUrl: string | null } | null
  attendanceStatus: 'NOT_MARKED' | 'PRESENT' | 'EXCUSED' | 'ABSENT' | null
  busy: { reason: BusyReason; note: string | null } | null
  canChangeBusy: boolean
  canCheckIn: boolean
  canAppeal: boolean
  witnesses: { id: string; fullName: string }[]
  appeal: { state: 'pending' | 'accepted' | 'declined'; note: string | null; witness: string | null; sentAt: string } | null
}

/** Không có lý do sức khỏe: trường hợp đó chọn Lý do khác. */
export const BUSY_REASONS: { value: BusyReason; label: string; /** đứng sau "bạn" trong câu */ phrase: string }[] = [
  { value: 'EXAM', label: 'Bận thi', phrase: 'bận thi' },
  { value: 'STUDY', label: 'Bận học', phrase: 'bận học' },
  { value: 'HOMETOWN', label: 'Về quê', phrase: 'về quê' },
  { value: 'WORK', label: 'Đi làm', phrase: 'đi làm' },
  { value: 'OTHER', label: 'Lý do khác', phrase: 'bận hôm đó' },
]

export const busyPhrase = (reason: BusyReason) => BUSY_REASONS.find(({ value }) => value === reason)!.phrase

/** "Hôm nay 10:12", ngày khác thì "Thứ Hai 28/12 10:12" */
export const sentTime = (value: string, now?: Date) => `${daysUntil(value, now) === 0 ? 'Hôm nay' : capitalize(weekdayDate(value))} ${formatTime(value)}`
