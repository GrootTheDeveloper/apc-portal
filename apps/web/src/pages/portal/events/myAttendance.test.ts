import { expect, it } from 'vitest'

import { BUSY_REASONS, busyPhrase, sentTime } from './myAttendance'

it('không hỏi chuyện sức khỏe', () => {
  expect(BUSY_REASONS.map(({ label }) => label)).toEqual(['Bận thi', 'Bận học', 'Về quê', 'Đi làm', 'Lý do khác'])
  expect(busyPhrase('OTHER')).toBe('bận hôm đó')
})

it('giờ gửi theo lịch Việt Nam', () => {
  expect(sentTime('2026-12-22T17:30:00Z', new Date('2026-12-23T05:00:00Z'))).toBe('Hôm nay 00:30')
  expect(sentTime('2026-12-21T03:12:00Z', new Date('2026-12-23T05:00:00Z'))).toBe('Thứ Hai 21/12 10:12')
})
