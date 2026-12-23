// Kiểu dữ liệu và chữ của tab Chuẩn bị, khớp GET /admin/events/:id/prep.
import type { WebState } from '../../../../components/WebState'
import { partOfDay } from '../../../../lib/eventVisual'
import { formatDayMonth, formatTime, formatWeekday, toVnDatetimeInput, vnParts } from '../../../../lib/format'
import { daysUntil } from '../../../../lib/vnTime'
import { lowerFirst } from '../eventText'
import type { EventAudience, EventPaperKind, EventPaperStatus } from '../types'

export type TaskPhase = 'BEFORE' | 'DURING' | 'AFTER'
export type TaskAuto = 'SHOW_CODE' | 'FINALIZE' | 'RECAP_POST' | 'SUBMIT_REPORT'
export type ClubRole = 'HOST' | 'CO_HOST' | 'SUPPORT'

export type PrepTask = {
  id: string
  title: string
  phase: TaskPhase | null
  /** việc hệ thống tự đánh dấu, không bấm tay */
  auto: TaskAuto | null
  dueAt: string | null
  doneAt: string | null
  late: boolean
  /** `phone` chỉ có ở việc trễ, khi người xem được phép thấy số */
  assignee: { id: string; fullName: string; avatarUrl: string | null; phone: string | null } | null
}
export type Organizer = { id: string; fullName: string; avatarUrl: string | null; label: string; isLead: boolean; web: WebState }
export type Paper = { kind: EventPaperKind; status: EventPaperStatus; statusDate: string; place: string | null; note: string | null; fileName: string | null }
export type TaskTemplate = {
  key: 'WORKSHOP' | 'CONTEST'
  label: string
  /** `taken`: buổi này đã có việc đó */
  tasks: { key: string; title: string; taken: boolean }[]
  advice: { title: string; handoverNote: string } | null
}
export type Prep = {
  title: string
  audience: EventAudience
  startAt: string
  endAt: string
  hasPartner: boolean
  clubRole: ClubRole
  /** dự trù chi, nguyên đồng */
  budget: number | null
  editable: boolean
  tasks: PrepTask[]
  organizers: Organizer[]
  papers: Paper[]
  noPhoto: string[]
  previous: { title: string; presentCount: number; handoverNote: string | null } | null
  defaultTemplate: TaskTemplate['key']
  templates: TaskTemplate[]
}

export const PHASES: { key: TaskPhase; label: string }[] = [
  { key: 'BEFORE', label: 'Trước buổi' },
  { key: 'DURING', label: 'Trong buổi' },
  { key: 'AFTER', label: 'Sau buổi' },
]

export const AUTO_NOTES: Record<TaskAuto, string> = {
  SHOW_CODE: 'Tự đánh dấu khi chiếu mã',
  FINALIZE: 'Tự đánh dấu khi chốt',
  RECAP_POST: 'Tự đánh dấu khi đăng bài',
  SUBMIT_REPORT: 'Tự đánh dấu khi đính kèm báo cáo',
}

export const CLUB_ROLES: { key: ClubRole; label: string }[] = [
  { key: 'HOST', label: 'Chủ trì' },
  { key: 'CO_HOST', label: 'Phối hợp' },
  { key: 'SUPPORT', label: 'Vận hành' },
]

export const PAPERS: { kind: EventPaperKind; name: string; empty: string; upload: string }[] = [
  { kind: 'PLAN', name: 'Kế hoạch', empty: 'Chưa đính tệp', upload: 'Đính tệp' },
  { kind: 'PROPOSAL', name: 'Tờ trình', empty: 'Chưa đính tệp', upload: 'Đính tệp' },
  { kind: 'ROOM', name: 'Phiếu đăng ký phòng', empty: 'Chưa đính tệp', upload: 'Đính tệp' },
  { kind: 'BUDGET', name: 'Dự trù kinh phí', empty: 'Chưa đính tệp', upload: 'Đính tệp' },
  { kind: 'REPORT', name: 'Báo cáo sau buổi', empty: 'Chưa làm', upload: 'Tải lên' },
]

