// Ghép cột trong tệp với ô của đơn. Tên các ô khớp với API.

export const IMPORT_FIELDS = {
  applicantName: 'Họ và tên',
  applicantEmail: 'Email sinh viên UMT',
  studentId: 'MSSV',
  major: 'Ngành',
  cohort: 'Khóa',
  phoneNumber: 'Số Zalo',
  department: 'Ban muốn vào',
  submittedAt: 'Ngày nộp',
  consent: 'Lời đồng ý',
} as const
type ImportField = keyof typeof IMPORT_FIELDS
/** `extra`: thành câu hỏi thêm của đơn; `skip`: không nhập cột này */
export type ImportColumn = ImportField | 'extra' | 'skip'

export const COLUMN_LABELS: Record<ImportColumn, string> = { ...IMPORT_FIELDS, extra: 'Câu hỏi thêm', skip: 'Không nhập cột này' }

const REQUIRED: readonly ImportField[] = ['applicantName', 'applicantEmail', 'studentId', 'submittedAt', 'consent']

/** Ghép lại một cột. Ô đó đang thuộc cột khác thì hai cột đổi chỗ cho nhau, nên không bao giờ có hai cột vào cùng một ô. */
export function pickColumn(columns: readonly ImportColumn[], index: number, next: ImportColumn): ImportColumn[] {
  const taken = next === 'extra' || next === 'skip' ? -1 : columns.indexOf(next)
  return columns.map((column, at) => (at === index ? next : at === taken ? columns[index]! : column))
}

/** Các ô bắt buộc mà chưa cột nào ghép vào. */
export const missingFields = (columns: readonly ImportColumn[]) => REQUIRED.filter((field) => !columns.includes(field)).map((field) => IMPORT_FIELDS[field])
