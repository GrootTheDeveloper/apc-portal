import { describe, expect, it } from 'vitest'

import { parseSchoolYear, schoolYearOf, schoolYearOptions, schoolYearRange, termYearOf, termYearRange, yearLabel } from './clubYear'

describe('năm học và nhiệm kỳ', () => {
  it('đổi năm đúng 0 giờ Việt Nam', () => {
    expect(schoolYearOf('2026-08-31T16:59:59.999Z')).toBe(2025)
    expect(schoolYearOf('2026-08-31T17:00:00Z')).toBe(2026)
    expect(termYearOf('2026-10-31T16:59:59.999Z')).toBe(2025)
    expect(termYearOf('2026-10-31T17:00:00Z')).toBe(2026)
  })

  it('đêm giao thừa và tháng 10: cùng năm học, khác nhiệm kỳ', () => {
    expect(schoolYearOf('2026-12-31T17:30:00Z')).toBe(2026)
    expect(schoolYearOf('2026-10-15T05:00:00Z')).toBe(2026)
    expect(termYearOf('2026-10-15T05:00:00Z')).toBe(2025)
  })

  it('khoảng năm nối liền nhau và khớp với hàm tính năm', () => {
    expect(schoolYearRange(2026)).toEqual({ from: new Date('2026-08-31T17:00:00Z'), to: new Date('2027-08-31T17:00:00Z') })
    expect(termYearRange(2026)).toEqual({ from: new Date('2026-10-31T17:00:00Z'), to: new Date('2027-10-31T17:00:00Z') })
    expect(schoolYearRange(2026).to).toEqual(schoolYearRange(2027).from)
    expect(termYearOf(termYearRange(2026).from)).toBe(2026)
  })
})

describe('ô chọn năm', () => {
  const now = new Date('2026-12-22T03:00:00Z')

  it('đọc ?year=, sai dạng thì về năm hiện tại', () => {
    expect(parseSchoolYear('2024', now)).toBe(2024)
    for (const bad of [null, '', '24', 'abc', '2024-2025']) expect(parseSchoolYear(bad, now)).toBe(2026)
  })

  it('liệt kê từ năm kế tiếp lùi về năm đầu, giữ cả năm đang xem', () => {
    expect(schoolYearOptions(2026, now)).toEqual([2027, 2026, 2025, 2024, 2023])
    expect(schoolYearOptions(2030, now)).toEqual([2030, 2027, 2026, 2025, 2024, 2023])
    // Tháng 8 chọn được năm học bắt đầu tháng 9.
    expect(schoolYearOptions(2026, new Date('2027-08-10T03:00:00Z'))).toContain(schoolYearOf('2027-09-05T01:00:00Z'))
    expect(yearLabel(2026)).toBe('2026-2027')
  })
})
