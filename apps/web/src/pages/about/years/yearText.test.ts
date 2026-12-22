import { describe, expect, it } from 'vitest'

import { highlightType, type PublicYear, splitFact, splitHeadline, yearFacts } from './yearText'

describe('chữ ở trang Các năm', () => {
  it('tách số khỏi chữ', () => {
    expect(splitFact('31 bạn')).toEqual(['31', 'bạn'])
    expect(splitFact('Hơn 1.200 lượt tới')).toEqual(['Hơn 1.200', 'lượt tới'])
    expect(splitFact('Đổi tên CLB')).toEqual(['', 'Đổi tên CLB'])
  })

  it('tách câu đầu của tiêu đề, không cắt ở dấu chấm trong số', () => {
    expect(splitHeadline('Portal mở cửa tháng 1/2027. Do chín bạn làm.')).toEqual(['Portal mở cửa tháng 1/2027.', 'Do chín bạn làm.'])
    expect(splitHeadline('Hơn 1.200 bạn tới dự.')).toEqual(['Hơn 1.200 bạn tới dự.', ''])
  })

  it('điểm nhấn không có câu kể thì thay cho số đếm', () => {
    const year: PublicYear = { year: 2023, running: false, tag: null, headline: null, highlights: [{ title: '17 bạn đầu tiên', text: null }, { title: 'Hội xuân', text: 'Vui' }], facts: ['17 bạn'], board: [] }
    expect(yearFacts(year)).toEqual(['17 bạn đầu tiên'])
    expect(yearFacts({ ...year, highlights: [] })).toEqual(['17 bạn'])
  })

  it('chọn hình theo tên', () => {
    expect(highlightType('Ôn Olympic Tin')).toBe('Training')
    expect(highlightType('APC Contest 1')).toBe('Cuộc thi')
    expect(highlightType('Seminar Beyond Code')).toBe('Tech Talk')
    expect(highlightType('Hội xuân, tháng 1')).toBe('Giao lưu')
  })
})
