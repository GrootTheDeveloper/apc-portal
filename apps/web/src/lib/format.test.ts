import { expect, it } from 'vitest'

import { formatCode, formatDate, formatDateTime, formatDayMonth, formatTime, formatWeekday, vnParts, waitText } from './format'

it('shows Vietnam time for UTC timestamps', () => {
  expect(formatDate('2026-09-27T17:30:00Z')).toBe('28/09/2026')
  expect(formatDateTime('2026-09-27T17:30:00Z')).toBe('00:30 28/09/2026')
  expect(formatTime('2026-09-27T17:30:00Z')).toBe('00:30')
  expect(formatDayMonth('2026-09-27T17:30:00Z')).toBe('28/09')
  expect(formatWeekday('2026-09-27T17:30:00Z')).toBe('Thứ Hai 28/09')
  expect(formatWeekday('2026-09-27T16:59:00Z')).toBe('Chủ Nhật 27/09')
  expect(vnParts('2026-09-27T17:30:00Z')).toEqual({ year: 2026, month: 9, day: 28, hour: 0, minute: 30 })
})

it('splits codes into groups of four', () => {
  expect(formatCode('7K2F9MXD3HQ8')).toBe('7K2F 9MXD 3HQ8')
  expect(formatCode(' 7k2f-9 ')).toBe('7K2F 9')
})

it('nói còn phải chờ bao lâu, làm tròn lên', () => {
  expect(waitText(900)).toBe('Bạn thử lại sau 15 phút nhé')
  expect(waitText(841)).toBe('Bạn thử lại sau 15 phút nhé')
  expect(waitText(5)).toBe('Bạn thử lại sau 1 phút nhé')
  expect(waitText(5400)).toBe('Bạn thử lại sau 2 giờ nhé')
  expect(waitText(undefined)).toBe('Bạn chờ một lát rồi thử lại nhé')
})
