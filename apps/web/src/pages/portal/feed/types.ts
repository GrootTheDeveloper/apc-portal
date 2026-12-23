// Khớp GET /portal/feed và các API con (docs/09-feed.md), GET /portal/me/home.

export type FeedAuthor = {
  name: string
  avatarUrl: string | null
  role: 'BOARD' | 'DEPARTMENT_MANAGER' | null
  /** "Ban Chủ nhiệm" hoặc "Trưởng ban <tên ban>"; người đã rời thì null. */
  roleLabel: string | null
}

export type FeedComment = {
  id: string
  /** Có khi là trả lời một bình luận gốc (chỉ một cấp). */
  parentId: string | null
  /** Đã ẩn, chỉ người hiện lại được mới nhận dòng này và `body` trống. */
  hidden: boolean
  body: string
  createdAt: string
  author: FeedAuthor
  likeCount: number
  likedByMe: boolean
  canHide: boolean
}

export type SeatState = 'registered' | 'open' | 'full' | 'free' | 'not_open' | 'closed' | 'ended' | 'cancelled' | 'postponed'
/** Sự kiện rút gọn kèm tình trạng chỗ của người xem. */
export type SeatEvent = {
  id: string
  title: string
  startAt: string
  endAt: string
  location: string | null
  state: SeatState
  /** null là không giới hạn */
  seatsLeft: number | null
}

export type FeedPost = {
  id: string
  /** Đã ẩn, chỉ người hiện lại được mới thấy. */
  hidden: boolean
  body: string
  imageUrl: string | null
  audience: 'ALL' | 'DEPARTMENT'
  department: { id: string; name: string } | null
  pinned: boolean
  createdAt: string
  author: FeedAuthor
  event: SeatEvent | null
  news: { id: string; slug: string; title: string; scope: string } | null
  likeCount: number
  commentCount: number
  likedByMe: boolean
  latestComments: FeedComment[]
  canEdit: boolean
  canArchive: boolean
  canPin: boolean
}

type HomePerson = { id: string; name: string; avatarUrl: string | null }
type HomeEvent = { id: string; title: string; startAt: string; endAt: string; location: string | null }
export type OnboardingStep = 'group' | 'photo' | 'profile' | 'calendar'

export type HomeData = {
  /** `registeredCount` null: sự kiện khỏi giữ chỗ */
  hosting: (HomeEvent & { registeredCount: number | null; canManage: boolean }) | null
  next: (HomeEvent & { eventType: string }) | null
  tasks: { id: string; title: string; dueAt: string | null; /** tự đánh dấu khi làm xong */ auto: boolean; context: string | null; noPhoto: string[] }[]
  upcoming: SeatEvent[]
  newMembers: (HomePerson & { joinedAt: string; departmentName: string | null })[]
  survey: { id: string; title: string } | null
  certificate: { id: string; title: string } | null
  onboarding: {
    steps: { key: OnboardingStep; done: boolean }[]
    groupUrl: string | null
    attended: boolean
    mediaAnswered: boolean
    /** đã trả lời có muốn hiện trên web CLB không */
    webAnswered: boolean
    manager: HomePerson | null
    mentor: HomePerson | null
  } | null
  /** phần bàn giao nhiệm kỳ đang chờ mình bấm Đã nhận */
  handover: {
    year: number
    effectiveAt: string
    items: { id: string; kind: 'ROLE' | 'TASK' | 'ASSET'; title: string; note: string | null; from: string | null; role: string | null }[]
  } | null
}
