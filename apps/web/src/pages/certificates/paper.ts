import { yearLabel } from '../../lib/clubYear'
import { formatDate, vnParts } from '../../lib/format'

/** Một giai đoạn giữ cùng một vai; `to` null là tới nay. */
export type TenurePeriod = { from: string; to: string | null; role: string; events: number }
export type PaperEvent = { eventTitle: string; startAt: string; location: string }
export type PaperPraise = { year: number; term: number; reason: string }

/** GET /portal/certificates/:id, POST /public/event-registrations/certificate */
export type PaperData = {
  id: string
  code: string
  kind: 'ATTENDANCE' | 'CONTEST' | 'TENURE' | 'PRAISE'
  recipientName: string
  studentId: string | null
  className: string | null
  roleLabel: string | null
  signerName: string | null
  issuedAt: string
  event: PaperEvent | null
  tenure: { joinedAt: string; leftAt: string | null; periods: TenurePeriod[] } | null
  praise: PaperPraise | null
  qrSvg: string
}

/** POST /public/certificates/verify */
export type VerifyResult =
  | { valid: false; code: string; revokedAt: string }
  | {
      valid: true
      code: string
      recipientName: string
      roleLabel: string | null
      issuedAt: string
      event: PaperEvent | null
      tenure: { joinedAt: string; leftAt: string | null; periods: Pick<TenurePeriod, 'from' | 'role'>[] } | null
      praise: Omit<PaperPraise, 'reason'> | null
    }

/** "10/2025", tháng theo giờ Việt Nam */
export function monthYear(value: string | Date) {
  const { month, year } = vnParts(value)
  return `${String(month).padStart(2, '0')}/${year}`
}

/** "10/2025 tới 10/2026". Mốc cuối là lúc vai mới bắt đầu, nên lùi một chút để rơi vào tháng còn giữ vai cũ. */
export function periodRange({ from, to }: Pick<TenurePeriod, 'from' | 'to'>) {
  const start = monthYear(from)
  if (!to) return `${start} tới nay`
  const end = monthYear(new Date(Date.parse(to) - 1))
  return start === end ? start : `${start} tới ${end}`
}

/** "MSSV 26123456, lớp SE26A"; thiếu phần nào thì bỏ phần đó. */
export const studentLine = ({ studentId, className }: Pick<PaperData, 'studentId' | 'className'>) => {
  const line = [studentId && `MSSV ${studentId}`, className && `lớp ${className}`].filter(Boolean).join(', ')
  return line.charAt(0).toUpperCase() + line.slice(1)
}

const ONLINE = /^(online|trực tuyến)$/i
/** "ngày 25/12/2026 tại Phòng 502" */
export const eventWhen = ({ startAt, location }: PaperEvent) => `ngày ${formatDate(startAt)} ${ONLINE.test(location.trim()) ? 'theo hình thức trực tuyến' : `tại ${location}`}`

/** "Thành viên, sau đó là Trưởng ban Truyền thông từ 11/2026"; đổi ban mà vẫn là thành viên thì kể một lần. */
export function roleStory(periods: readonly Pick<TenurePeriod, 'from' | 'role'>[]) {
  const steps = periods.map(({ from, role }) => ({ from, role: role.replace(/^Thành viên, .*/, 'Thành viên') }))
  return steps
    .filter((step, index) => step.role !== steps[index - 1]?.role)
    .map(({ from, role }, index) => (index === 0 ? role : `sau đó là ${role} từ ${monthYear(from)}`))
    .join(', ')
}

/** "học kỳ 1, năm học 2026-2027" */
export const praisePeriod = ({ year, term }: Omit<PaperPraise, 'reason'>) => `học kỳ ${term}, năm học ${yearLabel(year)}`

/** Tên tờ giấy, cũng là tên tệp khi lưu thành PDF. */
export const paperTitle = ({ event, praise }: Pick<PaperData, 'event' | 'praise'>) =>
  event ? `Giấy xác nhận, ${event.eventTitle}` : praise ? `Giấy khen ${praisePeriod(praise)}` : 'Giấy xác nhận thời gian và vai trò'
