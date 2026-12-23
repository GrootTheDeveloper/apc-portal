import { describe, expect, it } from 'vitest'

import { breakBefore, givenName, numberWord, plainDepartment } from './types'

describe('trang Gương mặt', () => {
  it('ban nhỏ đứng chung hàng khi đủ chỗ, không đủ thì xuống hàng mới', () => {
    expect([...breakBefore([6, 4, 2, 6])]).toEqual([])
    expect([...breakBefore([4, 3, 6])]).toEqual([1, 2])
    // Mở hết một ban 14 người: ô tên và 14 thẻ chiếm hai hàng rưỡi, ban sau còn ba ô.
    expect([...breakBefore([15, 3, 4])]).toEqual([])
    expect([...breakBefore([15, 4])]).toEqual([1])
  })

  it('đọc số ban, tên ban và tên gọi', () => {
    expect([numberWord(4), numberWord(12)]).toEqual(['bốn', '12'])
    expect([plainDepartment('Ban Sự kiện'), plainDepartment('Sự kiện')]).toEqual(['Sự kiện', 'Sự kiện'])
    expect(givenName('  Phạm Gia Minh ')).toBe('Minh')
  })
})
