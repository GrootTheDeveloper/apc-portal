import type { RegistrationLookupResult } from '../events/types'
import type { ApplicationStatus, InterviewMode } from '../recruitment/types'

export type Credentials = { email: string; code: string }

/** Đơn của chính người tra cứu; phản hồi của lookup, withdraw và reply. */
export type ApplicationResult = {
  profileCode: string
  applicantName: string
  roundTitle: string
  roundSlug: string
  /** đợt còn đang nhận đơn */
  roundOpen: boolean
  roundClosesAt: string
  resultsBy: string | null
  firstMeetingAt: string | null
  departmentName: string | null
  status: ApplicationStatus
  canWithdraw: boolean
  replyDueAt: string | null
  offerReply: 'JOIN' | 'DECLINE' | null
  interview: {
    startAt: string
    endAt: string
    mode: InterviewMode
    location: string | null
    onlineUrl: string | null
    interviewers: { name: string; photoUrl: string | null }[]
  } | null
}

/** Phản hồi POST /public/lookup: mã là mã đơn hay mã vé thì API tự biết. */
export type LookupResult = ({ kind: 'APPLICATION' } & ApplicationResult) | ({ kind: 'TICKET' } & RegistrationLookupResult)
