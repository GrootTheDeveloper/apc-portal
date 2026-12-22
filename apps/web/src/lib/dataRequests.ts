import type { ExportStatusValue } from '../components/ExportStatus'

// Kiểu và nhãn dùng chung cho trang thành viên và quản trị của yêu cầu dữ liệu, đồng ý công khai (B5).

export type ConsentPurpose = 'PUBLIC_NAME' | 'PUBLIC_PHOTO' | 'PUBLIC_PROFILE'

export const PURPOSE_LABEL: Record<ConsentPurpose, { title: string; text: string }> = {
  PUBLIC_NAME: { title: 'Tên', text: 'Hiện họ tên của bạn trên trang công khai.' },
  PUBLIC_PHOTO: { title: 'Ảnh', text: 'Hiện ảnh đại diện của bạn trên trang công khai.' },
  PUBLIC_PROFILE: { title: 'Thông tin hồ sơ', text: 'Hiện thông tin khác như kỹ năng, lĩnh vực quan tâm.' },
}

export type DataRequestType = 'EXPORT' | 'CORRECTION' | 'DELETION'
export type DataRequestStatus = 'NEW' | 'PROCESSING' | 'COMPLETED' | 'REJECTED'
export type DataScope = 'PROFILE' | 'ACTIVITY' | 'RECRUITMENT' | 'CONSENT'

export type DataRequest = {
  id: string
  type: DataRequestType
  reason: string
  scopes: DataScope[]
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
  requester: { id: string; fullName: string; studentId: string | null; status: string } | null // null: người ngoài CLB
  handledBy: { id: string; fullName: string } | null
}

export const TYPE_LABEL: Record<DataRequestType | 'STOP_CONTACT' | 'PHOTO_REMOVAL', string> = {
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
