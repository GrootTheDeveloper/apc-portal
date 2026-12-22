// Kiểu dữ liệu cho trang quản trị Sự kiện, khớp GET /admin/events (AdminEventRow) và GET /admin/events/:id (AdminEvent).

import type { Page } from '../../../lib/api'
import type { QuestionType, RecruitmentQuestion } from '../../recruitment/types'

export type AdminEventStatus = 'DRAFT' | 'PUBLISHED' | 'CANCELLED' | 'ENDED' | 'ARCHIVED'

export type EventAudience = 'PUBLIC' | 'CLUB' | 'DEPARTMENT'

export const CONTEST_TYPE = 'Cuộc thi'

/** Câu hỏi thêm lúc giữ chỗ. Câu "chọn nhiều" chỉ có một lựa chọn là ô tick. */
export type EventQuestion = Omit<RecruitmentQuestion, 'type'> & { type: QuestionType | 'scale' | 'link' }

export type EventPartner = { name: string; contribution?: string | null; url?: string | null; logoUrl?: string | null }

export type EventPaperKind = 'PLAN' | 'PROPOSAL' | 'ROOM' | 'BUDGET' | 'REPORT'
export const PAPER_LABELS: Record<EventPaperKind, string> = {
  PLAN: 'kế hoạch',
  PROPOSAL: 'tờ trình',
  ROOM: 'phiếu đăng ký phòng',
  BUDGET: 'dự trù kinh phí',
  REPORT: 'báo cáo',
}

export type AdminEvent = {
  id: string
  slug: string
  title: string
  description: string
  coverImageUrl: string | null
  eventType: string
  status: AdminEventStatus
  audience: EventAudience
  /** Ban quản lý sự kiện — null là sự kiện toàn CLB, chỉ BOARD xem được (EVT-02) */
  departmentId: string | null
  department: { id: string; name: string; code: string } | null
  contactPoint: string | null
  createdBy: { id: string; fullName: string }
  location: string | null
  onlineUrl: string | null
  startAt: string
  endAt: string
  registrationOpensAt: string | null
  registrationClosesAt: string | null
  /** null là không giới hạn */
  capacity: number | null
  allowGuestRegistration: boolean
  cancelReason: string | null
  cancelledAt: string | null
  summary: string | null
  agenda: string[]
  speaker: string | null
  speakerNote: string | null
  arriveAt: string | null
  bringNote: string | null
  mapUrl: string | null
  groupUrl: string | null
  partner: EventPartner | null
  seriesName: string | null
  questions: EventQuestion[]
  surveyEnabled: boolean
  guestCertificate: boolean
  /** quản lý ban đã gửi Ban Chủ nhiệm duyệt */
  publishRequestedAt: string | null
  /** đang hoãn; `status` vẫn là PUBLISHED */
  postponedAt: string | null
  postponeReason: string | null
  /** giờ cũ của lần đổi giờ gần nhất */
  previousStartAt: string | null
  /** lần đổi giờ, đổi chỗ, hoãn hoặc hủy gần nhất */
  noticeAt: string | null
  /** cuộc thi: vòng sơ loại; `startAt`, `endAt` là chung kết */
  qualifierStartAt: string | null
  qualifierEndAt: string | null
  /** null là thi từng người */
  teamSize: number | null
  rulesFile: { id: string; originalName: string } | null
  /** Chốt điểm danh (E6): set thì chỉ BOARD sửa được kết quả, kèm lý do — web khóa ô theo hai trường này */
  attendanceFinalizedAt: string | null
  attendanceFinalizedBy: { id: string; fullName: string } | null
  createdAt: string
  updatedAt: string
  /** Số đăng ký còn hiệu lực (REGISTERED) — đếm sẵn ở API (FLOW-15) */
  registeredCount: number
}

/** GET /admin/events/:id có thêm số khách chưa được báo và giấy tờ bị trường trả lại. */
export type AdminEventDetail = AdminEvent & {
  pendingNotices: number
  returnedPapers: { kind: EventPaperKind; statusDate: string; note: string | null }[]
}

/** Bốn mục của trang danh sách, cộng mục lưu trữ. */
export type EventView = 'upcoming' | 'draft' | 'done' | 'cancelled' | 'archived'

export type AdminEventRow = Pick<
  AdminEvent,
  | 'id' | 'title' | 'eventType' | 'status' | 'audience' | 'location' | 'startAt' | 'endAt' | 'registrationOpensAt' | 'registrationClosesAt' | 'capacity'
  | 'cancelReason' | 'cancelledAt' | 'postponedAt' | 'publishRequestedAt' | 'qualifierStartAt' | 'registeredCount'
> & {
  department: { id: string; name: string } | null
  isOnline: boolean
  /** giấy bắt buộc còn thiếu; buổi nội bộ luôn rỗng */
  missingPapers: EventPaperKind[]
  /** số bạn dự kiến của buổi khỏi giữ chỗ; buổi cần giữ chỗ là null */
  expectedCount: number | null
}

export type AdminEventPage = Page<AdminEventRow> & { viewCounts: Record<EventView, number> }

/** Nhãn trạng thái trên trang quản trị — DRAFT chỉ gặp ở /admin, khác các nhãn trang công khai. */
export const ADMIN_EVENT_STATUS_LABELS: Record<AdminEventStatus, { label: string; className: string }> = {
  DRAFT: { label: 'Bản nháp', className: 'admin-badge-gold' },
  PUBLISHED: { label: 'Đang công bố', className: 'admin-badge-blue' },
  CANCELLED: { label: 'Đã hủy', className: 'admin-badge-red' },
  ENDED: { label: 'Đã kết thúc', className: '' },
  ARCHIVED: { label: 'Lưu trữ', className: '' },
}

export const AUDIENCE_LABELS: Record<EventAudience, string> = {
  PUBLIC: 'Mở cho sinh viên',
  CLUB: 'Cả CLB',
  DEPARTMENT: 'Một ban',
}

// ─── E6: đăng ký & điểm danh (FLOW-16) — khớp POST /admin/events/:id/registrations/search ──

export type EventRegistrationStatus = 'REGISTERED' | 'CANCELLED'

export type AttendanceStatus = 'NOT_MARKED' | 'PRESENT' | 'EXCUSED' | 'ABSENT'

export type EventRegistrationItem = {
  id: string
  status: EventRegistrationStatus
  attendanceStatus: AttendanceStatus
  registeredAt: string
  cancelledAt: string | null
  /** MEMBER lấy từ tài khoản, GUEST từ thông tin khách nhập lúc đăng ký (E3) */
  attendeeType: 'MEMBER' | 'GUEST'
  fullName: string | null
  email: string | null
  studentId: string | null
}

/** `attendanceCounts`: tiến độ điểm danh của cả buổi, không theo trang hay từ khóa. */
export type RegistrationSearchResult = Page<EventRegistrationItem> & { attendanceCounts: Record<AttendanceStatus, number> }

export type ExportCreated = {
  id: string
  status: string
  filename: string
  expiresAt: string
}
