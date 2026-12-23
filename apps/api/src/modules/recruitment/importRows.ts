import { createHash } from 'node:crypto'

import { schoolYearOf } from '../../lib/clubYear.js'
import { foldVi } from '../../lib/ids.js'
import type { Question } from '../../lib/questions.js'
import type { ImportColumn, ImportField } from './validation.js'

// Đọc hiểu các ô trong tệp tải từ Microsoft Forms: đoán cột, ngày nộp, khóa, lời đồng ý. Không đụng tới database.

const lower = (text: string) => text.normalize('NFC').trim().toLowerCase()
const words = (text: string) => lower(text).split(/[^\p{L}\d]+/u)

/** Cột do biểu mẫu tự thêm, không phải câu trả lời. */
const AUTO_COLUMN = /^(id|email|name|tên|language|ngôn ngữ)$|start time|last modified|thời gian (bắt đầu|sửa đổi)/

/** Dấu hiệu nhận ra từng ô; `last`: biểu mẫu hay có sẵn một cột trùng tên ở đầu, cột người soạn hỏi thì đứng sau. */
const SIGNS: { field: ImportField; test: (header: string) => boolean; last?: boolean }[] = [
  { field: 'consent', test: (header) => /đồng ý|consent/.test(header) },
  { field: 'submittedAt', test: (header) => /completion time|timestamp|dấu thời gian|thời gian (hoàn thành|nộp)|(ngày|giờ) nộp/.test(header) },
  { field: 'applicantEmail', test: (header) => /e-?mail/.test(header), last: true },
  { field: 'studentId', test: (header) => /mssv|mã( số)? sinh viên|student id/.test(header) },
  { field: 'phoneNumber', test: (header) => /zalo|sđt|điện thoại|phone/.test(header) },
  { field: 'cohort', test: (header) => /khóa|khoá|năm (mấy|thứ)|cohort/.test(header) },
  { field: 'major', test: (header) => /ngành|major/.test(header) },
  { field: 'applicantName', test: (header) => /họ( và)? tên|full name|^(tên|name)$|^tên (của )?bạn/.test(header), last: true },
  { field: 'department', test: (header) => words(header).includes('ban') },
]

/** Đoán mỗi cột ứng với ô nào; cột không nhận ra thành câu hỏi thêm, cột trống hoặc do biểu mẫu tự thêm thì bỏ. */
export function guessColumns(headers: readonly string[], rows: readonly string[][]): ImportColumn[] {
  const guessed: (ImportColumn | undefined)[] = headers.map(() => undefined)
  for (const { field, test, last } of SIGNS) {
    const found = headers.flatMap((header, index) => (guessed[index] === undefined && (field === 'consent' || header.length <= 80) && test(lower(header)) ? [index] : []))
    const index = last ? found.at(-1) : found[0]
    if (index !== undefined) guessed[index] = field
  }
  return headers.map((header, index) => guessed[index] ?? (AUTO_COLUMN.test(lower(header)) || rows.every((row) => !row[index]?.trim()) ? 'skip' : 'extra'))
}

export type DateOrder = 'DMY' | 'MDY'
const DATE = /^(\d{1,4})[/.-](\d{1,2})[/.-](\d{1,4})(?:[,T\s]+(\d{1,2}):(\d{2})(?::(\d{2})(?:\.\d+)?)?\s*(AM|PM|SA|CH)?)?$/i

/** "19/12/2026 14:05", "12/19/26 2:05:00 PM", "2026-12-19 14:05" theo giờ Việt Nam; không đọc được thì null. */
export function readDate(value: string, order: DateOrder): Date | null {
  const [, a, b, c, hour = '0', minute = '0', second = '0', half] = DATE.exec(value.trim()) ?? []
  if (!a || !b || !c) return null
  const [year, month, day] = a.length === 4 ? [a, b, c].map(Number) : [Number(c) + (c.length === 2 ? 2000 : 0), ...(order === 'DMY' ? [b, a] : [a, b]).map(Number)]
  const hours = half ? (Number(hour) % 12) + (/^(PM|CH)$/i.test(half) ? 12 : 0) : Number(hour)
  const date = new Date(Date.UTC(year!, month! - 1, day!, hours, Number(minute), Number(second)))
  // Date.UTC tự tràn sang tháng sau với ngày 31/02, nên so lại.
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month! - 1 || date.getUTCDate() !== day || date.getUTCHours() !== hours) return null
  return new Date(date.getTime() - 7 * 3_600_000)
}

