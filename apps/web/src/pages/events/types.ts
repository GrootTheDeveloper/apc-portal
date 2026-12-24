import type { ContestResult } from '../../lib/contest'
import { seatsLabel } from '../../lib/eventVisual'
import type { Question } from '../../lib/questions'

// Kiểu dữ liệu và hằng số cho trang Sự kiện, khớp GET /public/events, /public/events/:slug (E2).
// Dùng chung cho trang danh sách, lịch, chi tiết và khối sự kiện ở trang chủ.

// Trạng thái trả về từ API. ARCHIVED chỉ gặp ở dữ liệu tra cứu/hủy đăng ký — trang công khai đã gỡ
// sự kiện lưu trữ (mở link chi tiết sẽ 404), nên giao diện không tạo liên kết cho trạng thái này.
export type EventStatus = 'PUBLISHED' | 'CANCELLED' | 'ENDED' | 'ARCHIVED'

export type EventListItem = {
  slug: string
  title: string
  coverImageUrl: string | null
  eventType: string
  status: EventStatus
  startAt: string
  endAt: string
  location: string | null
  /** diễn ra trực tuyến; link họp chỉ trả cho người đã giữ chỗ */
  isOnline: boolean
  summary: string | null
  /** null là không giới hạn */
  capacity: number | null
  registeredCount: number
  /** false: khỏi giữ chỗ, bạn cứ tới */
  needsSeat: boolean
  isPostponed: boolean
  registrationOpensAt: string | null
  registrationClosesAt: string | null
  allowGuestRegistration: boolean
  /** cuộc thi: vòng sơ loại; `startAt` là chung kết */
  qualifierStartAt: string | null
  /** số bạn có mặt, chỉ có khi đã chốt điểm danh */
  attendedCount: number | null
  /** câu số liệu viết tay cho buổi cũ */
  publicNote: string | null
  /** bài kể lại buổi này ở /news */
  recapSlug: string | null
  /** năm học: 2026 là 2026-2027 */
  year: number
}

export type EventDetail = Omit<EventListItem, 'qualifierStartAt' | 'attendedCount' | 'publicNote' | 'year'> & {
  id: string
  description: string
  agenda: string[]
  speaker: string | null
  speakerNote: string | null
  /** ban tổ chức đang đồng ý hiện tên; không có ai thì mảng rỗng */
  organizers?: { shareCode: string; fullName: string; avatarUrl: string | null; label: string }[]
  bringNote: string | null
  mapUrl: string | null
  partner: { name: string; contribution?: string | null; url?: string | null; logoUrl?: string | null } | null
  departmentName: string | null
  departmentDescription: string | null
  contactPoint: string | null
  cancelReason: string | null
  postponeReason: string | null
  /** câu hỏi thêm khi giữ chỗ */
  questions: Question[]
}

// eventType lưu tự do trong database, nên danh sách lọc là hằng số giao diện (như NEWS_CATEGORIES).
export const EVENT_TYPES = ['Workshop', 'Training', 'Tech Talk', 'Cuộc thi', 'Hackathon', 'Giao lưu'] as const

export const CONTEST_TYPE = 'Cuộc thi'

// ─── ĐĂNG KÝ CỦA KHÁCH (E3) ────────────────────────────────────────────────

/** Phản hồi POST /public/events/:slug/registrations: mã và vé, hiện một lần trên màn hình (STATE-02). */
export type GuestRegistrationResult = { registrationCode: string; ticket: RegistrationLookupResult }

export type GuestRegistrationStatus = 'REGISTERED' | 'CANCELLED'

/** Vé của khách: phản hồi POST /public/lookup (khi mã là mã vé) và POST /public/event-registrations/cancel. */
export type RegistrationLookupResult = {
  guestFullName: string | null
  guestEmail: string
  status: GuestRegistrationStatus
  attendanceStatus: 'NOT_MARKED' | 'PRESENT' | 'EXCUSED' | 'ABSENT'
  registeredAt: string
  cancelledAt: string | null
  /** mã giấy tham gia đã cấp, còn hiệu lực */
  certificateCode: string | null
  /** chỉ có khi là đăng ký dự thi */
  contest: {
    studentId: string | null
    cohort: string | null
    faculty: string | null
    phoneNumber: string | null
    judgeAccount: string | null
    qualifierStartAt: string | null
    qualifierEndAt: string | null
    rulesFileId: string | null
    /** đã báo kết quả; bạn không có điểm thì `result` vẫn trống */
    resultsOut: boolean
    /** null khi chưa báo kết quả */
    result: ContestResult | null
    /** đang cho hiện tên ở trang cuộc thi; null khi không đạt giải */
    publicName: boolean | null
  } | null
  event: {
    slug: string
    title: string
    eventType: string
    coverImageUrl: string | null
    /** có mặt từ */
    arriveAt: string | null
    /** giờ cũ, khi buổi vừa đổi giờ */
    previousStartAt: string | null
    postponedAt: string | null
    /** nhóm Zalo của buổi; cùng với `onlineUrl` chỉ có khi còn giữ chỗ */
    groupUrl: string | null
    /** khách có mặt thì được giấy tham gia, cấp lúc chốt điểm danh */
    guestCertificate: boolean
    status: EventStatus
    /** buổi đã rút khỏi web khách thì trạng thái luôn là đã hủy và không có giờ */
    startAt: string
    endAt: string
    location: string | null
    onlineUrl: string | null
    /** Web dùng để ẩn nút hủy khi đã hết hạn hủy (BR-08) */
    registrationClosesAt: string | null
    cancelReason: string | null
    departmentName: string | null
  }
}

