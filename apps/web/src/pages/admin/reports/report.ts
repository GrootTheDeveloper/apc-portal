import type { StatValue, YearChoice, YearDocument, YearStatus } from '../years/types'

export type Term = 0 | 1 | 2 | 3
export const termLabel = (term: Term) => (term === 0 ? 'Cả năm' : `Học kỳ ${term}`)

/** `?term=` trên URL; trống hoặc sai thì để API chọn kỳ đang chạy. */
export const parseTerm = (value: string | null) => (/^[0-3]$/.test(value ?? '') ? (Number(value) as Term) : null)

type Texts = 'topPost' | 'strengths' | 'weaknesses' | 'proposals' | 'retentionText'
type Numbers = 'fanpageFollowers' | 'fanpagePosts'
export type ReportField = Texts | Numbers

export type ReportRow = {
  id: string
  kind: 'EVENT' | 'PROJECT' | 'OTHER'
  title: string
  type: string | null
  date: string | null
  dateLabel: string | null
  counted: boolean
  present: number | null
  registered: number
  attendeeText: string | null
  rating: number | null
  dossierUrl: string | null
}

export type Report = {
  year: number
  term: Term
  current: number
  status: YearStatus
  /** năm đã chốt: chỉ xem */
  locked: boolean
  /** false khi học kỳ này chưa có ngày bắt đầu */
  ready: boolean
  yearUpdatedAt: string | null
  semester2StartsAt: string | null
  semester3StartsAt: string | null
  targets: Record<'programs' | 'visits' | 'members' | 'posts', number | null>
  stats: Record<'programs' | 'visits' | 'members' | 'posts' | 'fanpagePosts', StatValue> & { events: number; projects: number; webPosts: number }
  report: Record<Texts, string | null> & Record<Numbers, number | null> & { updatedAt: string | null }
  /** số của bản cả năm lấy từ các học kỳ, dùng khi ô để trống */
  fallback: Record<Numbers, number | null>
  recruitment: { rounds: number; applications: number; accepted: number; retentionDue: boolean }
  rows: ReportRow[]
  copied: { at: string; text: string } | null
  submittedDocument: YearDocument | null
  years: YearChoice[]
  text: string
}

export type ReportForm = Record<ReportField, string>

export const toForm = ({ report }: Report): ReportForm => ({
  fanpageFollowers: report.fanpageFollowers?.toString() ?? '',
  fanpagePosts: report.fanpagePosts?.toString() ?? '',
  topPost: report.topPost ?? '',
  strengths: report.strengths ?? '',
  weaknesses: report.weaknesses ?? '',
  proposals: report.proposals ?? '',
  retentionText: report.retentionText ?? '',
})

const toNumber = (value: string) => (value === '' ? null : Number(value))
export const toBody = (form: ReportForm) => ({ ...form, fanpageFollowers: toNumber(form.fanpageFollowers), fanpagePosts: toNumber(form.fanpagePosts) })

const ASKED: readonly { field: ReportField; label: string; part: string }[] = [
  { field: 'fanpageFollowers', label: 'Người theo dõi fanpage', part: 'Truyền thông' },
  { field: 'fanpagePosts', label: 'Số bài fanpage', part: 'Truyền thông' },
  { field: 'strengths', label: 'Điểm mạnh', part: 'Nhận xét kỳ này' },
  { field: 'weaknesses', label: 'Điểm yếu', part: 'Nhận xét kỳ này' },
  { field: 'proposals', label: 'Đề xuất', part: 'Nhận xét kỳ này' },
]

/** Những ô còn trống trong báo cáo gửi Khoa. */
export const blanks = (form: ReportForm, fallback: Report['fallback']) =>
  ASKED.filter(({ field }) => form[field].trim() === '' && (field === 'fanpageFollowers' || field === 'fanpagePosts' ? fallback[field] === null : true))

/** Số bài đang gõ cộng ngay vào thẻ Bài viết, không chờ lưu. */
export function livePosts({ stats, report, fallback }: Report, typed: string): Pick<Report['stats'], 'posts' | 'fanpagePosts'> {
  if (toNumber(typed) === report.fanpagePosts) return stats
  const fanpagePosts = toNumber(typed) ?? fallback.fanpagePosts ?? 0
  return { posts: stats.webPosts + fanpagePosts, fanpagePosts }
}

/** "24 trên 32 bạn" khi có bạn đăng ký mà vắng, còn lại là "31 người". */
export const attendeesText = ({ present, registered, attendeeText }: ReportRow) =>
  present === null ? attendeeText?.replace(/^\d+\+?$/, '$& người') ?? 'Chưa ghi' : registered > present ? `${present} trên ${registered} bạn` : `${present} người`

/** Số của năm đã khép là số đã chốt, có thể khác số dòng trong bảng; khác thì không ghi kèm để khỏi mâu thuẫn. */
export const programsNote = ({ programs, events, projects }: Report['stats']) => (programs === events + projects ? `${events} buổi, ${projects} dự án đã bàn giao` : undefined)

export const ratingText = (rating: number) => rating.toFixed(1).replace('.', ',')
