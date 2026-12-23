import { expect, it } from 'vitest'

import { resultOf } from './showResult'

it('đơn, vé trong lịch sử của tab chỉ mở lại được trong 30 phút', () => {
  const at = 1_000
  expect(resultOf({ seat: 1, at }, at + 29 * 60_000)).toEqual({ seat: 1, at })
  expect(resultOf({ seat: 1, at }, at + 31 * 60_000)).toBeUndefined()
  expect(resultOf(null)).toBeUndefined()
  expect(resultOf({ from: '/events' })).toBeUndefined()
})
