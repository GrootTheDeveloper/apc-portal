import type { ExportStatusValue } from '../components/ExportStatus'

// Kiểu và nhãn của yêu cầu về dữ liệu cá nhân và đồng ý công khai, dùng cho trang thành viên và quản trị.

export type ConsentPurpose = 'PUBLIC_NAME' | 'PUBLIC_PHOTO' | 'PUBLIC_PROFILE'

export const PURPOSE_LABEL: Record<ConsentPurpose, { title: string; text: string }> = {
  PUBLIC_NAME: { title: 'Tên', text: 'Hiện họ tên và vai trò trên trang công khai.' },
  PUBLIC_PHOTO: { title: 'Ảnh', text: 'Hiện ảnh đại diện trên trang công khai.' },
  PUBLIC_PROFILE: { title: 'Thông tin hồ sơ', text: 'Hiện khóa, ngành, câu giới thiệu, kỹ năng và dự án.' },
}

/** Thành viên tự gửi được mọi loại trừ STOP_CONTACT, loại này Ban Chủ nhiệm ghi giúp người ngoài CLB. */
export type DataRequestType = 'EXPORT' | 'CORRECTION' | 'DELETION' | 'STOP_CONTACT' | 'PHOTO_REMOVAL'
export type DataRequestStatus = 'NEW' | 'PROCESSING' | 'COMPLETED' | 'REJECTED'
export type DataScope = 'PROFILE' | 'ACTIVITY' | 'RECRUITMENT' | 'CONSENT'

export type DataRequest = {
  id: string
  type: DataRequestType
  reason: string
  scopes: DataScope[]
  /** link ảnh hoặc bài đăng, chỉ có ở yêu cầu gỡ ảnh */
  imageUrl: string | null
  /** hạn tụi mình hẹn xử lý */
  dueAt: string
  status: DataRequestStatus
  rejectReason: string | null
  result: string | null
  processingAt: string | null
  closedAt: string | null
  createdAt: string
  updatedAt: string
  exportFile: { id: string; status: ExportStatusValue; filename: string; expiresAt: string } | null
}

export type AdminDataRequest = DataRequest & {
  requester: { id: string; fullName: string; studentId: string | null; status: string } | null // null: người ngoài CLB, xem các ô subject
  subjectName: string | null
  subjectEmail: string | null
  subjectPhone: string | null
  subjectStudentId: string | null
  handledBy: { id: string; fullName: string } | null
}

export const TYPE_LABEL: Record<DataRequestType, string> = {
  EXPORT: 'Xuất dữ liệu',
  CORRECTION: 'Chỉnh sửa dữ liệu',
  DELETION: 'Xóa dữ liệu',
  STOP_CONTACT: 'Đừng liên hệ nữa',
  PHOTO_REMOVAL: 'Gỡ ảnh',
}

export const STATUS_LABEL: Record<DataRequestStatus, string> = {
  NEW: 'Mới',
  PROCESSING: 'Đang xử lý',
  COMPLETED: 'Hoàn thành',
  REJECTED: 'Từ chối',
}

export const SCOPE_LABEL: Record<DataScope, string> = {
  PROFILE: 'Tài khoản và hồ sơ thành viên',
  ACTIVITY: 'Sự kiện, điểm danh và dự án tham gia',
  RECRUITMENT: 'Hồ sơ ứng tuyển',
  CONSENT: 'Các lần đồng ý và thu hồi',
}

/** Tên người gửi ở khu quản trị, kể cả khi họ không có tài khoản. */
export const requesterName = (request: AdminDataRequest) => request.requester?.fullName ?? request.subjectName ?? 'Người ngoài CLB'
