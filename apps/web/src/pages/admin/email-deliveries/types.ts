import type { Page } from '../../../lib/api'
import type { Role } from '../../../lib/auth'

export type DeliveryStatus = 'PENDING' | 'SENDING' | 'RETRY' | 'SENT' | 'FAILED'

export type DeliveryItem = {
  id: string
  type: string
  /** TECH_ADMIN (quyền INCIDENT) không nhận trường này */
  recipient?: string
  status: DeliveryStatus
  attempts: number
  nextAttemptAt: string
  lastError: string | null
  createdAt: string
  updatedAt: string
  department: { id: string; name: string } | null
  /** các trường dưới cũng không có ở quyền INCIDENT; số và lời chép sang Zalo chỉ kèm thư chưa tới */
  recipientName?: string | null
  context?: string | null
  phoneNumber?: string
  zaloText?: string | null
}

export type DeliveryPageData = Page<DeliveryItem> & { counts: { all: number; failed: number; waiting: number } }

/** Hộp thư gửi đi; `replyTo` trống thì thư trả lời về chính hộp thư gửi. */
export type MailboxStatus = { from: string; configured: boolean; failing: boolean; replyTo: string | null }

/** Nhãn trạng thái (STATE-13), khớp tên các viên lọc; ba trạng thái chưa xong cùng là "Đang chờ". */
export const STATUS_LABEL: Record<DeliveryStatus, string> = {
  PENDING: 'Đang chờ',
  SENDING: 'Đang chờ',
  RETRY: 'Đang chờ',
  SENT: 'Đã gửi',
  FAILED: 'Chưa gửi được',
}

/** Tên loại thư (khớp templates.ts của API); loại chưa có trong bảng thì hiện mã gốc. */
export const TYPE_LABEL: Record<string, string> = {
  MAILING: 'Thư tự soạn',
  MAILING_TEST: 'Gửi thử thư tự soạn',
  APPLICATION_SUBMITTED: 'Đã nhận đơn',
  APPLICATION_INTERVIEW: 'Hẹn phỏng vấn',
  APPLICATION_RESULT: 'Báo kết quả',
  APPLICATION_STATUS: 'Trạng thái đơn',
  EVENT_REGISTRATION_CONFIRMED: 'Xác nhận giữ chỗ',
  EVENT_REGISTRATION_CONFIRMED_MEMBER: 'Xác nhận giữ chỗ (thành viên)',
  EVENT_REGISTRATION_CANCELLED: 'Đã hủy giữ chỗ',
  EVENT_REGISTRATION_CANCELLED_MEMBER: 'Đã hủy giữ chỗ (thành viên)',
  EVENT_RESCHEDULED: 'Đổi giờ hoặc phòng',
  EVENT_CANCELLED: 'Hủy buổi',
  CONTEST_REMINDER: 'Trước ngày thi',
  ROLE_EXPIRING: 'Vai trò sắp hết hạn',
  ACCOUNT_INVITE: 'Mời vào Portal',
  PASSWORD_LINK: 'Link đặt lại mật khẩu',
  PASSWORD_CHANGED: 'Báo đã đổi mật khẩu',
  TEMPLATE_TEST: 'Gửi thử mẫu',
  TEST: 'Thư thử',
}

/** Link đặt lại mật khẩu chỉ dùng trong 60 phút: người nhận tự xin link mới, không gửi lại thư cũ. */
export const canResend = (item: { status: DeliveryStatus; type: string }) => item.status === 'FAILED' && item.type !== 'PASSWORD_LINK'

export const typeLabel = (type: string) => TYPE_LABEL[type] ?? type

export const INCIDENT_NOTE =
  'Với quyền kỹ thuật, bạn xem được loại thư, tình trạng, số lần thử và lỗi, còn người nhận thì được ẩn. Mục này chỉ mở khi có sự cố đã ghi trong sổ sự cố, và mỗi lần xem đều được ghi vào nhật ký.'

/** Vai trò xem được danh sách theo ban hoặc toàn bộ; ai không có thì chỉ là TECH_ADMIN, đi theo mã sự cố. */
export const VIEWER_ROLES: Role[] = ['DEPARTMENT_MANAGER', 'BOARD']
