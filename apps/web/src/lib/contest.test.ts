import { describe, expect, it } from 'vitest'

import { clock, deadline, resultText, splitEdition } from './contest'

describe('chữ của cuộc thi', () => {
  it('thời gian theo giờ, phút', () => {
    expect([clock(9660), clock(0), clock(3599), clock(36_000)]).toEqual(['2:41', '0:00', '0:59', '10:00'])
  })
  it('hạng và giải', () => {
    expect(resultText({ rank: 3, prize: 'Ba' })).toBe('Hạng 3, giải Ba')
    expect(resultText({ rank: 9, prize: null })).toBe('Hạng 9')
    expect(resultText({ rank: null, prize: null })).toBe('Khách, không xét giải')
  })
  it('hạn đăng ký theo giờ Việt Nam', () => {
    expect(deadline('2027-03-15T16:59:00Z')).toBe('hết ngày 15/03')
    expect(deadline('2027-03-15T17:00:00Z')).toBe('hết ngày 15/03')
    expect(deadline('2027-03-15T10:00:00Z')).toBe('17:00 ngày 15/03')
  })
  it('tách lần thi khỏi tên', () => {
    expect(splitEdition('APC Contest 2')).toEqual({ name: 'APC Contest', edition: '2' })
    expect(splitEdition('Cuộc thi mùa xuân')).toEqual({ name: 'Cuộc thi mùa xuân', edition: '' })
  })
})
