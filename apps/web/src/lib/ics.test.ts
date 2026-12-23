import { expect, it } from 'vitest'

import { fromVnDatetimeInput } from './format'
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

it('buổi 19:00 ngày 25/12 ở Việt Nam ghi đúng 12:00 UTC; tải lại sau khi đổi giờ thì số bản lớn hơn', () => {
  const event = { id: 'a', title: 'Workshop Git', startAt: fromVnDatetimeInput('2026-12-25T19:00'), endAt: fromVnDatetimeInput('2026-12-25T21:00'), location: null, url: 'https://apc.test/portal/events/a' }
  const lines = (now: string) => icsText([event], new Date(now)).split('\r\n')
  const first = lines('2026-12-22T00:00:00Z')
  expect(first).toEqual(expect.arrayContaining(['DTSTART:20261225T120000Z', 'DTEND:20261225T140000Z', 'URL:https://apc.test/portal/events/a']))
  const sequence = (all: string[]) => Number(all.find((line) => line.startsWith('SEQUENCE:'))!.slice(9))
  expect(sequence(lines('2026-12-23T00:00:00Z'))).toBeGreaterThan(sequence(first))
})
