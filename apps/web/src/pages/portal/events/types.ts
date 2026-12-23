// Khớp GET /portal/events và GET /portal/events/:id.

import type { ContestResult } from '../../../lib/contest'
import type { EventCardStatus } from '../../../lib/eventVisual'
import type { SeatEvent } from '../feed/types'

/** NOT_MARKED: chưa ai ghi và chưa chốt. NONE: không giữ chỗ và cũng không tới. */
export type MyAttendance = 'PRESENT' | 'EXCUSED' | 'ABSENT' | 'NOT_MARKED' | 'NONE'
export type RegistrationStatus = 'REGISTERED' | 'CANCELLED'

export type PortalEventListItem = SeatEvent & {
  slug: string
  coverImageUrl: string | null
  eventType: string
  status: EventCardStatus
  audience: 'PUBLIC' | 'CLUB' | 'DEPARTMENT'
  departmentName: string | null
  /** có họp trực tuyến; link chỉ có ở trang sự kiện, khi tới giờ */
  isOnline: boolean
  registeredCount: number
  /** năm học: 2026 là 2026-2027 */
  year: number
  myAttendance: MyAttendance
}

export type EventDocument = { id: string; title: string; linkUrl: string | null; versionId: string | null; mimeType: string | null; sharedBy: string }

export type PortalEventDetail = Omit<PortalEventListItem, 'year'> & {
  description: string
  summary: string | null
  agenda: string[]
  speaker: string | null
  speakerNote: string | null
  arriveAt: string | null
  bringNote: string | null
  publicNote: string | null
  host: { name: string; departmentName: string | null } | null
  contactPoint: string | null
  capacity: number | null
  registrationOpensAt: string | null
  registrationClosesAt: string | null
  /** false: buổi nội bộ khỏi giữ chỗ */
  needsSeat: boolean
  cancelReason: string | null
  postponeReason: string | null
  /** giờ cũ, chỉ có khi mình cần biết là buổi đã đổi giờ */
  previousStartAt: string | null
  /** chỉ có khi tới giờ và mình có chỗ */
  onlineUrl: string | null
  onlineOpensAt: string | null
  myRegistration: { status: RegistrationStatus; registrationCode: string | null; registeredAt: string; cancelledAt: string | null; checkedInAt: string | null } | null
  canCheckIn: boolean
  /** số người có mặt, chỉ có khi buổi đã qua */
  presentCount: number | null
  /** số người được mời ở buổi khỏi giữ chỗ */
  audienceCount: number | null
  /** vài người đồng ý công khai tên; người khác chỉ nằm trong số đếm */
  attendees: { id: string; fullName: string; avatarUrl: string | null }[]
  documents: EventDocument[]
  albumUrl: string | null
  askSurvey: boolean
  certificateId: string | null
  /** chỉ có khi là cuộc thi */
  contest: { qualifierStartAt: string | null; qualifierEndAt: string | null; judgeAccount: string | null; result: ContestResult | null } | null
}

export const ATTENDANCE_CHIPS: Record<MyAttendance, { label: string; className: string }> = {
  PRESENT: { label: 'Có mặt', className: 'bg-apc-blue-pale text-[#0B4A94]' },
  EXCUSED: { label: 'Có phép', className: 'bg-apc-gold-pale text-[#6B4700]' },
  ABSENT: { label: 'Vắng', className: 'bg-apc-red-pale text-apc-red-deep' },
  NOT_MARKED: { label: 'Chưa điểm danh', className: 'bg-soft text-muted' },
  NONE: { label: 'Không tham gia', className: 'bg-soft text-muted' },
}
