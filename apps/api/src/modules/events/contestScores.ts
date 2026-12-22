import { csvError, readCsv } from '../../lib/csv.js'
import { foldVi } from '../../lib/ids.js'

// Đọc tệp điểm của máy chấm: tệp CSV hoặc bảng dán từ Excel, cột xếp thứ tự nào cũng được.

const MAX_LINES = 1000

const COLUMNS = {
  account: ['tai khoan', 'ten tai khoan', 'tai khoan umtoj', 'ten dang nhap', 'account', 'user', 'username', 'user name', 'handle', 'thi sinh'],
  points: ['diem', 'tong diem', 'tong', 'score', 'points', 'total', 'total score', 'point'],
  time: ['thoi gian', 'tong thoi gian', 'time', 'penalty', 'cumtime', 'total time'],
} as const
type Column = keyof typeof COLUMNS

export type ScoreLine = { line: number; account: string; points: number | null; seconds: number; problem: string | null }

/** "2:41:07" là giờ, phút, giây; "2:41" là giờ, phút như bảng kết quả; số trơn là giây. Trống là 0. */
export function parseSeconds(value: string): number | null {
  const text = value.trim()
  if (!text) return 0
  if (/^\d+([.,]\d+)?$/.test(text)) return Math.round(Number(text.replace(',', '.')))
  const [, hours, minutes, seconds = '0'] = /^(\d{1,3}):([0-5]?\d)(?::([0-5]?\d)(?:\.\d+)?)?$/.exec(text) ?? []
  return hours === undefined ? null : Number(hours) * 3600 + Number(minutes) * 60 + Number(seconds)
}

/** Điểm là số nguyên không âm; "324.00" vẫn nhận, điểm lẻ thì không tự làm tròn. */
export function parsePoints(value: string): number | null {
  const [, whole] = /^(\d{1,7})(?:[.,]0+)?$/.exec(value.trim()) ?? []
  return whole === undefined ? null : Number(whole)
}

export function readScores(text: string): ScoreLine[] {
  const [head = [], ...rest] = readCsv(text)
  const names = head.map((name) => foldVi(name).trim())
  const at = (column: Column) => names.findIndex((name) => (COLUMNS[column] as readonly string[]).includes(name))
  const found = { account: at('account'), points: at('points'), time: at('time') }
  if (found.account < 0 || found.points < 0) throw csvError('Tụi mình cần cột Tài khoản và cột Điểm ở dòng đầu của bảng. Bạn thêm tên cột rồi thử lại nhé.')
  if (rest.length === 0) throw csvError('Bảng này chưa có dòng điểm nào.')
  if (rest.length > MAX_LINES) throw csvError(`Mỗi lần nhập tối đa ${MAX_LINES} dòng.`)

  const seen = new Set<string>()
  return rest.map((cells, index) => {
    const cell = (column: Column) => (found[column] < 0 ? '' : (cells[found[column]] ?? '').trim())
    const account = cell('account').slice(0, 100)
    const points = parsePoints(cell('points'))
    const seconds = parseSeconds(cell('time'))
    const key = account.toLowerCase()
    const problem =
      !account ? 'Dòng này thiếu tài khoản.'
      : seen.has(key) ? 'Tài khoản này đã có ở dòng trên.'
      : points === null ? 'Điểm cần là số nguyên.'
      : seconds === null ? 'Tụi mình chưa đọc được thời gian.'
      : null
    seen.add(key)
    return { line: index + 2, account, points, seconds: seconds ?? 0, problem }
  })
}
