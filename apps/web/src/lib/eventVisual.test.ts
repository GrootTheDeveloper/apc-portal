import { describe, expect, it } from 'vitest'

import { eventIcon, eventWhen, seatsLabel } from './eventVisual'

const HOUR = 3_600_000
const now = new Date('2026-03-10T05:00:00Z') // 12:00 trưa ở Việt Nam
const later = (hours: number) => new Date(now.getTime() + hours * HOUR).toISOString()

describe('seatsLabel', () => {
  const base = { capacity: 10, registeredCount: 6, status: 'PUBLISHED' as const, endAt: later(3) }

  it('ghi số chỗ còn, không bao giờ âm, không giới hạn thì không có nhãn', () => {
    expect(seatsLabel(base, now)?.label).toBe('Còn 4 chỗ')
    expect(seatsLabel({ ...base, registeredCount: 12 }, now)?.label).toBe('Hết chỗ')
    expect(seatsLabel({ ...base, capacity: null }, now)).toBeNull()
  })

  it('sự kiện đã xong hoặc đã hủy thì không mời giữ chỗ', () => {
    expect(seatsLabel({ ...base, endAt: later(-1) }, now)?.label).toBe('Đã kết thúc')
    expect(seatsLabel({ ...base, status: 'ENDED' }, now)?.label).toBe('Đã kết thúc')
    expect(seatsLabel({ ...base, status: 'CANCELLED' }, now)?.label).toBe('Đã hủy')
  })
})

describe('eventWhen', () => {
  it('hôm nay thì nói tối nay, chiều nay', () => {
    expect(eventWhen({ startAt: later(7), endAt: later(9) }, now)).toBe('19:00 tối nay')
    expect(eventWhen({ startAt: later(2), endAt: later(4) }, now)).toBe('14:00 chiều nay')
  })

  it('đang diễn ra, ngày khác, và kéo qua ngày sau', () => {
    expect(eventWhen({ startAt: later(-1), endAt: later(1) }, now)).toBe('Đang diễn ra')
    expect(eventWhen({ startAt: later(24), endAt: later(26) }, now)).toBe('12:00 – 14:00')
    expect(eventWhen({ startAt: later(24), endAt: later(48) }, now)).toMatch(/11\/03\/2026 – .*12\/03\/2026/)
  })

  it('buổi không nhớ giờ thì chỉ hiện ngày', () => {
    const past = { startAt: '2025-11-14T17:00:00Z', endAt: '2025-11-15T16:59:00Z' }
    expect(eventWhen(past, now)).toBe('15/11/2025')
    expect(eventWhen({ ...past, endAt: '2025-11-16T16:59:00Z' }, now)).toBe('15/11/2025 – 16/11/2025')
  })
})

it('loại sự kiện lạ vẫn có hình', () => {
  expect(eventIcon('Khác').src).toBe(eventIcon('Giao lưu').src)
})
