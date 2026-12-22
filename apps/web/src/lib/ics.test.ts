import { expect, it } from 'vitest'

import { icsText } from './ics'

it('tệp lịch: giờ UTC, thoát dấu đặc biệt, bỏ nơi khi không có', () => {
  const text = icsText(
    [
      { id: 'a', title: 'Workshop Git, buổi 1; cơ bản', startAt: '2026-12-25T12:00:00.000Z', endAt: '2026-12-25T14:00:00.000Z', location: 'P.502, cơ sở 1' },
      { id: 'b', title: 'Họp\nban', startAt: '2026-12-26T12:00:00.000Z', endAt: '2026-12-26T13:00:00.000Z', location: null },
    ],
    new Date('2026-12-22T00:00:00.000Z'),
  )
  const lines = text.split('\r\n')
  expect(lines).toContain('DTSTART:20261225T120000Z')
  expect(lines).toContain('DTSTAMP:20261222T000000Z')
  expect(lines).toContain('SUMMARY:Workshop Git\\, buổi 1\\; cơ bản')
  expect(lines).toContain('SUMMARY:Họp\\nban')
  expect(lines.filter((line) => line.startsWith('LOCATION:'))).toEqual(['LOCATION:P.502\\, cơ sở 1'])
  expect(lines.filter((line) => line === 'BEGIN:VEVENT')).toHaveLength(2)
})
