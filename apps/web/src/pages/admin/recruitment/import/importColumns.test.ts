import { describe, expect, it } from 'vitest'

import { type ImportColumn, missingFields, pickColumn } from './importColumns'

const columns: ImportColumn[] = ['skip', 'applicantName', 'applicantEmail', 'extra']

describe('ghép cột', () => {
  it('chọn ô đang thuộc cột khác thì hai cột đổi chỗ', () => {
    expect(pickColumn(columns, 2, 'applicantName')).toEqual(['skip', 'applicantEmail', 'applicantName', 'extra'])
    expect(pickColumn(columns, 3, 'major')).toEqual(['skip', 'applicantName', 'applicantEmail', 'major'])
  })
  it('nhiều cột cùng là câu hỏi thêm hoặc không nhập', () => {
    expect(pickColumn(columns, 2, 'extra')).toEqual(['skip', 'applicantName', 'extra', 'extra'])
    expect(pickColumn(columns, 1, 'skip')).toEqual(['skip', 'skip', 'applicantEmail', 'extra'])
  })
  it('kể đúng ô bắt buộc còn thiếu', () => {
    expect(missingFields(columns)).toEqual(['MSSV', 'Ngày nộp', 'Lời đồng ý'])
    expect(missingFields([...columns, 'studentId', 'submittedAt', 'consent'])).toEqual([])
  })
})
