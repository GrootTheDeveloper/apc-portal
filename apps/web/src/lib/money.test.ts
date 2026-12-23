import { describe, expect, it } from 'vitest'

import { formatVnd, moneyInput, parseMoney } from './money'

describe('tiền', () => {
  it('chấm hàng nghìn, số âm có dấu trừ', () => {
    expect([0, 999, 1000, 2_550_000, -500_000, 1_000_000_000].map(formatVnd)).toEqual(['0 đ', '999 đ', '1.000 đ', '2.550.000 đ', '−500.000 đ', '1.000.000.000 đ'])
  })

  it('ô nhập tự chấm khi gõ, dán chữ lẫn số vẫn hiểu', () => {
    expect(['', '5', '5000', '500.0000', '0500000đ', '1 200 000', '0', 'abc'].map(moneyInput)).toEqual(['', '5', '5.000', '5.000.000', '500.000', '1.200.000', '0', ''])
  })

  it('đọc lại thành số, trống là chưa ghi', () => {
    expect(['1.200.000', '0', '', 'đ'].map(parseMoney)).toEqual([1_200_000, 0, null, null])
  })
})
