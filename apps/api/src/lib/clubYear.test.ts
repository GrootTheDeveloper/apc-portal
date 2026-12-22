import { describe, expect, it } from 'vitest'

import { schoolYearOf, schoolYearRange, termYearOf, termYearRange } from './clubYear.js'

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
