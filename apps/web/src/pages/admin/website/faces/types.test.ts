import { describe, expect, it } from 'vitest'

import { moveFace } from './types'

describe('xếp thứ tự gương mặt', () => {
  it('đổi chỗ với người kề bên, ở đầu hay cuối thì thôi', () => {
    expect(moveFace(['a', 'b', 'c'], ['a', 'b', 'c'], 'c', -1)).toEqual(['a', 'c', 'b'])
    expect(moveFace(['a', 'b', 'c'], ['a', 'b', 'c'], 'a', 1)).toEqual(['b', 'a', 'c'])
    expect(moveFace(['a', 'b'], ['a', 'b'], 'a', -1)).toBeNull()
    expect(moveFace(['a', 'b'], ['a', 'b'], 'b', 1)).toBeNull()
  })

  it('đang lọc thì nhảy qua những người không thấy trên màn', () => {
    expect(moveFace(['a', 'x', 'y', 'b', 'c'], ['a', 'b'], 'b', -1)).toEqual(['b', 'a', 'x', 'y', 'c'])
    expect(moveFace(['a', 'x', 'y', 'b', 'c'], ['a', 'b'], 'a', 1)).toEqual(['x', 'y', 'b', 'a', 'c'])
  })
})
