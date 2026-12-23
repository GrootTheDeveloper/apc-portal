import type { Page } from '../../lib/api'
import type { InterviewQuestion, Question } from '../../lib/questions'

export type RecruitmentDepartment = {
  id: string
  name: string
  code: string
  description?: string | null
}

export type RecruitmentRoundStatus = 'DRAFT' | 'OPEN' | 'CLOSED' | 'ARCHIVED'

export type RecruitmentQuestion = Question

export type InterviewMode = 'IN_PERSON' | 'ONLINE'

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
  /** null là tùy từng bạn */
  interviewMode: InterviewMode | null
  allowUndecided: boolean
  interviewFrom: string | null
  interviewTo: string | null
  resultsBy: string | null
  firstMeetingAt: string | null
  questions: RecruitmentQuestion[]
  departments: RecruitmentDepartment[]
  /** năm học của đợt */
  clubYear?: number | null
  targetCount?: number | null
  /** chỉ API quản trị trả */
  replyDueAt?: string | null
  _count?: { applications: number }
  /** số của đợt cũ nhập tay theo báo cáo năm; chỉ Ban Chủ nhiệm nhận được */
  importedStats?: { applications: number; accepted: number; retentionText?: string } | null
  createdAt: string
  updatedAt: string
}

/** Một dòng trong danh sách đợt ở quản trị: không kèm câu hỏi, lời giới thiệu và lịch phỏng vấn. */
export type AdminRoundRow = Omit<RecruitmentRound, 'questions' | 'description' | 'audience' | 'requirements' | 'interviewMode' | 'interviewFrom' | 'interviewTo'>

/** Đợt tuyển ở khu quản trị (`GET /admin/recruitment/:id`). */
export type AdminRecruitmentRound = RecruitmentRound & {
  replyDueAt: string | null
  interviewQuestions: InterviewQuestion[]
  _count: { applications: number }
  /** các trường dưới chỉ Ban Chủ nhiệm nhận được */
  questionsDraft?: RecruitmentQuestion[] | null
  previousRound?: { id: string; title: string } | null
  /** số bạn ghi tên chờ đợt tuyển mà chưa được nhắn */
  waitingCount?: number
}

export type ApplicationStatus =
  | 'NEW'
  | 'REVIEWING'
  | 'INTERVIEW'
  | 'WAITLISTED'
  | 'ACCEPTED'
  | 'REJECTED'
  | 'WITHDRAWN'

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
  mode: InterviewMode
  location: string | null
  onlineUrl: string | null
  status: 'SCHEDULED' | 'NO_SHOW'
  previousStartAt: string | null
  rescheduleRequest: string | null
  invitedAt: string | null
  updatedAt: string
  assessments: Sheet[]
}

type InterviewComment = { comment: string | null }

/** Một ca trong tab Phỏng vấn, kèm tin để nhắn bạn ấy và phần trùng lịch. */
export type InterviewItem = ApplicationInterview<InterviewSheet & InterviewComment> & {
  application: Pick<ApplicationCore, 'id' | 'applicantName' | 'applicantEmail' | 'phoneNumber' | 'cohort' | 'desiredDepartment' | 'updatedAt'>
  /** tin hẹn đã điền sẵn; trống khi ca đã qua hoặc thiếu dữ liệu */
  message: string | null
  /** trùng người phỏng vấn hoặc trùng chỗ. `with`: id các ca trùng mà người xem thấy được; `freeAt`: lúc cả người lẫn chỗ rảnh */
  clash: { with: string[]; people: string[]; place: boolean; freeAt: string } | null
}

export type Interviewer = Person & { avatarUrl: string | null; wholeRound: boolean; departmentIds: string[] }

/** Dữ liệu điền sẵn cho hộp hẹn phỏng vấn. */
export type InterviewSetup = {
  items: Interviewer[]
  invite: { subject: string; body: string; updatedAt: string | null }
  place: Pick<ApplicationInterview, 'mode' | 'location' | 'onlineUrl'>
}

type ApplicationCore = {
  id: string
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
  resultNotifiedBy: Person | null
  replyDueAt: string | null
  offerReply: 'JOIN' | 'DECLINE' | null
  offerRepliedAt: string | null
  /** người ghi hộ; null là bạn ấy tự bấm */
  offerRepliedBy: Person | null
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

/** Lời mời phỏng vấn thẳng mà bạn ấy chưa điền đơn. */
export type RecruitmentInvite = Person & { phoneNumber: string; department: DepartmentRef | null; createdBy: Person; createdAt: string }

/** Một bạn ghi tên chờ đợt tuyển. `contactedAt` có giờ là đã nhắn trong hôm nay. */
export type RecruitmentReminder = Person & { phoneNumber: string; source: string; contactedAt: string | null }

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
    interviewQuestions: InterviewQuestion[]
    firstMeetingAt: string | null
    replyDueAt: string | null
    departments: DepartmentRef[]
  }
  skills: string | null
  experience: string | null
  answers: Record<string, unknown> | null
  internalNote: string | null
  /** người sửa ghi chú lần cuối */
  reviewedBy: Person | null
  reviewedAt: string | null
  convertedUser: Person | null
  convertedAt: string | null
  statusHistories: ApplicationStatusHistoryItem[]
  interviews: (ApplicationInterview<InterviewSheet & InterviewComment & { answers: Record<string, unknown> | null }> & { message: string | null })[]
}
