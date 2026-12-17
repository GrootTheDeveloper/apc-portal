import { describe, expect, it } from 'vitest'

import { validDay, vnDay, vnDayRange } from './types'

describe('khoảng ngày của trang nhật ký (giờ Việt Nam)', () => {
  it('ngày chọn trên giao diện đổi đúng sang khoảng UTC, gồm trọn ngày cuối', () => {
    expect(vnDayRange('2026-11-01', '2026-11-01')).toEqual({ from: '2026-10-31T17:00:00.000Z', to: '2026-11-01T17:00:00.000Z' })
  })

  it('mặc định tính theo ngày Việt Nam, không theo ngày UTC', () => {
    expect(vnDay(0, new Date('2026-10-31T17:30:00.000Z'))).toBe('2026-11-01')
    expect(vnDay(-6, new Date('2026-10-31T17:30:00.000Z'))).toBe('2026-10-26')
  })

  it('ngày sai dạng hoặc không có thật trên URL bị bỏ qua', () => {
    expect(validDay('2026-11-01')).toBe('2026-11-01')
    for (const value of [null, '', 'abc', '2026-99-99', '01/11/2026']) expect(validDay(value)).toBeNull()
  })
})
