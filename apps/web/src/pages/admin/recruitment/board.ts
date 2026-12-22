import { formatDate, formatTime, vnParts } from '../../../lib/format'
import { daysUntil } from '../../../lib/vnTime'
import type { ApplicationListItem, InterviewRecommendation } from '../../recruitment/types'

export type ColumnKey = 'new' | 'reviewing' | 'interview' | 'accepted'

export const COLUMNS: readonly { key: ColumnKey; label: string; edge: string }[] = [
  { key: 'new', label: 'Đơn mới', edge: 'border-apc-gold' },
  { key: 'reviewing', label: 'Đang xem', edge: 'border-[#9fb0c6]' },
  { key: 'interview', label: 'Phỏng vấn', edge: 'border-apc-blue' },
  { key: 'accepted', label: 'Đã nhận', edge: 'border-ink' },
]

/** Ô chọn nền trắng viền xám, để phân biệt với ô năm học. */
export const outlinedSelect = '!bg-paper !text-ink shadow-[inset_0_0_0_1.5px_var(--edge)]'

/** Link ở cuối cột. */
export const columnLinkClass = 'mx-auto mt-1 flex min-h-11 w-fit items-center px-3 font-extrabold text-apc-blue underline underline-offset-2'

/**
 * Cột của một đơn; `null` là đơn không nằm trên bảng (đã rút, không nhận, dự bị, được nhận mà từ chối). Đã chốt nhận thì
 * vào cột Đã nhận ngay, dù chưa báo cho bạn ấy.
 */
export function columnOf({ status, decision, offerReply }: Pick<ApplicationListItem, 'status' | 'decision' | 'offerReply'>): ColumnKey | null {
  if (status === 'WITHDRAWN') return null
  if (status === 'ACCEPTED' || decision === 'ACCEPT') return offerReply === 'DECLINE' ? null : 'accepted'
  if (decision) return null
  if (status === 'NEW') return 'new'
  if (status === 'REVIEWING') return 'reviewing'
  return status === 'INTERVIEW' ? 'interview' : null
}

/** Vì sao đơn không nằm trên bảng. */
export function offBoardLabel({ status, decision, offerReply }: Pick<ApplicationListItem, 'status' | 'decision' | 'offerReply'>) {
  if (status === 'WITHDRAWN') return 'Đã rút'
  if (offerReply === 'DECLINE') return 'Đã từ chối lời mời'
  return status === 'WAITLISTED' || decision === 'WAITLIST' ? 'Dự bị' : 'Không nhận'
}

export const capitalize = (text: string) => text.charAt(0).toUpperCase() + text.slice(1)

const plain = (text: string) =>
  text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/gi, 'd')
    .toLowerCase()

/** Tìm theo tên hoặc MSSV, gõ không dấu cũng ra. */
export const matches = (application: Pick<ApplicationListItem, 'applicantName' | 'studentId'>, query: string) =>
  plain(`${application.applicantName} ${application.studentId}`).includes(plain(query))

/** "Nguyễn Minh Anh" → "Minh Anh" */
export const shortName = (fullName: string) => fullName.trim().split(/\s+/).slice(-2).join(' ')
/** "Nguyễn Minh Anh" → "Anh" */
export const givenName = (fullName: string) => fullName.trim().split(/\s+/).at(-1) ?? ''

/** "Khóa 5"; đơn chỉ ghi số thì thêm chữ Khóa. */
export const cohortLabel = (cohort: string | null) => (cohort && /^\d+$/.test(cohort) ? `Khóa ${cohort}` : cohort)
export const departmentLabel = (department: { name: string } | null) => department?.name.replace(/^Ban /, '') ?? 'chưa chọn ban'

/** "Khóa 5, Sự kiện" */
export const applicationSummary = ({ cohort, desiredDepartment }: Pick<ApplicationListItem, 'cohort' | 'desiredDepartment'>) =>
  capitalize([cohortLabel(cohort), departmentLabel(desiredDepartment)].filter(Boolean).join(', '))

