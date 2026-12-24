import { formatDayMonth } from '../../../lib/format'
import type { YearChoice, YearDocument } from '../years/types'

export type Person = { id: string; fullName: string; avatarUrl: string | null }
export type PlanEvent = { id: string; startAt: string; draft: boolean; final: boolean; needsSeat: boolean; capacity: number | null; registered: number; present: number | null; canOpen: boolean }

export type PlanProgram = {
  id: string
  kind: 'PROGRAM' | 'MARKER'
  status: 'PLANNED' | 'DONE' | 'CANCELLED'
  state: 'NEEDS_EVENT' | 'PREPARING' | 'DONE' | 'CANCELLED'
  inPlan: boolean
  title: string
  description: string | null
  /** "2026-12" */
  month: string
  updatedAt: string
  owner: Person | null
  event: PlanEvent | null
  eventTitle: string | null
  project: { id: string; title: string; canOpen: boolean } | null
  round: { id: string; title: string } | null
}
export type OutsideEvent = { id: string; title: string; month: string; done: boolean; owner: Person; event: PlanEvent }

export type Plan = {
  year: number
  current: number
  years: YearChoice[]
  locked: boolean
  canEdit: boolean
  document: YearDocument | null
  programs: PlanProgram[]
  outside: OutsideEvent[]
}

/** Kế hoạch đi hết nhiệm kỳ: từ tháng 9 tới tháng 10 năm sau. */
export const planMonths = (year: number) =>
  Array.from({ length: 14 }, (_, index) => {
    const month = ((8 + index) % 12) + 1
    return `${year + Math.floor((8 + index) / 12)}-${String(month).padStart(2, '0')}`
  })

/** "2026-12" → "Tháng 12/2026" */
export const monthLabel = (month: string) => `Tháng ${Number(month.slice(5))}/${month.slice(0, 4)}`

export type MonthRow = { month: string; planned: PlanProgram[]; unplanned: (PlanProgram | OutsideEvent)[]; markers: PlanProgram[] }

const cancelled = (item: PlanProgram | OutsideEvent) => 'state' in item && item.state === 'CANCELLED'
/** Theo ngày của buổi; việc chưa có buổi đứng sau, việc đã hủy đứng cuối. */
const byDate = (a: PlanProgram | OutsideEvent, b: PlanProgram | OutsideEvent) =>
  Number(cancelled(a)) - Number(cancelled(b)) || (a.event?.startAt ?? '9').localeCompare(b.event?.startAt ?? '9')

/** Xếp việc theo tháng, tháng trống thì bỏ qua. Việc đã hủy xuống cuối tháng, mốc đã bỏ thì không hiện. */
export function groupByMonth({ programs, outside }: Pick<Plan, 'programs' | 'outside'>): MonthRow[] {
  const shown = programs.filter((program) => program.kind === 'PROGRAM' || program.status !== 'CANCELLED')
  const work = shown.filter((program) => program.kind === 'PROGRAM').sort((a, b) => Number(a.state === 'CANCELLED') - Number(b.state === 'CANCELLED'))
  return [...new Set([...shown, ...outside].map((item) => item.month))].sort().map((month) => {
    const here = work.filter((program) => program.month === month)
    return {
      month,
      planned: here.filter((program) => program.inPlan),
      unplanned: [...here.filter((program) => !program.inPlan), ...outside.filter((event) => event.month === month)].sort(byDate),
      markers: shown.filter((program) => program.kind === 'MARKER' && program.month === month),
    }
  })
}

/** Dòng dưới tên buổi: "24/12, đã giữ chỗ 36/40", xong rồi thì "10/12, 21 người". */
export function eventLine(event: PlanEvent, done: boolean) {
  const day = event.final ? `Chung kết ${formatDayMonth(event.startAt)}` : formatDayMonth(event.startAt)
  if (event.draft) return `${day}, buổi còn nháp`
  if (done) return event.present === null ? `${day}, chưa chốt điểm danh` : `${day}, ${event.present} người`
  if (!event.needsSeat) return `${day}, không cần giữ chỗ`
  return event.capacity === null ? `${day}, ${event.registered} bạn đã giữ chỗ` : `${day}, đã giữ chỗ ${event.registered}/${event.capacity}`
}

/** Tên gọi trên thẻ: hai từ cuối, "Nguyễn Minh Anh" → "Minh Anh". */
export const shortName = (fullName: string) => fullName.trim().split(/\s+/).slice(-2).join(' ')

export const markerIcon = (title: string) => (/tết/i.test(title) ? 'local_florist' : /thi|ôn/i.test(title) ? 'menu_book' : 'event_busy')
