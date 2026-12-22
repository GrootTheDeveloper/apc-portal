import { parse } from 'csv-parse/sync'

/**
 * Đọc nội dung tệp CSV hoặc bảng dán từ Excel thành các dòng ô, dòng đầu là tên cột. Dấu ngăn cột (tab, chấm phẩy, phẩy)
 * đoán theo dòng đầu. Không đọc được thì trả null.
 */
export function readCsv(text: string): string[][] | null {
  const firstLine = text.trimStart().split(/\r?\n/, 1)[0] ?? ''
  const delimiter = ['\t', ';', ','].reduce((best, mark) => (firstLine.split(mark).length > firstLine.split(best).length ? mark : best))
  try {
    return parse(text, { bom: true, delimiter, skip_empty_lines: true, skip_records_with_empty_values: true, relax_column_count: true, relax_quotes: true, trim: delimiter !== '\t' })
  } catch {
    return null
  }
}