/** "hôm nay", "hôm qua", "20/12" */
export function dayLabel(value: string, now = new Date()) {
  const days = daysUntil(value, now)
  return days === 0 ? 'hôm nay' : days === -1 ? 'hôm qua' : formatDate(value).slice(0, 5)
}

const WEEKDAYS = ['Chủ Nhật', 'thứ Hai', 'thứ Ba', 'thứ Tư', 'thứ Năm', 'thứ Sáu', 'thứ Bảy']

/** "18:00 thứ Tư 23/12" */
export function fullTimeLabel(value: string) {
  const { year, month, day } = vnParts(value)
  return `${formatTime(value)} ${WEEKDAYS[new Date(Date.UTC(year, month - 1, day)).getUTCDay()]} ${formatDate(value).slice(0, 5)}`
}

/** "18:00 tối nay", "09:00 sáng mai", xa hơn thì "18:00 thứ Tư 23/12" */
export function timeLabel(value: string, now = new Date()) {
  const days = daysUntil(value, now)
  if (days !== 0 && days !== 1) return fullTimeLabel(value)
  const { hour } = vnParts(value)
  const part = hour < 11 ? 'sáng' : hour < 13 ? 'trưa' : hour < 18 ? 'chiều' : 'tối'
  return `${formatTime(value)} ${part} ${days === 0 ? 'nay' : 'mai'}`
}

const VOTES: readonly { key: InterviewRecommendation; label: string }[] = [
  { key: 'YES', label: 'nên nhận' },
  { key: 'UNSURE', label: 'phân vân' },
  { key: 'NO', label: 'không nhận' },
]
const NUMBERS = ['không', 'một', 'hai', 'ba', 'bốn', 'năm']
export const inWords = (count: number) => NUMBERS[count] ?? String(count)

export type CardNote = { text: string; tone: 'plain' | 'good' | 'todo' }

/** Dòng cuối của thẻ: đơn này đang chờ gì. */
export function cardNote(application: ApplicationListItem, viewerId: string | undefined, now = new Date()): CardNote {
  const { status, submittedAt, openedBy, interview } = application
  if (status === 'NEW') return { text: capitalize(dayLabel(submittedAt, now)), tone: 'plain' }
  if (status === 'REVIEWING') {
    const who = openedBy && (openedBy.id === viewerId ? 'Bạn' : shortName(openedBy.fullName))
    return { text: who ? `${who} đã mở` : `Nộp ${dayLabel(submittedAt, now)}`, tone: 'plain' }
  }
  if (!interview) return { text: 'Chưa có lịch hẹn', tone: 'todo' }
  if (interview.status === 'NO_SHOW') return { text: 'Bạn ấy không tới, chờ hẹn lại', tone: 'todo' }

  const sheets = interview.assessments
  const missing = sheets.filter((sheet) => !sheet.submittedAt)
  const upcoming = new Date(interview.startAt) > now
  if (sheets.length === 0 || (upcoming && missing.length === sheets.length)) return { text: `Hẹn ${timeLabel(interview.startAt, now)}`, tone: 'plain' }
  if (missing.some((sheet) => sheet.interviewerId === viewerId)) return { text: 'Bạn chưa ghi phiếu', tone: 'todo' }
  if (missing.length > 0) return { text: `Còn thiếu ${missing.length} phiếu`, tone: 'todo' }

  const votes = VOTES.map(({ key, label }) => ({ key, label, count: sheets.filter((sheet) => sheet.recommendation === key).length })).filter(({ count }) => count > 0)
  const [only] = votes
  if (!only) return { text: 'Đã ghi đủ phiếu', tone: 'plain' }
  if (votes.length === 1) {
    return { text: `${capitalize(inWords(only.count))} phiếu ${only.count > 1 ? 'đều ' : ''}${only.label}`, tone: only.key === 'YES' ? 'good' : 'todo' }
  }
  return { text: capitalize(votes.map(({ count, label }) => `${inWords(count)} phiếu ${label}`).join(', ')), tone: 'todo' }
}
