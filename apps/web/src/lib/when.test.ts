import { describe, expect, it } from 'vitest'

import { dayLabel, eventLine, formatDay, timeAndDay, weekdayDate } from './when'

// 22/12/2026 là thứ Ba; mọi giờ dưới đây ghi theo UTC.
const NOW = new Date('2026-12-22T03:00:00Z') // 10:00 giờ Việt Nam

describe('ngày giờ như lời nói', () => {
  it('hôm nay, ngày mai theo buổi; xa hơn thì thứ và ngày', () => {
    expect(timeAndDay('2026-12-22T11:30:00Z', NOW)).toBe('18:30 tối nay')
    expect(dayLabel('2026-12-23T02:00:00Z', NOW)).toBe('sáng mai')
    expect(dayLabel('2026-12-28T02:00:00Z', NOW)).toBe('thứ Hai 28/12')
    expect(dayLabel('2026-12-21T12:00:00Z', NOW)).toBe('thứ Hai 21/12')
  })

  it('đổi ngày theo giờ Việt Nam, không theo UTC', () => {
    // 17:30Z là 00:30 hôm sau ở Việt Nam.
    expect(dayLabel('2026-12-22T17:30:00Z', NOW)).toBe('sáng mai')
    expect(weekdayDate('2026-12-26T17:30:00Z')).toBe('chủ nhật 27/12')
    expect(formatDay('2027-01-07T17:30:00Z')).toBe('thứ Sáu 08/01')
  })

  it('dòng ngày giờ và nơi của sự kiện', () => {
    expect(eventLine({ startAt: '2026-12-29T01:00:00Z', location: 'Phòng 402' })).toBe('Thứ Ba 29/12, 08:00, Phòng 402')
    expect(eventLine({ startAt: '2026-12-29T01:00:00Z', location: null })).toBe('Thứ Ba 29/12, 08:00, Trực tuyến')
  })
})
