import { formatDayMonth, formatTime, fromVnDatetimeInput, toVnDatetimeInput } from '../../../lib/format'
import type { ApplicationListItem, RecruitmentDepartment, RecruitmentRound } from '../../recruitment/types'
import { columnOf, departmentLabel, shortName } from './board'

export type Decision = 'ACCEPT' | 'WAITLIST' | 'REJECT'

/** Phần của đợt mà hộp chốt và hộp sửa kết quả cần. */
export type DecisionRound = Pick<RecruitmentRound, 'id' | 'departments' | 'firstMeetingAt' | 'replyDueAt'>

export const DECISION_LABELS: Record<Decision, string> = { ACCEPT: 'Nhận', WAITLIST: 'Dự bị', REJECT: 'Không nhận' }
export const DECISION_BADGES: Record<Decision, string> = { ACCEPT: '!bg-apc-blue !text-paper', WAITLIST: 'admin-badge-gold', REJECT: 'admin-badge-red' }
export const DECISIONS = Object.keys(DECISION_LABELS) as Decision[]

/** "Nhận, Chuyên môn", "Dự bị" */
export const resultLabel = ({ decision, decidedDepartment }: Pick<ApplicationListItem, 'decision' | 'decidedDepartment'>) =>
  decision === 'ACCEPT' && decidedDepartment ? `Nhận, ${departmentLabel(decidedDepartment)}` : decision ? DECISION_LABELS[decision] : ''

/** "21/12, 20:15" */
export const momentLabel = (value: string) => `${formatDayMonth(value)}, ${formatTime(value)}`

/** Ban đang chọn sẵn: ban đã chốt, không có thì ban bạn ấy muốn vào, miễn là đợt này có tuyển. */
export function defaultDepartment(app: Pick<ApplicationListItem, 'decidedDepartment' | 'desiredDepartment'>, departments: readonly RecruitmentDepartment[]) {
  const wanted = (app.decidedDepartment ?? app.desiredDepartment)?.id
  return departments.some(({ id }) => id === wanted) ? wanted! : ''
}

const ahead = (value: string | null | undefined, now: Date) => !!value && new Date(value) > now
/** Tin báo nhận cần buổi đầu tiên và hạn trả lời còn ở phía trước. */
export const canOffer = (round: Pick<DecisionRound, 'firstMeetingAt' | 'replyDueAt'>, now = new Date()) => ahead(round.firstMeetingAt, now) && ahead(round.replyDueAt, now)

export type OfferDateValues = { firstMeetingAt: string; replyDueAt: string }

export const offerDateValues = (round: DecisionRound): OfferDateValues => ({
  firstMeetingAt: toVnDatetimeInput(round.firstMeetingAt),
  replyDueAt: toVnDatetimeInput(round.replyDueAt).slice(0, 10),
})

/** Ô để trống thì không gửi, API sẽ nhắc đúng ô đó. */
export const offerDateBody = ({ firstMeetingAt, replyDueAt }: OfferDateValues) => ({
  ...(firstMeetingAt && { firstMeetingAt: fromVnDatetimeInput(firstMeetingAt) }),
  ...(replyDueAt && { replyDueAt: fromVnDatetimeInput(`${replyDueAt}T23:59`) }),
})

/** Đã phỏng vấn mà chưa chốt kết quả. */
export const awaitingDecision = (items: readonly ApplicationListItem[], now = new Date()) =>
  items.filter((item) => columnOf(item) === 'interview' && item.interview?.status === 'SCHEDULED' && new Date(item.interview.startAt) < now)

const time = (value: string | null) => (value ? new Date(value).getTime() : 0)
/** Chưa báo đứng trước, rồi tới bạn báo gần nhất. */
const toNotifyFirst = (a: ApplicationListItem, b: ApplicationListItem) =>
  Number(!!a.resultNotifiedAt) - Number(!!b.resultNotifiedAt) || time(b.resultNotifiedAt) - time(a.resultNotifiedAt) || time(a.decidedAt) - time(b.decidedAt)

/** Ba nhóm của tab Báo kết quả; dự bị xếp theo thứ tự được chốt. */
export function groupResults(items: readonly ApplicationListItem[]): Record<Decision, ApplicationListItem[]> {
  const of = (decision: Decision) => items.filter((item) => item.decision === decision && item.status !== 'WITHDRAWN')
  return {
    ACCEPT: of('ACCEPT').sort(toNotifyFirst),
    WAITLIST: of('WAITLIST').sort((a, b) => time(a.decidedAt) - time(b.decidedAt)),
    REJECT: of('REJECT').sort(toNotifyFirst),
  }
}

export type NextStep = 'message' | 'account' | 'hasAccount' | 'declined' | 'overdue' | 'remind' | 'done'

/** Việc kế tiếp với một bạn đã chốt. */
export function nextStep(item: ApplicationListItem, roundReplyDueAt: string | null | undefined, now = new Date()): NextStep {
  if (!item.resultNotifiedAt) return 'message'
  if (item.decision !== 'ACCEPT') return 'done'
  if (item.convertedUserId) return 'hasAccount'
  if (item.offerReply === 'JOIN') return 'account'
  if (item.offerReply === 'DECLINE') return 'declined'
  const due = item.replyDueAt ?? roundReplyDueAt
  return due && new Date(due) <= now ? 'overdue' : 'remind'
}

/** Những bạn từ chối mà chỗ còn trống; đợt có chỉ tiêu thì đủ chỉ tiêu là hết chỗ. */
export function openSeats(items: readonly ApplicationListItem[], targetCount: number | null | undefined) {
  const declined = items.filter((item) => item.status === 'ACCEPTED' && item.offerReply === 'DECLINE')
  const accepted = items.filter((item) => columnOf(item) === 'accepted').length
  return declined.slice(0, targetCount ? Math.max(0, targetCount - accepted) : declined.length)
}

/** "Nhật Nam, Khánh An" */
export const names = (items: readonly { applicantName: string }[]) => items.map((item) => shortName(item.applicantName)).join(', ')
