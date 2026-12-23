import { describe, expect, it } from 'vitest'

import { type Results, swappedPrizes } from './types'

const prizes = ['Nhất', 'Nhì', 'Ba'].map((name) => ({ id: name, name, quantity: 1 }))
/** Mỗi phần tử là giải của người đứng hạng 1, 2, 3… */
const results = (...given: (string | null)[]) => ({ prizes, standings: given.map((prizeId, index) => ({ id: `${index}`, prizeId, rank: index + 1 })) }) as unknown as Results

describe('swappedPrizes', () => {
  it('giải đúng thứ hạng, chọn chưa đủ hay bỏ trống giữa chừng thì không nhắc', () => {
    for (const given of [['Nhất', 'Nhì', 'Ba'], [null, 'Nhất', null, 'Ba'], [null], []]) expect(swappedPrizes(results(...given))).toBeUndefined()
  })

  it('điểm chung kết làm đổi hạng: chỉ ra giải trước và giải sau bị ngược', () => {
    expect(swappedPrizes(results('Nhì', 'Nhất', 'Ba'))?.map(({ name }) => name)).toEqual(['Nhất', 'Nhì'])
    expect(swappedPrizes(results('Nhất', 'Ba', null))).toBeUndefined()
    expect(swappedPrizes(results('Nhất', 'Ba', 'Nhì'))?.map(({ name }) => name)).toEqual(['Nhì', 'Ba'])
  })
})
