import { formatDate, formatDayMonth } from '../../../../lib/format'
import { departmentLabel } from '../../../portal/feed/text'
import type { StatusAction, TimelineItem } from '../members.types'

/** "a", "a và b", "a, b và c" */
const joined = (parts: readonly string[]) => (parts.length > 1 ? `${parts.slice(0, -1).join(', ')} và ${parts.at(-1)}` : (parts[0] ?? ''))

/** "10/2025" */
const monthYear = (value: string) => formatDate(value).slice(3)

/** Một mốc ở khối "Từ ngày đầu đến nay", viết thành chữ. */
export function timelineText(item: TimelineItem): { when: string; title: string; text: string } {
  if (item.kind === 'JOINED') {
    const steps = [...(item.submittedAt ? [`nộp đơn ngày ${formatDayMonth(item.submittedAt)}`] : []), ...(item.interviewedAt ? [`phỏng vấn ngày ${formatDayMonth(item.interviewedAt)}`] : [])]
    return { when: monthYear(item.at), title: 'Vào CLB', text: sentence(steps) }
  }
  if (item.kind === 'GUEST') {
    const more = item.count - item.events.length
    return { when: monthYear(item.at), title: 'Khi còn là khách', text: sentence([`đã đến ${joined([...item.events, ...(more > 0 ? [`${more} buổi khác`] : [])])}`]) }
  }
  const role = item.title ?? 'Thành viên'
  return {
    when: `${item.year}-${item.year + 1}`,
    title: item.department ? departmentLabel(item.department) : 'Chưa vào ban',
    text: sentence([
      item.joinedAt ? (item.title ? `${role}, vào CLB từ ${monthYear(item.joinedAt)}` : `là thành viên từ ${monthYear(item.joinedAt)}`) : role,
      ...(item.attendance ? [`có mặt ${item.attendance.present} trên ${item.attendance.held} buổi`] : []),
      ...(item.led > 0 ? [`phụ trách ${item.led} buổi`] : []),
      ...(item.projects.length > 0 ? [`tham gia làm ${item.projects.join(', ')}`] : []),
    ]),
  }
}

const sentence = (parts: readonly string[]) => {
  const text = joined(parts)
  return text && `${text.charAt(0).toUpperCase()}${text.slice(1)}.`
}

export const STATUS_ACTION_LABEL: Record<StatusAction, string> = {
  PAUSE: 'Tạm nghỉ',
  EXTEND: 'Tạm nghỉ thêm',
  RESUME: 'Quay lại',
  GRADUATE: 'Ra trường',
  LEAVE: 'Rời CLB',
  EXPEL: 'Xóa tư cách thành viên',
}

export const PAUSE_REASONS = [
  { value: 'BUSY', label: 'Bận học' },
  { value: 'INTERNSHIP', label: 'Đi thực tập' },
  { value: 'HEALTH', label: 'Sức khỏe' },
  { value: 'OTHER', label: 'Khác' },
] as const
export const LEAVE_REASONS = [
  { value: 'BUSY', label: 'Bận việc riêng' },
  { value: 'TRANSFER', label: 'Chuyển trường' },
  { value: 'NOT_FIT', label: 'Chưa phù hợp' },
  { value: 'OTHER', label: 'Khác' },
] as const

/** Lý do đã chọn, viết thành chữ. */
export const reasonText = (action: StatusAction, kind: string | null) => (action === 'PAUSE' ? PAUSE_REASONS : LEAVE_REASONS).find((reason) => reason.value === kind)?.label ?? null

/** "0900000201" → "0900 000 201"; số lạ thì giữ nguyên. */
export const spacedPhone = (phone: string) => (/^0\d{9}$/.test(phone) ? phone.replace(/(\d{4})(\d{3})(\d{3})/, '$1 $2 $3') : phone)