/** Tệp ghi ngày trước hay tháng trước. `sure` là false khi cả hai cách đều đọc được, người nhập cần soát. */
export function guessDateOrder(values: readonly string[], now: Date): { order: DateOrder; sure: boolean } {
  const reads = (order: DateOrder) => values.every((value) => !DATE.test(value.trim()) || readDate(value, order) !== null)
  const past = (order: DateOrder) => values.every((value) => (readDate(value, order) ?? now) <= now)
  const [dmy, mdy] = [reads('DMY'), reads('MDY')]
  if (dmy !== mdy) return { order: dmy ? 'DMY' : 'MDY', sure: true }
  const same = values.every((value) => readDate(value, 'DMY')?.getTime() === readDate(value, 'MDY')?.getTime())
  return { order: !past('DMY') && past('MDY') ? 'MDY' : 'DMY', sure: same }
}

/** Trường tuyển Khóa 1 năm 2022. */
const YEAR_BEFORE_FIRST_COHORT = 2021
const YEAR_WORDS = ['nhất', 'hai', 'ba', 'tư', 'năm']

/** "K5", "Khóa 5" thành "Khóa 5"; "Năm 2" tính ra khóa theo năm học lúc nộp. Chữ khác thì giữ nguyên. */
export function readCohort(value: string, header: string, submittedAt: Date): string | null {
  const text = lower(value)
  if (!text) return null
  const byYear = /năm/.test(text) || /năm/.test(lower(header))
  const inYear = Number(/^(?:sinh viên )?(?:năm )?(?:thứ )?(\d)$/.exec(text)?.[1]) || YEAR_WORDS.indexOf(/năm (?:thứ )?(\p{L}+)$/u.exec(text)?.[1] ?? '') + 1
  if (byYear && inYear) {
    const cohort = schoolYearOf(submittedAt) - YEAR_BEFORE_FIRST_COHORT - inYear + 1
    return cohort >= 1 ? `Khóa ${cohort}` : value.trim().slice(0, 50)
  }
  const cohort = /^(?:khóa|khoá|k)?\s*(\d{1,2})$/.exec(text)?.[1]
  return cohort ? `Khóa ${Number(cohort)}` : value.trim().slice(0, 50)
}

/** Chỉ nhận khi ô ghi rõ là đồng ý; ô trống hay ghi khác thì coi như chưa. */
export function isConsent(value: string): boolean {
  const text = lower(value)
  if (/^(không|chưa|no\b|false|0)|(không|chưa) đồng ý/.test(text)) return false
  return /đồng ý|i agree/.test(text) || /^(có|rồi|yes|true|ok|x|1)$/.test(text)
}

/** Bảng tính hay làm rơi số 0 đứng đầu của số điện thoại. */
export const restoreZero = (value: string) => (/^[1-9]\d{8}$/.test(value.trim()) ? `0${value.trim()}` : value)

const labelKey = (label: string) => foldVi(label).replace(/\s+/g, ' ').trim()

/** Câu hỏi thêm ứng với một cột: câu cùng chữ đang có trong đợt, không có thì là câu ẩn mới, người nộp đơn trên web không thấy. */
export function questionFor(header: string, questions: readonly Question[]): Question {
  const label = header.replace(/\s+/g, ' ').trim().slice(0, 500) || 'Câu hỏi không có tên'
  const known = questions.find((question) => labelKey(question.label) === labelKey(label) && question.type !== 'scale' && question.type !== 'link')
  return known ?? { id: `nhap-${createHash('sha256').update(labelKey(label)).digest('hex').slice(0, 12)}`, type: 'long_text', label, required: false, options: [], hidden: true }
}

/** Câu trả lời trong ô thành dạng đơn đang lưu; câu lựa chọn khớp theo chữ, không khớp thì giữ như ý tự gõ. */
export function answerFor(question: Question, cell: string): string | string[] | undefined {
  const text = cell.trim()
  if (!text) return undefined
  if (question.type !== 'single_choice' && question.type !== 'multiple_choice') return text.slice(0, 5000)
  const choice = (part: string) => question.options.find(({ label }) => labelKey(label) === labelKey(part))?.id ?? `other:${part.slice(0, 200)}`
  if (question.type === 'single_choice') return choice(text)
  // Microsoft Forms nối các lựa chọn bằng dấu chấm phẩy.
  return [...new Set(text.split(';').map((part) => part.trim()).filter(Boolean).map(choice))]
}
