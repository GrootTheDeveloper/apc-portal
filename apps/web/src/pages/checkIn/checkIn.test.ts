import { describe, expect, it } from 'vitest'

import { ApiError } from '../../lib/api'
import { formatCode } from '../../lib/format'
import { isCodeError, keepCode, keptCode, milestone, placeLine, readCode } from './checkIn'

const event = { id: 'e', title: 'Workshop', startAt: '2030-01-04T12:00:00Z', location: 'Phòng 502', isOnline: false }

describe('mã điểm danh', () => {
  it('đọc mã từ dấu #, từ địa chỉ, có dấu cách; không đủ 6 số thì bỏ', () => {
    expect(['#482917', '482917', '#482%20917', ' 482 917 '].map(readCode)).toEqual(Array(4).fill('482917'))
    expect(['', '#', '#48291', '4829170', '#48291a', undefined].map(readCode)).toEqual(Array(6).fill(null))
  })

  it('giữ mã tới khi bỏ', () => {
    keepCode('012345')
    expect(keptCode()).toBe('012345')
    keepCode(null)
    expect(keptCode()).toBeNull()
  })

  it('mã vé chia nhóm bốn', () => {
    expect(formatCode('4KX8Q2MD7HTR')).toBe('4KX8 Q2MD 7HTR')
  })

  it('chỉ lỗi thuộc về mã mới quay về ô nhập', () => {
    expect([404, 422, 429, 409, 500, 0].map((status) => isCodeError(new ApiError(status, 'x', 'x')))).toEqual([true, true, true, false, false, false])
  })
})

describe('chữ trên màn', () => {
  it('nơi và giờ theo giờ Việt Nam', () => {
    expect(placeLine(event)).toBe('Phòng 502, bắt đầu lúc 19:00')
    expect(placeLine({ ...event, location: null, isOnline: true })).toBe('Online, bắt đầu lúc 19:00')
    expect(placeLine({ ...event, location: null })).toBe('Bắt đầu lúc 19:00')
  })

  it('mốc 1, 5, 10 buổi', () => {
    expect(milestone(1)).toEqual({ need: 1, text: 'Bạn đã chạm mốc buổi đầu tiên' })
    expect(milestone(3)).toEqual({ need: 5, text: 'Còn 2 buổi nữa là tới mốc 5 buổi' })
    expect(milestone(10)).toEqual({ need: 10, text: 'Bạn đã chạm mốc 10 buổi' })
    expect(milestone(11)).toBeNull()
  })
})
