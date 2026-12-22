import { safeHttpUrl } from '../../../lib/content'

export type YearChoice = { year: number; state: 'LOCKED' | 'RUNNING' | 'OPEN' | 'EMPTY' }
export type YearDocument = { id: string; title: string; linkUrl: string | null; versionId: string | null }

const STATE_NOTES: Record<YearChoice['state'], string> = { LOCKED: 'đã chốt', RUNNING: 'đang chạy', OPEN: 'đang mở', EMPTY: 'chưa có việc' }

export const yearOptions = (years: readonly YearChoice[]) => years.map(({ year, state }) => ({ year, note: STATE_NOTES[state] }))

/** Link tải tệp, hoặc mở tài liệu dạng link. */
export const documentHref = ({ id, linkUrl, versionId }: YearDocument) =>
  versionId ? `/api/portal/documents/${encodeURIComponent(id)}/versions/${encodeURIComponent(versionId)}/download` : safeHttpUrl(linkUrl)

export type StatValue = number | string | null
export type YearStats = Record<'members' | 'applications' | 'accepted' | 'programs' | 'visits' | 'fanpagePosts' | 'fanpageFollowers', StatValue> & { pending: number }
export type YearStatus = 'PLANNED' | 'RUNNING' | 'CLOSED'

export type YearRow = {
  year: number
  status: YearStatus
  isManual: boolean
  note: string | null
  closedAt: string | null
  lockedAt: string | null
  officers: { id: string; fullName: string; avatarUrl: string | null }[]
  stats: YearStats
}

export type OfficerPosition = 'CHAIR' | 'VICE_STANDING' | 'VICE_ACADEMIC' | 'DEPARTMENT_HEAD'
type Department = { id: string; name: string }

export const positionLabel = (position: OfficerPosition | null, department: Department | null) => {
  if (position === 'CHAIR') return 'Chủ nhiệm'
  if (position === 'VICE_STANDING') return 'Phó Chủ nhiệm thường trực'
  if (position === 'VICE_ACADEMIC') return 'Phó Chủ nhiệm chuyên môn'
  if (position === 'DEPARTMENT_HEAD') return department ? `Trưởng ban ${department.name.replace(/^Ban /i, '')}` : 'Trưởng ban'
  return 'Ban Chủ nhiệm'
}

export type PaperKind = 'PLAN' | 'PROPOSAL' | 'ROOM' | 'BUDGET' | 'REPORT'
export type YearProgram = {
  id: string
  /** việc trong kế hoạch, hoặc buổi CLB tổ chức thêm */
  source: 'PROGRAM' | 'EVENT'
  title: string
  description: string | null
  month: string | null
  dateLabel: string | null
  startAt: string | null
  attendees: StatValue
  rating: number | null
  lesson: string | null
  papers: { kind: PaperKind; status: 'SUBMITTED' | 'APPROVED' | 'RETURNED'; statusDate: string }[]
  documents: YearDocument[]
}

export type YearDetail = {
  year: number
  current: number
  years: YearChoice[]
  status: YearStatus
  isManual: boolean
  note: string | null
  closedAt: string | null
  lockedAt: string | null
  stats: YearStats
  memberList: number | null
  handover: 'DRAFT' | 'SCHEDULED' | 'DONE' | null
  retention: string | null
  programs: YearProgram[]
  officers: { id: string; position: OfficerPosition | null; department: Department | null; fullName: string; avatarUrl: string | null; phoneNumber: string | null }[]
  vacancies: { position: OfficerPosition; department: Department | null }[]
  documents: { plan: YearDocument | null; report: YearDocument | null; proposal: (YearDocument & { effectiveAt: string }) | null }
}
