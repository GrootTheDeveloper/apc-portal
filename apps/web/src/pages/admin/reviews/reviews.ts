import { yearLabel } from '../../../lib/clubYear'
import { departmentText } from '../events/eventText'

export type Level = 'HIGH' | 'STEADY' | 'LOW'
export const LEVELS: readonly { value: Level; label: string }[] = [
  { value: 'HIGH', label: 'Tích cực' },
  { value: 'STEADY', label: 'Đều đặn' },
  { value: 'LOW', label: 'Ít tham gia' },
]

export type Review = { level: Level; praise: string | null; praised: boolean; updatedAt: string; /** đã có giấy khen đúng lý do đang ghi */ certified: boolean }
export type Person = {
  id: string
  fullName: string
  avatarUrl: string | null
  department: { id: string; name: string } | null
  /** đang tạm nghỉ: không đánh giá kỳ này */
  paused: boolean
  present: number
  total: number
  work: string | null
  /** câu khen soạn sẵn từ việc đã làm */
  suggestion: string
  review: Review | null
}
export type Reviews = {
  year: number
  term: number
  periods: { year: number; term: number }[]
  locked: boolean
  finalizedAt: string | null
  canEdit: boolean
  canFinalize: boolean
  canCertify: boolean
  items: Person[]
}

export const periodLabel = ({ year, term }: { year: number; term: number }) => `Học kỳ ${term}, ${yearLabel(year)}`

/** Mức mới nhất giữa bản tải về và bản vừa lưu ở máy này. */
export const newest = (loaded: Review | null, saved: Review | undefined) => (saved && (!loaded || saved.updatedAt > loaded.updatedAt) ? saved : loaded)

export const praiseOf = ({ suggestion, review }: Person) => review?.praise ?? suggestion

/** Danh sách để dán vào văn bản hoặc nhóm. */
export const praiseText = (period: { year: number; term: number }, people: readonly Person[]) =>
  [
    `Đề nghị khen thưởng, học kỳ ${period.term} năm học ${yearLabel(period.year)}`,
    ...people.map((person, index) => `${index + 1}. ${person.fullName}${person.department ? `, ${departmentText(person.department.name)}` : ''}: ${praiseOf(person)}`),
  ].join('\n')
