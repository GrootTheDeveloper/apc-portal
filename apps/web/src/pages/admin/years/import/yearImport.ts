import type { YearRow } from '../types'

export type ImportColumn = 'type' | 'name' | 'role' | 'department' | 'date' | 'attendees'
export type ImportRow = Record<ImportColumn, string>
export type ImportError = { row: number; column: ImportColumn; message: string }

const isEvent = (row: ImportRow) => /^bu[oổ]i/i.test(row.type.normalize('NFC').trim())

export const COLUMN_LABELS: Record<ImportColumn, string> = { type: 'Loại', name: 'Tên', role: 'Vai trò', department: 'Ban', date: 'Ngày', attendees: 'Số người tới' }

/** Hai nhóm của bước xem trước; dòng chưa rõ loại nằm ở nhóm đầu để có chỗ sửa. `index` là vị trí trong tệp. */
export function groupRows(rows: readonly ImportRow[], errors: readonly ImportError[]) {
  const groups = { members: { count: 0, names: [] as string[], errors: [] as ImportError[] }, events: { count: 0, names: [] as string[], errors: [] as ImportError[] } }
  rows.forEach((row, index) => {
    const group = isEvent(row) ? groups.events : groups.members
    group.count += 1
    if (row.name) group.names.push(row.name)
    group.errors.push(...errors.filter((error) => error.row === index))
  })
  return groups
}

export type YearPick = { year: number; state: 'MISSING' | 'SAVED' }

/**
 * Các năm nhập được: năm còn trống nằm giữa những năm đã có, và năm từng nhập tay. Năm ghi thẳng trên web không nhập lại.
 * Năm còn thiếu đứng trước.
 */
export function pickableYears(items: readonly Pick<YearRow, 'year' | 'isManual' | 'stats' | 'officers'>[], current: number): YearPick[] {
  const known = items.filter(({ year }) => year < current)
  const first = Math.min(...known.map(({ year }) => year), current - 1)
  const picks = Array.from({ length: current - first }, (_, index): YearPick | null => {
    const year = current - 1 - index
    const row = known.find((item) => item.year === year)
    if (row && !row.isManual) return null
    // Năm nhập tay mà chưa có số hay tên nào thì vẫn là còn thiếu.
    const empty = !row || (row.officers.length === 0 && row.stats.members === null && row.stats.visits === null)
    return { year, state: empty ? 'MISSING' : 'SAVED' }
  }).filter((pick) => pick !== null)
  return picks.sort((a, b) => Number(a.state === 'SAVED') - Number(b.state === 'SAVED') || b.year - a.year)
}
