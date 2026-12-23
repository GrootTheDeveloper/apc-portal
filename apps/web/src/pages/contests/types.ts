import { type GuestState, type EventStatus, guestState } from '../events/types'

type Winner = { fullName: string | null; cohort: string | null; points: number }

/** GET /public/contests/:slug. Tên người đạt giải là null khi bạn ấy chưa cho hiện. */
export type PublicContest = {
  id: string
  slug: string
  title: string
  summary: string | null
  description: string
  /** bài tin kể lại buổi, nếu có */
  recapSlug: string | null
  status: EventStatus
  isPostponed: boolean
  coverImageUrl: string | null
  location: string | null
  /** vòng chung kết */
  startAt: string
  endAt: string
  qualifierStartAt: string | null
  qualifierEndAt: string | null
  registrationOpensAt: string | null
  registrationClosesAt: string | null
  allowGuestRegistration: boolean
  capacity: number | null
  registeredCount: number
  rulesFileId: string | null
  prizes: { name: string; quantity: number }[]
  /** null khi chưa báo kết quả */
  results: { name: string; winners: Winner[] }[] | null
  previous: {
    slug: string
    title: string
    startAt: string
    coverImageUrl: string | null
    hasQualifier: boolean
    contestantCount: number
    topPrize: { name: string; fullName: string | null } | null
  } | null
}

export type ContestState = 'none' | 'results' | GuestState

/** Cuộc thi đang ở bước nào với người xem; `none` là chưa công bố cuộc nào. */
export const contestState = (contest: PublicContest | null, now = new Date()): ContestState =>
  !contest ? 'none' : contest.results ? 'results' : guestState({ ...contest, isOnline: false, needsSeat: true }, now)

export const rulesUrl = (fileId: string) => `/api/public/files/${fileId}`
