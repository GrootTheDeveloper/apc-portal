import { expect, it } from 'vitest'

import { nextSeat, peopleCount } from './types'

it('đếm người bằng chữ tới mười, sau đó dùng số', () => {
  expect([1, 9, 10, 12].map(peopleCount)).toEqual(['Một bạn', 'Chín bạn', 'Mười bạn', '12 bạn'])
})

it('chỗ kế tiếp trong nhóm', () => {
  expect([1, 3, 9, 10].map(nextSeat)).toEqual(['Chỗ thứ hai', 'Chỗ thứ tư', 'Chỗ thứ mười', 'Chỗ thứ 11'])
})
