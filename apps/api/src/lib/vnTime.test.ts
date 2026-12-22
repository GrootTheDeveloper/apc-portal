import { expect, it } from 'vitest'

import { endOfVnDay } from './vnTime.js'

it('hết ngày theo giờ Việt Nam, không phải theo UTC', () => {
  expect(endOfVnDay('2027-06-01').toISOString()).toBe('2027-06-01T16:59:59.000Z')
  expect(endOfVnDay(new Date('2027-06-01T16:59:59Z')).toISOString()).toBe('2027-06-01T16:59:59.000Z')
  // 18:00 UTC đã là 01:00 hôm sau ở Việt Nam.
  expect(endOfVnDay('2027-06-01T18:00:00Z').toISOString()).toBe('2027-06-02T16:59:59.000Z')
})
