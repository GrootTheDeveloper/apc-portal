import { expect, it } from 'vitest'

import { weeklyStreak } from './streak'

const at = (day: string, present: boolean) => ({ endAt: `${day}T10:00:00Z`, present })

it('tính chuỗi tuần: bỏ qua tuần trống, đứt khi vắng cả tuần', () => {
  expect(weeklyStreak([])).toEqual({ current: 0, longest: 0 })
  // 7/12 (T2) và 9/12 cùng tuần; 14/12 tuần sau; bỏ trống tuần 21/12; 28/12 có mặt
  expect(weeklyStreak([at('2026-12-07', true), at('2026-12-09', false), at('2026-12-14', true), at('2026-12-28', true)])).toEqual({ current: 3, longest: 3 })
  // tuần giữa có đăng ký nhưng không có mặt: đứt
  expect(weeklyStreak([at('2026-12-07', true), at('2026-12-14', false), at('2026-12-21', true), at('2026-12-28', true)])).toEqual({ current: 2, longest: 2 })
  expect(weeklyStreak([at('2026-12-07', true), at('2026-12-14', true), at('2026-12-21', true), at('2026-12-28', false)])).toEqual({ current: 0, longest: 3 })
})

it('Chủ nhật tối (giờ Việt Nam) vẫn thuộc tuần cũ', () => {
  // 2026-12-13 17:30Z = 00:30 thứ Hai 14/12 giờ VN -> cùng tuần với 14/12
  expect(weeklyStreak([{ endAt: '2026-12-13T17:30:00Z', present: true }, at('2026-12-14', true)])).toEqual({ current: 1, longest: 1 })
})
