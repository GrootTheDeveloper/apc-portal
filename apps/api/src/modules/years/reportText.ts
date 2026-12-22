import type { Term } from './terms.js'
import { termLabel } from './terms.js'

// Chữ của báo cáo sơ kết: bản để chép gửi Khoa và bản CSV. Chỗ chưa có thì để trống, không ghi 0.

type Value = number | string | null
export type ReportView = {
  year: number
  term: Term
  status: 'PLANNED' | 'RUNNING' | 'CLOSED'
  targets: { programs: number | null; visits: number | null; members: number | null; posts: number | null }
  stats: { programs: Value; events: number; projects: number; visits: Value; members: Value; posts: Value; webPosts: number; fanpagePosts: Value }
  report: { fanpageFollowers: number | null; fanpagePosts: number | null; topPost: string | null; strengths: string | null; weaknesses: string | null; proposals: string | null; retentionText: string | null }
  fallback: { fanpageFollowers: number | null; fanpagePosts: number | null }
  recruitment: { rounds: number; applications: number; accepted: number }
  rows: {
    id: string
    kind: 'EVENT' | 'PROJECT' | 'OTHER'
    title: string
    type: string | null
    date: Date | null
    dateLabel: string | null
    /** đã tính vào số chương trình; dự án chưa bàn giao thì chưa */
    counted: boolean
    present: number | null
    registered: number
    attendeeText: string | null
    rating: number | null
    dossierUrl: string | null
  }[]
}

const vnDate = new Intl.DateTimeFormat('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh', day: '2-digit', month: '2-digit', year: 'numeric' })
const decimal = (value: number) => (Math.round(value * 10) / 10).toFixed(1).replace('.', ',')

const dateOf = (row: ReportView['rows'][number]) => row.dateLabel ?? (row.date ? vnDate.format(row.date) : '')
const attendeesOf = ({ present, registered, attendeeText }: ReportView['rows'][number]) =>
  present === null ? (attendeeText?.replace(/^\d+\+?$/, '$& người') ?? '') : registered > present ? `${present} trên ${registered} bạn` : `${present} người`

function totals({ stats, targets }: ReportView) {
  return [
    { label: 'Chương trình', value: stats.programs, target: targets.programs, note: stats.programs === stats.events + stats.projects ? `${stats.events} buổi, ${stats.projects} dự án đã bàn giao` : '' },
    { label: 'Lượt tham gia', value: stats.visits, target: targets.visits, note: '' },
    { label: 'Thành viên', value: stats.members, target: targets.members, note: '' },
    { label: 'Bài viết', value: stats.posts, target: targets.posts, note: `${stats.webPosts} bài web, ${stats.fanpagePosts ?? 0} bài fanpage` },
  ]
}

export function reportText(view: ReportView) {
  const { report, fallback, recruitment, year, term } = view
  const line = (label: string, value: Value) => `- ${label}: ${value ?? ''}`.trimEnd()
  const block = (label: string, value: string | null) => [`${label}:`, ...(value ? [value] : [''])]
  const counted = view.rows.filter((row) => row.counted)
  return [
    `BÁO CÁO ${termLabel(term).toUpperCase()}, NĂM HỌC ${year}-${year + 1}`,
    'Câu lạc bộ APC',
    '',
    '1. Số liệu chung',
    ...totals(view).map(({ label, value, target, note }) => line(label, `${value ?? ''}${target === null ? '' : ` trên chỉ tiêu ${target} của cả năm`}${note ? ` (${note})` : ''}`.trim())),
    '',
    '2. Truyền thông',
    line('Người theo dõi fanpage', report.fanpageFollowers ?? fallback.fanpageFollowers),
    line('Số bài fanpage', report.fanpagePosts ?? fallback.fanpagePosts),
    line('Bài nổi nhất', report.topPost),
    '',
    '3. Tuyển thành viên',
    line('Số đợt tuyển', recruitment.rounds),
    line('Số hồ sơ', recruitment.applications),
    line('Đã nhận', recruitment.accepted),
    line('Còn lại sau 3 tới 6 tháng', report.retentionText),
    '',
    '4. Từng chương trình',
    ...counted.map((row, index) =>
      [`${index + 1}. ${row.title}`, dateOf(row), row.type, attendeesOf(row), row.rating === null ? '' : `hài lòng ${decimal(row.rating)} trên 5`, row.dossierUrl].filter(Boolean).join(', '),
    ),
    '',
    '5. Nhận xét',
    ...block('Điểm mạnh', report.strengths),
    ...block('Điểm yếu', report.weaknesses),
    ...block('Đề xuất', report.proposals),
  ].join('\n')
}

export function reportRows(view: ReportView) {
  const { report, fallback, recruitment } = view
  const row = (part: string, name: string, value: Value, more: Partial<Record<'Ngày' | 'Loại' | 'Chỉ tiêu cả năm' | 'Hài lòng (trên 5)' | 'Minh chứng', Value>> = {}) => ({
    Phần: part,
    Mục: name,
    Ngày: '',
    Loại: '',
    'Số liệu': value ?? '',
    'Chỉ tiêu cả năm': '',
    'Hài lòng (trên 5)': '',
    'Minh chứng': '',
    ...more,
  })
  return [
    ...totals(view).map(({ label, value, target }) => row('Số liệu chung', label, value, { 'Chỉ tiêu cả năm': target ?? '' })),
    row('Truyền thông', 'Người theo dõi fanpage', report.fanpageFollowers ?? fallback.fanpageFollowers),
    row('Truyền thông', 'Số bài fanpage', report.fanpagePosts ?? fallback.fanpagePosts),
    row('Truyền thông', 'Bài nổi nhất', report.topPost),
    row('Tuyển thành viên', 'Số đợt tuyển', recruitment.rounds),
    row('Tuyển thành viên', 'Số hồ sơ', recruitment.applications),
    row('Tuyển thành viên', 'Đã nhận', recruitment.accepted),
    row('Tuyển thành viên', 'Còn lại sau 3 tới 6 tháng', report.retentionText),
    ...view.rows.map((item) =>
      row('Từng chương trình', item.title, item.counted ? (item.present ?? item.attendeeText) : 'Chưa bàn giao nên chưa tính', {
        Ngày: dateOf(item),
        Loại: item.type ?? '',
        'Hài lòng (trên 5)': item.rating === null ? '' : Math.round(item.rating * 10) / 10,
        'Minh chứng': item.dossierUrl ?? '',
      }),
    ),
    row('Nhận xét', 'Điểm mạnh', report.strengths),
    row('Nhận xét', 'Điểm yếu', report.weaknesses),
    row('Nhận xét', 'Đề xuất', report.proposals),
  ]
}