export type GuestState = 'open' | 'full' | 'walk_in' | 'not_open' | 'closed' | 'members_only' | 'live' | 'postponed' | 'cancelled' | 'past'

type GuestEvent = Pick<
  EventDetail,
  'status' | 'startAt' | 'endAt' | 'isOnline' | 'capacity' | 'registeredCount' | 'allowGuestRegistration' | 'registrationOpensAt' | 'registrationClosesAt'
> &
  // Trang chủ không trả hai trường này.
  Partial<Pick<EventDetail, 'isPostponed' | 'needsSeat'>>

/** Người xem làm được gì với buổi này lúc này (BR-08, EVT-02). Mọi trang công khai hỏi hàm này, không tự so giờ. */
export function guestState(event: GuestEvent, now = new Date()): GuestState {
  if (event.status === 'CANCELLED') return 'cancelled'
  if (event.status !== 'PUBLISHED') return 'past'
  if (event.isPostponed) return 'postponed'
  // Buổi đã qua giờ mà tác vụ event-end chưa kịp chuyển trạng thái cũng là đã qua.
  if (new Date(event.endAt) < now) return 'past'
  if (event.allowGuestRegistration === false) return 'members_only'
  const seats = seatState(event, now)
  // Họp online đang diễn ra mà còn nhận giữ chỗ thì vẫn mời giữ chỗ, vì link nằm trên vé.
  if (new Date(event.startAt) <= now) return event.isOnline && seats === 'open' ? 'open' : 'live'
  return seats
}

function seatState(event: GuestEvent, now: Date): GuestState {
  if (event.needsSeat === false) return 'walk_in'
  if (event.registrationOpensAt && now < new Date(event.registrationOpensAt)) return 'not_open'
  if (event.registrationClosesAt && now > new Date(event.registrationClosesAt)) return 'closed'
  return event.capacity !== null && event.registeredCount >= event.capacity ? 'full' : 'open'
}

const PLAIN = 'bg-soft text-muted'
const STATE_CHIPS: Partial<Record<GuestState, { label: string; className: string }>> = {
  walk_in: { label: 'Không cần giữ chỗ', className: 'bg-apc-gold-pale text-[#6B4700]' },
  not_open: { label: 'Chưa mở giữ chỗ', className: PLAIN },
  closed: { label: 'Hết hạn giữ chỗ', className: PLAIN },
  members_only: { label: 'Dành cho thành viên', className: 'bg-apc-blue-pale text-[#0B4A94]' },
  live: { label: 'Đang diễn ra', className: 'bg-apc-red-pale text-apc-red-deep' },
  postponed: { label: 'Đang hoãn', className: 'bg-apc-gold-pale text-[#6B4700]' },
}

/** Nhãn tình trạng của buổi: "Còn 12 chỗ", "Đang hoãn"... Không giới hạn chỗ thì `null`. */
export const seatChip = (event: GuestEvent, now = new Date()) => STATE_CHIPS[guestState(event, now)] ?? seatsLabel(event, now)

/** Còn tự hủy chỗ được không, cùng luật với API (BR-08). Buổi đang hoãn thì ngày giờ và hạn cũ không còn nghĩa, nên lúc nào cũng hủy được. */
export function cancellationOpen(
  result: Pick<RegistrationLookupResult, 'status' | 'attendanceStatus'> & {
    event: Pick<RegistrationLookupResult['event'], 'status' | 'postponedAt' | 'endAt' | 'registrationClosesAt'>
  },
): boolean {
  if (result.status !== 'REGISTERED' || result.attendanceStatus === 'PRESENT' || result.event.status !== 'PUBLISHED') return false
  if (result.event.postponedAt) return true
  const now = Date.now()
  if (now >= new Date(result.event.endAt).getTime()) return false
  return result.event.registrationClosesAt === null || now < new Date(result.event.registrationClosesAt).getTime()
}
