import { formatTime, formatWeekday } from '../../../../lib/format'
import { departmentText, lowerFirst } from '../../../admin/events/eventText'
import { withYear } from '../eventLook'
import type { PortalEventDetail } from '../types'

// Các câu trên trang sự kiện.

/** "Thứ Sáu 25/12, 19:00 đến 21:00"; kết thúc ngày khác thì kèm ngày. */
export function timeRange({ startAt, endAt }: Pick<PortalEventDetail, 'startAt' | 'endAt'>, now: Date) {
  const day = formatWeekday(startAt)
  const end = day === formatWeekday(endAt) ? formatTime(endAt) : `${formatTime(endAt)} ${lowerFirst(formatWeekday(endAt))}`
  return `${withYear(day, startAt, now)}, ${formatTime(startAt)} đến ${end}`
}

/** "19:00 ngày 25/12" */
export const timeOnDate = (value: string) => `${formatTime(value)} ngày ${formatWeekday(value).split(' ').at(-1)}`

/** "Trễ 30 phút so với giờ cũ"; đổi sang ngày khác thì nhắc cả ngày cũ. */
export function shiftText(previousStartAt: string, startAt: string) {
  if (formatWeekday(previousStartAt) !== formatWeekday(startAt)) return `Giờ cũ là ${formatTime(previousStartAt)} ${lowerFirst(formatWeekday(previousStartAt))}`
  const minutes = Math.round((Date.parse(startAt) - Date.parse(previousStartAt)) / 60_000)
  const size = Math.abs(minutes)
  const amount = [size >= 60 && `${Math.floor(size / 60)} giờ`, size % 60 > 0 && `${size % 60} phút`].filter(Boolean).join(' ')
  return `${minutes > 0 ? 'Trễ' : 'Sớm'} ${amount} so với giờ cũ`
}

export function audienceText({ audience, departmentName }: Pick<PortalEventDetail, 'audience' | 'departmentName'>) {
  if (audience === 'PUBLIC') return 'Ai cũng tham gia được, miễn phí'
  return audience === 'CLUB' ? 'Cả CLB đều có thể tham gia' : `Dành cho các bạn ${departmentText(departmentName ?? undefined)}`
}

/** "Hỏi Minh Anh, Ban Truyền thông", chưa ghi ai phụ trách thì hỏi đầu mối viết tay. */
export function hostText({ host, contactPoint, departmentName }: Pick<PortalEventDetail, 'host' | 'contactPoint' | 'departmentName'>) {
  if (host) return `Hỏi ${host.name}${host.departmentName ? `, ${departmentText(host.departmentName)}` : ''}`
  return `Hỏi ${contactPoint ?? (departmentName ? departmentText(departmentName) : 'Ban Chủ nhiệm')}`
}

/** "Hoàng, Minh, Linh và các bạn khác"; không ai đồng ý hiện tên thì để trống. */
export function peopleText(attendees: PortalEventDetail['attendees'], count: number) {
  const names = attendees.slice(0, 3).map((person) => person.fullName.trim().split(/\s+/).at(-1)!)
  return names.length > 0 && count > names.length ? `${names.join(', ')} và các bạn khác` : names.join(', ')
}

const FILE_KINDS: [RegExp, string][] = [
  [/pdf/, 'Tệp PDF'],
  [/presentation|powerpoint/, 'Slide'],
  [/word/, 'Tệp Word'],
  [/sheet|excel|csv/, 'Bảng tính'],
  [/^image\//, 'Ảnh'],
]
/** "Tệp PDF do Hồ Gia Long chia sẻ" */
export const documentText = ({ mimeType, sharedBy }: Pick<PortalEventDetail['documents'][number], 'mimeType' | 'sharedBy'>) =>
  `${mimeType ? (FILE_KINDS.find(([pattern]) => pattern.test(mimeType))?.[1] ?? 'Tệp') : 'Link'} do ${sharedBy} chia sẻ`
