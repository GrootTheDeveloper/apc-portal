import { expect, it } from 'vitest'

import { everyWeeks, MAX_REPEAT, toggleDay } from './repeatDates'

it('lặp mỗi tuần, mỗi hai tuần, cùng thứ với buổi gốc', () => {
  expect(everyWeeks('2026-12-25', '2026-12-22', 1, 3)).toEqual(['2027-01-01', '2027-01-08', '2027-01-15'])
  expect(everyWeeks('2026-12-25', '2026-12-22', 2, 2)).toEqual(['2027-01-08', '2027-01-22'])
})

it('buổi gốc đã qua thì bắt đầu sau hôm nay', () => {
  expect(everyWeeks('2026-11-06', '2026-12-22', 1, 2)).toEqual(['2026-12-25', '2027-01-01'])
  expect(everyWeeks('2026-12-15', '2026-12-22', 1, 1)).toEqual(['2026-12-29'])
  // Buổi gốc ba tuần trước: nhịp hai tuần rơi vào tuần sau.
  expect(everyWeeks('2026-12-01', '2026-12-22', 2, 2)).toEqual(['2026-12-29', '2027-01-12'])
})

it('bấm để thêm, bỏ; đủ giới hạn thì thôi', () => {
  expect(toggleDay(['2027-01-08'], '2027-01-01')).toEqual(['2027-01-01', '2027-01-08'])
  expect(toggleDay(['2027-01-01', '2027-01-08'], '2027-01-01')).toEqual(['2027-01-08'])
  const full = everyWeeks('2026-12-25', '2026-12-22', 1, MAX_REPEAT)
  expect(toggleDay(full, '2026-12-30')).toEqual(full)
})
