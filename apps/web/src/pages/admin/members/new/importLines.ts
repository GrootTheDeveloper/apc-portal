// Các dòng của bảng xem trước khi nhập nhiều bạn.

export const LABELS = { fullName: 'Họ và tên', studentId: 'MSSV', className: 'Lớp', cohort: 'Khóa', faculty: 'Khoa', major: 'Ngành', phoneNumber: 'Số Zalo', email: 'Email', department: 'Ban' }
export type Column = keyof typeof LABELS
/** Các ô chỉ hiện ra ở dòng dưới để sửa khi bị sai, vì bảng không có cột riêng hoặc cột quá hẹp. */
export const EXTRA = ['department', 'email', 'phoneNumber', 'cohort', 'faculty', 'major'] as const

export type Row = Record<Column, string>
/** `row` đếm từ 0 */
export type RowError = { row: number; column: Column; message: string }
/** `fix`: các ô từng báo sai, vẫn là ô nhập sau khi đã sửa đúng để con trỏ không bị mất chỗ. */
export type Line = { key: number; values: Row; fix: readonly Column[] }

/** Dòng sai thì mở luôn ô MSSV và Lớp; ô khác chỉ mở khi chính nó sai. */
export const withFixes = (lines: Line[], errors: RowError[]): Line[] =>
  lines.map((line, index) => {
    const wrong = errors.filter(({ row }) => row === index).map(({ column }) => column)
    return wrong.length === 0 ? line : { ...line, fix: [...new Set<Column>([...line.fix, 'studentId', 'className', ...wrong])] }
  })
