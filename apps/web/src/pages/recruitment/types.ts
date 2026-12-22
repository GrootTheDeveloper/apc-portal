import type { Page } from '../../lib/api'

export type RecruitmentDepartment = {
  id: string
  name: string
  code: string
  description?: string | null
}

export type RecruitmentRoundStatus = 'DRAFT' | 'OPEN' | 'CLOSED' | 'ARCHIVED'

export type QuestionType = 'short_text' | 'long_text' | 'single_choice' | 'multiple_choice'

export type QuestionOption = {
  id: string
  label: string
}

export type RecruitmentQuestion = {
  id: string
  type: QuestionType
  label: string
  required?: boolean
  options?: QuestionOption[]
  hidden?: boolean
}

export type RecruitmentRound = {
  id: string
  title: string
  slug: string
  description: string
  audience: string
  requirements: string
  status: RecruitmentRoundStatus
  opensAt: string
  closesAt: string
  questions: RecruitmentQuestion[]
  departments: RecruitmentDepartment[]
  clubYear?: number | null
  targetCount?: number | null
  _count?: { applications: number }
  createdAt: string
  updatedAt: string
}
export type ApplicationStatus =
  | 'NEW'
  | 'REVIEWING'
  | 'INTERVIEW'
  | 'WAITLISTED'
  | 'ACCEPTED'
  | 'REJECTED'
  | 'WITHDRAWN'

export type LookupApplicationResult = {
  profileCode: string
  applicantName: string
  roundTitle: string
  roundSlug: string
  desiredDepartmentName: string
  status: ApplicationStatus
  submittedAt: string
  updatedAt: string
  canWithdraw: boolean
}

type Person = { id: string; fullName: string }
type DepartmentRef = { id: string; name: string; code: string }

export type InterviewRecommendation = 'YES' | 'UNSURE' | 'NO'

/** Một người phỏng vấn và phiếu của người đó. `sealed`: phiếu còn kín với người đang xem. */
export type InterviewSheet = {
  interviewerId: string
  interviewer: Person & { avatarUrl: string | null }
  recommendation: InterviewRecommendation | null
  submittedAt: string | null
  sealed: boolean
}

export type ApplicationInterview<Sheet = InterviewSheet> = {
  id: string
  startAt: string
  endAt: string
  mode: 'IN_PERSON' | 'ONLINE'
  location: string | null
  onlineUrl: string | null
  status: 'SCHEDULED' | 'NO_SHOW'
  previousStartAt: string | null
  rescheduleRequest: string | null
  invitedAt: string | null
  updatedAt: string
  assessments: Sheet[]
}

type ApplicationCore = {
  id: string
  profileCode: string
  applicantName: string
  applicantEmail: string
  phoneNumber: string | null
  studentId: string
  faculty: string | null
  major: string | null
  cohort: string | null
  source: 'WEB' | 'IMPORT' | 'INVITE'
  desiredDepartmentId: string | null
  desiredDepartment: DepartmentRef | null
  status: ApplicationStatus
  /** kết quả đã chốt, có thể chưa báo cho ứng viên (`resultNotifiedAt` còn trống) */
  decision: 'ACCEPT' | 'WAITLIST' | 'REJECT' | null
  decidedAt: string | null
  decidedDepartment: DepartmentRef | null
  resultNotifiedAt: string | null
  replyDueAt: string | null
  offerReply: 'JOIN' | 'DECLINE' | null
  offerRepliedAt: string | null
  convertedUserId: string | null
  submittedAt: string
  updatedAt: string
}

export type ApplicationListItem = ApplicationCore & {
  /** người mở đơn ra đọc gần nhất khi đơn còn mới */
  openedBy: Person | null
  /** lịch hẹn mới nhất */
  interview: ApplicationInterview | null
}

/** Mọi đơn của đợt trong phạm vi người xem. `wholeRound`: thấy cả đợt, không chỉ ban mình. */
export type ApplicationList = Page<ApplicationListItem> & { wholeRound: boolean }

export type ApplicationStatusHistoryItem = {
  id: string
  fromStatus: ApplicationStatus
  toStatus: ApplicationStatus
  reason: string | null
  changedBy: Person | null
  changedAt: string
}

export type ApplicationDetail = ApplicationCore & {
  recruitmentRoundId: string
  recruitmentRound: {
    id: string
    title: string
    slug: string
    questions: RecruitmentQuestion[]
    interviewQuestions: { id: string; label: string; hidden?: boolean }[]
  }
  skills: string | null
  experience: string | null
  answers: Record<string, unknown> | null
  internalNote: string | null
  /** người sửa ghi chú lần cuối */
  reviewedBy: Person | null
  reviewedAt: string | null
  convertedUser: (Person & { username: string }) | null
  convertedAt: string | null
  statusHistories: ApplicationStatusHistoryItem[]
  interviews: ApplicationInterview<InterviewSheet & { answers: Record<string, unknown> | null; comment: string | null }>[]
}
