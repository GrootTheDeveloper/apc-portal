import type { ExportStatusValue } from '../components/ExportStatus'
import { MEMBER_STATUS_LABEL, type MemberStatus } from '../pages/admin/members/members.types'
import { daysUntil } from './vnTime'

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
  /** null: người ngoài CLB, xem các ô subject */
  requester: { id: string; fullName: string; studentId: string | null; status: string; memberStatus: MemberStatus; avatarUrl: string | null; department: { name: string } | null } | null
  /** người ngoài CLB từng nộp đơn hay giữ chỗ; null khi có tài khoản hoặc tụi mình chưa thấy dữ liệu nào */
  outsider: { kind: 'APPLICANT'; status: string } | { kind: 'GUEST'; school: string | null } | null
  /** có tên là Ban Chủ nhiệm ghi giúp, trống là người có tài khoản tự gửi trên web */
  subjectName: string | null
  subjectEmail: string | null
  subjectPhone: string | null
  subjectStudentId: string | null
  /** đã làm thật (tạo tệp, xóa dữ liệu) nhưng có thể chưa báo lại nên chưa đóng */
  executedAt: string | null
  handledBy: { id: string; fullName: string } | null
}

export const TYPE_LABEL: Record<DataRequestType, string> = {
  EXPORT: 'Xem dữ liệu',
  CORRECTION: 'Sửa dữ liệu',
  DELETION: 'Xóa dữ liệu',
  STOP_CONTACT: 'Không liên hệ',
  PHOTO_REMOVAL: 'Gỡ ảnh',
}

export const SCOPE_LABEL: Record<DataScope, string> = {
  PROFILE: 'Tài khoản và hồ sơ thành viên',
  ACTIVITY: 'Sự kiện, điểm danh và dự án tham gia',
  RECRUITMENT: 'Hồ sơ ứng tuyển',
  CONSENT: 'Các lần đồng ý và thu hồi',
}

/** Tên người gửi ở khu quản trị, kể cả khi họ không có tài khoản. */
export const requesterName = (request: AdminDataRequest) => request.requester?.fullName ?? request.subjectName ?? 'Người ngoài CLB'

const APPLICANT_LINE: Partial<Record<string, string>> = { REJECTED: 'Đơn không nhận', WITHDRAWN: 'Đơn đã rút', WAITLISTED: 'Đơn dự bị', ACCEPTED: 'Đơn được nhận' }

/** Dòng dưới tên: người này là ai với CLB. */
export function requesterLine({ requester, outsider }: Pick<AdminDataRequest, 'requester' | 'outsider'>) {
  if (requester) {
    const status = requester.memberStatus === 'ACTIVE' ? 'Thành viên' : MEMBER_STATUS_LABEL[requester.memberStatus]
    return requester.department ? `${status}, ${requester.department.name.replace(/^Ban /, '')}` : status
  }
  if (outsider?.kind === 'APPLICANT') return APPLICANT_LINE[outsider.status] ?? 'Đang nộp đơn'
  if (outsider?.kind === 'GUEST') return outsider.school ? `Khách giữ chỗ, trường ${outsider.school.replace(/^trường /i, '')}` : 'Khách giữ chỗ'
  return 'Người ngoài CLB'
}

/** Còn bao lâu tới hạn, đếm theo ngày Việt Nam; `urgent` từ ba ngày cuối. */
export function dueText(value: string, now?: Date) {
  const days = daysUntil(value, now)
  return { text: days < 0 ? `Quá hạn ${-days} ngày` : days === 0 ? 'Hạn hôm nay' : `Còn ${days} ngày`, urgent: days <= 3 }
}

/** Tin soạn sẵn để nhắn khi đã làm xong yêu cầu Ban Chủ nhiệm ghi giúp. */
export function doneMessage(name: string, { type, exportFile }: Pick<AdminDataRequest, 'type' | 'exportFile'>) {
  const done: Record<DataRequestType, string> = {
    EXPORT: exportFile ? 'tụi mình gửi bạn tệp dữ liệu tụi mình đang giữ về bạn trong APC Portal nhé.' : 'tụi mình đã tìm và không thấy dữ liệu nào của bạn trong APC Portal.',
    CORRECTION: 'tụi mình đã sửa thông tin của bạn trong APC Portal rồi.',
    DELETION: 'tụi mình đã xóa dữ liệu của bạn trong APC Portal rồi.',
    STOP_CONTACT: 'tụi mình đã ghi lại và sẽ không nhắn cho bạn nữa.',
    PHOTO_REMOVAL: 'tụi mình đã gỡ ảnh có bạn rồi.',
  }
  return `Chào ${name.trim().split(/\s+/).at(-1)}, ${done[type]} Nếu bạn cần thêm gì thì cứ nhắn lại cho tụi mình nhé.`
}
