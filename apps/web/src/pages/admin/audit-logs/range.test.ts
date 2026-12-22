import { describe, expect, it } from 'vitest'

import { byDay, rangeKey, validDay, vnDay, vnDayRange } from './types'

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

describe('nhóm theo ngày của nhật ký', () => {
  const now = new Date('2026-12-22T03:00:00.000Z')

  it('đặt tên hôm nay, hôm qua, ngày cũ theo giờ Việt Nam và gom dòng cùng ngày', () => {
    const items = ['2026-12-22T02:00:00.000Z', '2026-12-21T17:30:00.000Z', '2026-12-21T02:00:00.000Z', '2026-12-20T02:00:00.000Z'].map((createdAt) => ({ createdAt }))
    expect(byDay(items, now).map((day) => [day.heading, day.items.length])).toEqual([
      ['Hôm nay, thứ Ba 22/12', 2],
      ['Hôm qua, 21/12', 1],
      ['Chủ nhật, 20/12', 1],
    ])
  })

  it('nhận ra khoảng chọn sẵn, còn lại là tự chọn', () => {
    expect(rangeKey('2026-12-22', '2026-12-22', now)).toBe('today')
    expect(rangeKey('2026-12-16', '2026-12-22', now)).toBe('7')
    expect(rangeKey('2026-12-10', '2026-12-22', now)).toBe('custom')
  })
})
