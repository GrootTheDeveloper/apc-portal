import type { OfficerPosition, YearDocument } from '../types'

export type Person = { id: string; fullName: string; avatarUrl: string | null }
export type LineKind = 'ROLE' | 'TASK' | 'ASSET'
export type Line = {
  /** loại và mã, vd "ROLE:CHAIR", "ASSET:<id>", "OTHER:<mã tự sinh>" cho việc gõ thêm */
  key: string
  kind: LineKind
  title: string
  state: string | null
  role: 'BOARD' | 'DEPARTMENT_MANAGER' | 'TECH_ADMIN' | 'MEMBER' | null
  position: OfficerPosition | null
  departmentId: string | null
  from: Person | null
  /** người đang giữ đã ra trường hoặc rời CLB */
  fromLeft: boolean
  to: Person | null
  note: string | null
  oldRemovedAt: string | null
  acceptedAt: string | null
}
export type PaperKey = 'minutes' | 'proposal' | 'decision'
export type Handover = {
  year: number
  /** năm học đang chạy */
  current: number
  status: 'DRAFT' | 'SCHEDULED' | 'DONE'
  effectiveAt: string
  opensAt: string
  canSchedule: boolean
  locked: boolean
  updatedAt: string | null
  lines: Line[]
  papers: Record<PaperKey, YearDocument | null>
  advisors: string | null
  people: (Person & { department: string | null })[]
  /** người trong Ban Chủ nhiệm chưa ghi chức danh nên không nằm ở dòng nào */
  unseated: string[]
}

/** Phần vừa sửa của một dòng, chưa có trong dữ liệu tải về. */
export type Edit = { toUserId?: string | null; note?: string; oldRemoved?: boolean; title?: string; removed?: boolean }
export type Edits = Record<string, Edit>

/** Dòng tải về, đè lên bằng phần vừa sửa; việc gõ thêm đứng cuối nhóm việc. */
export function applyEdits(lines: readonly Line[], edits: Edits, people: readonly Person[]): Line[] {
  const edit = (line: Line): Line => {
    const change = edits[line.key]
    if (!change) return line
    return {
      ...line,
      ...(change.title !== undefined && { title: change.title }),
      ...(change.note !== undefined && { note: change.note }),
      ...(change.oldRemoved !== undefined && { oldRemovedAt: change.oldRemoved ? (line.oldRemovedAt ?? 'now') : null }),
      ...(change.toUserId !== undefined && { to: people.find((person) => person.id === change.toUserId) ?? (line.to?.id === change.toUserId ? line.to : null) }),
    }
  }
  const blank = { kind: 'TASK' as const, state: null, role: null, position: null, departmentId: null, from: null, fromLeft: false, to: null, note: null, oldRemovedAt: null, acceptedAt: null }
  const added = Object.entries(edits)
    .filter(([key, change]) => change.title !== undefined && !lines.some((line) => line.key === key))
    .map(([key, change]) => ({ ...blank, key, title: change.title! }))
  return [...lines, ...added].filter((line) => !edits[line.key]?.removed).map(edit)
}

/** Tên trong ô chọn; chỉ ghi thêm ban khi có hai bạn trùng tên. */
export function peopleLabels(people: Handover['people']): Map<string, string> {
  const count = new Map<string, number>()
  for (const { fullName } of people) count.set(fullName, (count.get(fullName) ?? 0) + 1)
  return new Map(people.map(({ id, fullName, department }) => [id, count.get(fullName)! > 1 && department ? `${fullName}, ${department}` : fullName]))
}

/** Những dòng khác với lần lưu trước, để không gửi lại phần người nhận vừa bấm Đã nhận. */
export const changedItems = (edits: Edits, sent: Edits) =>
  Object.entries(edits).flatMap(([key, change]) => (JSON.stringify(change) === JSON.stringify(sent[key]) ? [] : [{ key, ...change }]))

export const withoutReceiver = (lines: readonly Line[], kind: LineKind) => lines.filter((line) => line.kind === kind && !line.to).length

/** Ai được thêm quyền, ai thôi quyền, và Ban Chủ nhiệm mới có mấy người. */
export function roleChanges(lines: readonly Line[]) {
  const roles = lines.filter((line) => line.kind === 'ROLE' && line.to)
  const moved = roles.filter((line) => line.to!.id !== line.from?.id)
  const receivers = new Set(roles.map((line) => line.to!.id))
  return {
    gain: new Set(moved.map((line) => line.to!.id)).size,
    lose: new Set(moved.flatMap((line) => (line.from && !receivers.has(line.from.id) ? [line.from.id] : []))).size,
    board: new Set(roles.filter((line) => line.role === 'BOARD').map((line) => line.to!.id)).size,
  }
}

const TASK_ICONS: [RegExp, string][] = [
  [/^ROUND:/, 'person_add'],
  [/^PROJECT:/, 'rocket_launch'],
  [/^YEAR_PLAN:/, 'description'],
  [/^DATA_REQUEST:/, 'shield_person'],
  [/^YEAR_PROGRAM:/, 'event'],
]
export const taskIcon = (key: string) => TASK_ICONS.find(([pattern]) => pattern.test(key))?.[1] ?? 'task_alt'
