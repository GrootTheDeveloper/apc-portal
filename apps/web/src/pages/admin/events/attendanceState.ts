// Hàm thuần và nhãn của trang Điểm danh, tách khỏi component để test được.
import { shortName } from '../recruitment/board'
import { departmentText } from './eventText'
import type { AttendanceData, AttendanceRow, AttendanceStatus, AttendeeKind, BusyReason } from './types'

export const ATTENDANCE_LABELS: Record<AttendanceStatus, string> = {
  NOT_MARKED: 'Chưa điểm danh',
  PRESENT: 'Có mặt',
  EXCUSED: 'Vắng có phép',
  ABSENT: 'Vắng',
}

export const BUSY_LABELS: Record<BusyReason, string> = {
  EXAM: 'có lịch thi',
  STUDY: 'bận học',
  HOMETOWN: 'về quê',
  WORK: 'bận làm',
  OTHER: 'có lý do khác',
}

/** Một người chỉ có một dòng trong buổi; thành viên có thể chưa có mã dòng nên lấy mã người. */
export const rowKey = (row: Pick<AttendanceRow, 'id' | 'userId'>) => row.userId ?? row.id!

/** Một lượt bấm đang chờ gửi. `from` là kết quả máy chủ lúc bấm, để không ghi đè lên người khác. */
export type Mark = { from?: AttendanceStatus; to?: AttendanceStatus; noPhoto?: boolean; at: string }
export type Queue = Record<string, Mark>
/** Các dòng máy chủ vừa trả sau khi lưu, kèm lúc trả. */
export type Saved = Record<string, { row: AttendanceRow; asOf: string }>

/** Danh sách máy chủ biết: bản tải gần nhất, cộng các dòng lưu sau lúc bản đó được đọc. */
export function serverRows(data: Pick<AttendanceData, 'asOf' | 'items'>, saved: Saved): AttendanceRow[] {
  const newer = new Map(Object.entries(saved).flatMap(([key, item]) => (item.asOf >= data.asOf ? [[key, item.row] as const] : [])))
  const rows = data.items.map((row) => {
    const key = rowKey(row)
    const fresh = newer.get(key)
    newer.delete(key)
    return fresh ?? row
  })
  return [...rows, ...newer.values()]
}

/** Đặt các lượt bấm chưa gửi xong lên trên, để chạm là thấy ngay. */
export const withQueue = (rows: AttendanceRow[], queue: Queue): AttendanceRow[] =>
  rows.map((row) => {
    const mark = queue[rowKey(row)]
    if (!mark) return row
    const attendanceStatus = mark.to ?? row.attendanceStatus
    return { ...row, attendanceStatus, noPhoto: mark.noPhoto ?? row.noPhoto, checkedInAt: attendanceStatus === 'PRESENT' ? (row.checkedInAt ?? mark.at) : null }
  })

/** Xếp theo tên gọi như danh sách lớp, để chạm xong dòng không nhảy chỗ. */
export const byGivenName = (a: AttendanceRow, b: AttendanceRow) => {
  const given = (row: AttendanceRow) => row.fullName.trim().split(/\s+/).at(-1) ?? ''
  return given(a).localeCompare(given(b), 'vi') || a.fullName.localeCompare(b.fullName, 'vi') || rowKey(a).localeCompare(rowKey(b))
}

export type View = 'waiting' | 'present' | 'excused' | 'absent' | 'all'

/** Trước khi chốt, người bị ghi vắng vẫn nằm trong Chưa tới: tới trễ thì còn ghi lại được. */
export const inView = (view: View, status: AttendanceStatus) =>
  view === 'all' ||
  (view === 'waiting' && (status === 'NOT_MARKED' || status === 'ABSENT')) ||
  (view === 'present' && status === 'PRESENT') ||
  (view === 'excused' && status === 'EXCUSED') ||
  (view === 'absent' && status === 'ABSENT')

export const countView = (view: View, rows: AttendanceRow[]) => rows.filter((row) => inView(view, row.attendanceStatus)).length

type Place = { kind: AttendeeKind; department: string | null; school: string | null }

/** "Ban Chuyên môn", "Khách, UMT", "Khách, Đại học Sài Gòn" */
export function placeOf({ kind, department, school }: Place) {
  if (kind === 'MEMBER') return department ? departmentText(department) : 'Thành viên'
  return ['Khách', kind === 'UMT' ? 'UMT' : school].filter(Boolean).join(', ')
}

/** "Gia Long, Hữu Phước" */
export const noPhotoNames = (rows: AttendanceRow[]) =>
  rows
    .filter((row) => row.noPhoto)
    .map((row) => shortName(row.fullName))
    .join(', ')

/** Sau khi chốt: vắng lên trước vì là chỗ hay cần sửa, rồi có phép, rồi có mặt theo giờ vào. */
export function byResult(a: AttendanceRow, b: AttendanceRow) {
  const order: AttendanceStatus[] = ['ABSENT', 'NOT_MARKED', 'EXCUSED', 'PRESENT']
  return order.indexOf(a.attendanceStatus) - order.indexOf(b.attendanceStatus) || (a.checkedInAt ?? '9').localeCompare(b.checkedInAt ?? '9') || byGivenName(a, b)
}

/** Vì sao buổi này không điểm danh được; null là được. */
export function closedReason({ status, postponedAt }: Pick<AttendanceData['event'], 'status' | 'postponedAt'>) {
  if (status === 'DRAFT') return 'Buổi này còn là bản nháp. Bạn công bố trước rồi điểm danh nhé.'
  if (status === 'CANCELLED') return 'Buổi này đã hủy nên không điểm danh được.'
  if (status === 'ARCHIVED') return 'Buổi này đã lưu trữ nên không điểm danh được nữa.'
  return postponedAt ? 'Buổi này đang hoãn. Khi có ngày mới, bạn quay lại điểm danh nhé.' : null
}
