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
  /** ba trường dưới cũng không có ở quyền INCIDENT; số chỉ kèm thư chưa tới */
  recipientName?: string | null
  context?: string | null
  phoneNumber?: string
}

export type DeliveryPageData = Page<DeliveryItem> & { counts: { all: number; failed: number; waiting: number } }

/** Nhãn trạng thái thống nhất (STATE-13). */
export const STATUS_LABEL: Record<DeliveryStatus, string> = {
  PENDING: 'Chờ gửi',
  SENDING: 'Đang gửi',
  RETRY: 'Chờ thử lại',
  SENT: 'Đã gửi',
  FAILED: 'Gửi lỗi',
}

export const STATUSES = Object.keys(STATUS_LABEL) as DeliveryStatus[]

/** Tên loại thư (khớp templates.ts của API); loại chưa có trong bảng thì hiện mã gốc. */
export const TYPE_LABEL: Record<string, string> = {
  APPLICATION_SUBMITTED: 'Đã nhận đơn',
  APPLICATION_INTERVIEW: 'Hẹn phỏng vấn',
  APPLICATION_RESULT: 'Báo kết quả',
  APPLICATION_STATUS: 'Trạng thái đơn',
  EVENT_REGISTRATION_CONFIRMED: 'Xác nhận giữ chỗ',
  EVENT_REGISTRATION_CONFIRMED_MEMBER: 'Xác nhận giữ chỗ (thành viên)',
  EVENT_REGISTRATION_CANCELLED: 'Đã hủy giữ chỗ',
  EVENT_REGISTRATION_CANCELLED_MEMBER: 'Đã hủy giữ chỗ (thành viên)',
  EVENT_CANCELLED: 'Hủy buổi',
  ROLE_EXPIRING: 'Vai trò sắp hết hạn',
  TEMPLATE_TEST: 'Gửi thử mẫu',
  TEST: 'Thư thử',
}

export const typeLabel = (type: string) => TYPE_LABEL[type] ?? type

export const INCIDENT_NOTE =
  'Tài khoản kỹ thuật chỉ xem được thông tin giao nhận (loại, trạng thái, số lần thử, lỗi), không thấy người nhận, và chỉ khi có sự cố đã ghi trong sổ sự cố. Mỗi lần xem đều được ghi nhật ký.'

/** Vai trò xem được danh sách theo ban hoặc toàn bộ; ai không có thì chỉ là TECH_ADMIN, đi theo mã sự cố. */
export const VIEWER_ROLES: Role[] = ['DEPARTMENT_MANAGER', 'BOARD']
