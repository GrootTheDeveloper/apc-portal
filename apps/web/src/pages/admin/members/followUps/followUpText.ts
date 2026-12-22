import { formatDayMonth } from '../../../../lib/format'
import { givenName, shortName } from '../../accounts/accountTypes'

export type Outcome = 'BUSY_EXAM' | 'BORED' | 'CHANGE_DEPARTMENT' | 'WANTS_PAUSE' | 'OTHER'
type Person = { id: string; fullName: string; avatarUrl: string | null }
type Member = Person & { studentId: string | null; cohort: string | null; department: { id: string; name: string } | null }

export type OpenFollowUp = Member & {
  phoneNumber: string | null
  /** bạn ấy đã nhờ đừng liên hệ: không có số, cũng không đưa tin để chép */
  doNotContact: boolean
  /** RETURN: tạm nghỉ đã tới ngày hẹn */
  source: 'ABSENCE' | 'MANUAL' | 'RETURN'
  reason: string | null
  markedBy: string | null
  /** các buổi gần nhất, cũ trước */
  recent: { startAt: string; present: boolean }[]
  assignee: Person | null
  messagedAt: string | null
  outcome: Outcome | null
  outcomeNote: string | null
  reviewAt: string | null
  updatedAt: string | null
}
export type DoneFollowUp = Member & {
  source: 'ABSENCE' | 'MANUAL'
  markedBy: string
  assignee: Person | null
  outcome: Outcome | null
  outcomeNote: string | null
  closedAt: string
  returnedAt: string | null
}
export type FollowUps = { open: OpenFollowUp[]; done: DoneFollowUp[] }

export const OUTCOMES: readonly { value: Outcome; label: string }[] = [
  { value: 'BUSY_EXAM', label: 'Bận thi' },
  { value: 'BORED', label: 'Chưa ổn' },
  { value: 'CHANGE_DEPARTMENT', label: 'Muốn đổi ban' },
  { value: 'WANTS_PAUSE', label: 'Muốn nghỉ một kỳ' },
  { value: 'OTHER', label: 'Khác' },
]
const outcomeLabel = (outcome: Outcome) => (outcome === 'WANTS_PAUSE' ? 'Nghỉ một kỳ' : OUTCOMES.find(({ value }) => value === outcome)!.label)

/** "Sự kiện, Khóa 3" */
export const memberLine = ({ department, cohort }: Pick<Member, 'department' | 'cohort'>) => [department?.name.replace(/^Ban /, '') ?? 'Chưa có ban', cohort].filter(Boolean).join(', ')

/** Đợt vắng liền gần nhất trong các buổi đang có; `until` là buổi vắng cuối nếu sau đó bạn ấy đã đi lại. */
export function absences(recent: OpenFollowUp['recent']) {
  const last = recent.findLastIndex((item) => !item.present)
  const before = recent.slice(0, last + 1).findLastIndex((item) => item.present)
  const days = recent.slice(before + 1, last + 1).map((item) => item.startAt)
  return { days, until: last >= 0 && last < recent.length - 1 ? recent[last]!.startAt : null }
}

export function whyText({ source, markedBy, recent }: Pick<OpenFollowUp, 'source' | 'markedBy' | 'recent'>) {
  if (source === 'RETURN') return 'Đã tới ngày hẹn đi lại'
  if (source === 'MANUAL') return `${markedBy ? shortName(markedBy) : 'Ban Chủ nhiệm'} đánh dấu`
  const { days, until } = absences(recent)
  if (days.length < 2) return 'Vắng nhiều buổi'
  // Danh sách chỉ có các buổi gần nhất, vắng hết thì có thể còn vắng từ trước đó.
  if (days.length === recent.length) return `Vắng cả ${days.length} buổi gần nhất`
  return `Vắng ${days.length} buổi liền${until ? ` tới ${formatDayMonth(until)}` : ''}`
}

const DAYS = new Intl.ListFormat('vi')

/** "Vắng các buổi 08/12, 13/12 và 16/12" */
export function absentDays(recent: OpenFollowUp['recent']) {
  const days = absences(recent).days.map(formatDayMonth)
  return days.length === 0 ? null : days.length === 1 ? `Vắng buổi ${days[0]}` : `Vắng các buổi ${DAYS.format(days)}`
}

export function openState({ outcome, reviewAt, messagedAt, assignee }: Pick<OpenFollowUp, 'outcome' | 'reviewAt' | 'messagedAt' | 'assignee'>) {
  if (outcome) return { badge: outcomeLabel(outcome), className: 'admin-badge-blue', note: reviewAt ? `Xem lại ${formatDayMonth(reviewAt)}` : '' }
  if (messagedAt) return { badge: `Đã nhắn ${formatDayMonth(messagedAt)}`, className: 'admin-badge-gold', note: 'Bạn ấy chưa trả lời' }
  return { badge: 'Chưa nhắn', className: 'admin-badge-red', note: assignee ? `Tới lượt ${shortName(assignee.fullName)}` : 'Chưa có ai nhận hỏi thăm' }
}

export function doneState({ outcome, returnedAt, closedAt }: Pick<DoneFollowUp, 'outcome' | 'returnedAt' | 'closedAt'>) {
  if (outcome === 'WANTS_PAUSE') return { badge: outcomeLabel(outcome), note: 'Đã chuyển tạm nghỉ' }
  if (returnedAt && (!outcome || outcome === 'OTHER')) return { badge: 'Đã quay lại', note: `Có mặt ${formatDayMonth(returnedAt)}` }
  return { badge: outcome ? outcomeLabel(outcome) : 'Đã hỏi thăm', note: returnedAt ? `Quay lại từ ${formatDayMonth(returnedAt)}` : `Hỏi xong ${formatDayMonth(closedAt)}` }
}

export const STATES = [
  { key: 'waiting', label: 'Chưa nhắn', test: (item: OpenFollowUp) => !item.messagedAt && !item.outcome },
  { key: 'messaged', label: 'Đã nhắn', test: (item: OpenFollowUp) => !!item.messagedAt && !item.outcome },
  { key: 'review', label: 'Hẹn xem lại', test: (item: OpenFollowUp) => !!item.outcome },
] as const

/** Tin hỏi thăm soạn sẵn. Bạn vẫn đi đều mà được đánh dấu thì không nói tới chuyện vắng. */
export const careText = ({ fullName, source, recent }: Pick<OpenFollowUp, 'fullName' | 'source' | 'recent'>) =>
  `${givenName(fullName)} ơi, ${source === 'ABSENCE' || absences(recent).days.length > 1 ? 'mấy buổi rồi không thấy bạn, tụi mình nhớ bạn đó. Dạo này bạn' : 'dạo này bạn'} ổn không? Có kẹt gì thì cứ nói tụi mình nghe nha.`
