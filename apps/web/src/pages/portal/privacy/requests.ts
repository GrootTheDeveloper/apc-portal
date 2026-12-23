import type { DataRequest } from '../../../lib/dataRequests'
import { formatDate } from '../../../lib/format'
import { daysUntil } from '../../../lib/vnTime'

const NAMES: Record<DataRequest['type'], string> = {
  EXPORT: 'Yêu cầu tải dữ liệu',
  CORRECTION: 'Yêu cầu sửa thông tin',
  DELETION: 'Yêu cầu xóa thông tin liên lạc và ảnh',
  PHOTO_REMOVAL: 'Yêu cầu gỡ ảnh',
  STOP_CONTACT: 'Yêu cầu đừng liên hệ nữa',
}

/** Tên một yêu cầu; yêu cầu sửa thì nêu luôn mục cần sửa, lấy từ dòng đầu do hộp gửi yêu cầu ghi. */
export function requestTitle({ type, reason }: Pick<DataRequest, 'type' | 'reason'>): string {
  const target = type === 'CORRECTION' ? /^Mục cần sửa: (.+)$/m.exec(reason)?.[1] : undefined
  if (!target || target === 'Thông tin khác') return NAMES[type]
  return `Yêu cầu sửa ${target === 'MSSV' ? target : target.charAt(0).toLowerCase() + target.slice(1)}`
}

/** Ba bước và số bước đã qua. */
export function stepsOf({ status, createdAt }: Pick<DataRequest, 'status' | 'createdAt'>) {
  return {
    steps: [`Đã gửi ${formatDate(createdAt).slice(0, 5)}`, status === 'PROCESSING' ? 'Đang xác minh' : 'Xác minh', status === 'REJECTED' ? 'Chưa làm được' : 'Đã xong'],
    reached: status === 'NEW' ? 1 : status === 'PROCESSING' ? 2 : 3,
  }
}

/** "Còn 8 ngày"; yêu cầu đã đóng thì không còn hạn. */
export function dueText({ status, dueAt }: Pick<DataRequest, 'status' | 'dueAt'>, now = new Date()): string | null {
  if (status !== 'NEW' && status !== 'PROCESSING') return null
  const days = daysUntil(dueAt, now)
  return days > 0 ? `Còn ${days} ngày` : days === 0 ? 'Hẹn xong hôm nay' : 'Tụi mình đang trễ hẹn'
}
