export type Work = {
  /** số buổi đứng phụ trách */
  lead: number
  /** việc khác trong ban tổ chức, ví dụ Chụp ảnh ở 4 buổi */
  parts: { label: string; count: number }[]
  posts: number
  projects: string[]
  tasks: number
  /** vắng cả ba buổi gần nhất */
  absent: boolean
  /** ngày vào CLB nếu nằm trong kỳ này */
  joinedAt: Date | null
}

const lowerFirst = (text: string) => text.charAt(0).toLowerCase() + text.slice(1)
const upperFirst = (text: string) => text.charAt(0).toUpperCase() + text.slice(1)
/** "A, B và C" */
const list = (items: string[]) => (items.length < 2 ? items.join('') : `${items.slice(0, -1).join(', ')} và ${items.at(-1)}`)
const MAX_ITEMS = 3

/** Một dòng kể việc đã làm trong kỳ, chỉ để người chọn mức nhớ lại; không phải điểm. Không có gì để kể thì là null. */
export function workSummary({ lead, parts, posts, projects, tasks, absent, joinedAt }: Work): string | null {
  const items = [
    ...(lead > 0 ? [`phụ trách ${lead} buổi`] : []),
    ...[...parts].sort((a, b) => b.count - a.count || a.label.localeCompare(b.label, 'vi')).map(({ label, count }) => `${lowerFirst(label)} ${count} buổi`),
    ...(posts > 0 ? [`viết ${posts} bài`] : []),
    ...(projects.length > 0 ? [`làm ${list(projects.slice(0, MAX_ITEMS))}`] : []),
    ...(tasks > 0 ? [`xong ${tasks} việc`] : []),
  ].slice(0, MAX_ITEMS)
  if (items.length > 0) return upperFirst(items.join(', '))
  if (absent) return 'Vắng 3 buổi liền'
  if (joinedAt) return `Vào CLB tháng ${new Date(joinedAt.getTime() + 7 * 3_600_000).getUTCMonth() + 1}`
  return null
}

/** Lý do khen viết sẵn, người đề nghị sửa lại được. */
export function praiseSuggestion(work: string | null, present: number, total: number): string {
  if (total > 0 && present === total) return [`Đi đủ ${total} buổi`, ...(work ? [lowerFirst(work)] : [])].join(', ')
  return work ?? (present > 0 ? `Có mặt ${present} trên ${total} buổi` : '')
}
