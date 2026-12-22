import { parse } from 'csv-parse/sync'
import { z } from 'zod'

/** Lỗi của cả bảng, gắn vào ô `text`. */
export const csvError = (message: string) => new z.ZodError([{ code: 'custom', path: ['text'], message, input: undefined }])

/** Đọc nội dung tệp CSV hoặc bảng dán từ Excel. Dấu ngăn cột (tab, chấm phẩy, phẩy) đoán theo dòng đầu; không đọc được thì ném `csvError`. */
export function readCsv(text: string): string[][] {
  const firstLine = text.trimStart().split(/\r?\n/, 1)[0] ?? ''
  const delimiter = ['\t', ';', ','].reduce((best, mark) => (firstLine.split(mark).length > firstLine.split(best).length ? mark : best))
  try {
    return parse(text, { bom: true, delimiter, skip_empty_lines: true, skip_records_with_empty_values: true, relax_column_count: true, relax_quotes: true, trim: delimiter !== '\t' })
  } catch {
    throw csvError('Tụi mình chưa đọc được bảng này. Bạn thử lưu lại tệp ở dạng CSV UTF-8, hoặc dán thẳng từ Excel nhé.')
  }
}
