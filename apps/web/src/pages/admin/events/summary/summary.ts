// Kiểu dữ liệu và chữ của tab Tổng kết, khớp GET /admin/events/:id/summary.
import { formatDate, formatTime, formatWeekday } from '../../../../lib/format'
import { departmentText, placeText } from '../eventText'
import { CLUB_ROLES, type ClubRole } from '../prep/prep'
import type { EventAudience } from '../types'

export type EventSummary = {
  title: string
  /** buổi đã diễn ra, chưa diễn ra (gồm bản nháp, đang hoãn) hay đã hủy */
  state: 'HELD' | 'UPCOMING' | 'CANCELLED'
  audience: EventAudience
  startAt: string
  endAt: string
  location: string | null
  isOnline: boolean
  departmentName: string | null
  clubRole: ClubRole
  organizers: { fullName: string; label: string }[]
  editable: boolean
  surveyEnabled: boolean
  attendanceFinalizedAt: string | null
  registered: number
  present: number
  presentMembers: number
  /** bạn lần đầu có mặt ở một buổi của CLB */
  firstTimers: number
  /** số câu trả lời của từng mức, từ 5 xuống 1 */
  ratings: number[]
  comments: string[]
  handoverNote: string | null
  albumUrl: string | null
  dossierUrl: string | null
  certificates: { members: number; guests: number }
  recap: { id: string; published: boolean; slug: string | null; canOpen: boolean } | null
}

export const RATING_LEVELS = [
  { label: 'Rất vui', icon: 'sentiment_very_satisfied', bar: 'bg-apc-gold' },
  { label: 'Vui', icon: 'sentiment_satisfied', bar: 'bg-apc-blue' },
  { label: 'Ổn', icon: 'sentiment_neutral', bar: 'bg-[#9FB0C6]' },
  { label: 'Tạm được', icon: 'sentiment_dissatisfied', bar: 'bg-[#9FB0C6]' },
  { label: 'Chưa ổn', icon: 'sentiment_very_dissatisfied', bar: 'bg-[#9FB0C6]' },
]

export const answerCount = (ratings: readonly number[]) => ratings.reduce((sum, count) => sum + count, 0)

/** Điểm trung bình trên 5, dạng "4,5"; chưa ai trả lời thì null. */
export function averageText(ratings: readonly number[]) {
  const total = answerCount(ratings)
  if (total === 0) return null
  return (ratings.reduce((sum, count, index) => sum + count * (5 - index), 0) / total).toFixed(1).replace('.', ',')
}

/** "14 thành viên", "14 thành viên và 5 khách"; chưa có giấy nào thì null. */
export function certificateText({ members, guests }: EventSummary['certificates']) {
  return [members > 0 && `${members} thành viên`, guests > 0 && `${guests} khách`].filter(Boolean).join(' và ') || null
}

/** Báo cáo buổi soạn sẵn để dán vào mẫu của Khoa. Mục nào chưa có dữ liệu thì bỏ qua. */
export function reportText(summary: EventSummary) {
  const { present, registered, presentMembers, firstTimers, ratings } = summary
  const average = averageText(ratings)
  const role = CLUB_ROLES.find((item) => item.key === summary.clubRole)!.label.toLowerCase()
  const sameDay = formatDate(summary.startAt) === formatDate(summary.endAt)
  const day = (at: string) => `${formatWeekday(at).replace(/ \S+$/, '')} ${formatDate(at)}`
  return [
    `BÁO CÁO SAU BUỔI: ${summary.title}`,
    `Thời gian: ${day(summary.startAt)}, ${formatTime(summary.startAt)} đến ${formatTime(summary.endAt)}${sameDay ? '' : ` ${day(summary.endAt)}`}`,
    `Địa điểm: ${placeText(summary)}`,
    `Đơn vị: CLB APC${summary.departmentName ? `, ${departmentText(summary.departmentName)}` : ''} (${role})`,
    summary.organizers.length > 0 && `Ban tổ chức: ${summary.organizers.map((person) => `${person.fullName} (${person.label})`).join(', ')}`,
    `Số người tham dự: ${present}${registered > present ? ` trên ${registered} bạn giữ chỗ` : ''}, gồm ${presentMembers} thành viên và ${present - presentMembers} khách`,
    firstTimers > 0 && `Bạn lần đầu tham gia hoạt động của CLB: ${firstTimers}`,
    average && `Mức hài lòng: ${average} trên 5, theo ${answerCount(ratings)} bạn trả lời khảo sát`,
    summary.comments.length > 0 && `Góp ý của người tham dự:\n${summary.comments.map((comment) => `- ${comment}`).join('\n')}`,
    summary.handoverNote && `Rút kinh nghiệm: ${summary.handoverNote}`,
    summary.albumUrl && `Ảnh buổi: ${summary.albumUrl}`,
    summary.dossierUrl && `Hồ sơ: ${summary.dossierUrl}`,
  ]
    .filter(Boolean)
    .join('\n')
}