type Times = Pick<Prep, 'startAt' | 'endAt'>

/** Chữ nhỏ cạnh tên chặng: "tới thứ Năm 24/12", "thứ Sáu 25/12", "từ tối 25/12". */
export function phaseSpan(phase: TaskPhase, { startAt, endAt }: Times) {
  if (phase === 'BEFORE') return `tới ${lowerFirst(formatWeekday(new Date(new Date(startAt).getTime() - 86_400_000)))}`
  if (phase === 'DURING') return lowerFirst(formatWeekday(startAt))
  return `từ ${partOfDay(vnParts(endAt).hour)} ${formatDayMonth(endAt)}`
}

/** Hạn không kèm giờ được lưu là cuối ngày. */
const END_OF_DAY = '23:59'
export const dueInput = (dueAt: string | null) => {
  const [date = '', time = ''] = toVnDatetimeInput(dueAt).split('T')
  return { date, time: time === END_OF_DAY ? '' : time }
}

/** Ô bên phải của một việc: xong ngày nào, trễ mấy ngày, hoặc hạn. Việc trong ngày diễn ra thì ghi giờ. */
export function dueText(task: Pick<PrepTask, 'dueAt' | 'doneAt' | 'late'>, startAt: string, now = new Date()) {
  if (task.doneAt) return `Xong ${formatDayMonth(task.doneAt)}`
  if (!task.dueAt) return 'Chưa có hạn'
  if (task.late) return lateText(task.dueAt, now)
  if (daysUntil(task.dueAt, new Date(startAt)) !== 0) return formatWeekday(task.dueAt)
  const time = formatTime(task.dueAt)
  return time === END_OF_DAY ? formatDayMonth(task.dueAt) : time
}

function lateText(dueAt: string, now: Date) {
  const days = -daysUntil(dueAt, now)
  return days > 0 ? `Trễ ${days} ngày` : 'Đã quá giờ'
}

const withoutDot = (text: string) => text.trim().replace(/\.$/, '')

/** Một hoặc hai dòng dưới tên giấy. `overdue` là đã qua hạn nộp giấy. */
export function paperText(paper: Paper, overdue: boolean): { main: string; detail?: string } {
  const day = formatDayMonth(paper.statusDate)
  if (paper.status === 'RETURNED') {
    const late = overdue && paper.kind !== 'REPORT'
    const detail = [paper.note && withoutDot(paper.note), late && (paper.note ? 'đã quá hạn' : 'Đã quá hạn')].filter(Boolean).join(', ')
    return { main: `Trả lại ${day}`, ...(detail && { detail }) }
  }
  if (paper.status === 'SUBMITTED') return { main: `Đã nộp ${day}${paper.place ? `, ${paper.place}` : ''}` }
  if (paper.kind === 'ROOM' && paper.note) return { main: `Đã được duyệt và cấp ${withoutDot(paper.note)}` }
  return { main: paper.place ? `${paper.place} đã duyệt ngày ${day}` : `Đã duyệt ngày ${day}` }
}

/** Ô ghi chú đổi theo tình trạng: phòng được cấp, lý do trả lại; còn lại không hỏi. */
export function paperNoteLabel(kind: EventPaperKind, status: EventPaperStatus) {
  if (status === 'RETURNED') return 'Vì sao trả lại'
  return kind === 'ROOM' && status === 'APPROVED' ? 'Phòng được cấp' : null
}

/** Tin nhắc một bạn về việc đang trễ. */
export function remindText(task: Pick<PrepTask, 'title' | 'dueAt' | 'assignee'>, eventTitle: string, now = new Date()) {
  const name = task.assignee?.fullName.trim().split(/\s+/).at(-1) ?? 'bạn'
  const late = task.dueAt ? lowerFirst(lateText(task.dueAt, now)) : 'chưa xong'
  return `${name} ơi, việc “${task.title}” của ${eventTitle} ${late.startsWith('trễ') ? `đang ${late}` : late} rồi. Bạn xem giúp tụi mình nhé, cần thêm người hỗ trợ thì nhắn tụi mình ngay.`
}
