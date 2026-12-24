import { describe, expect, it } from 'vitest'

import { awardYears, pinFirst, pinnedItems, setShown, type ShowcaseItem, togglePin } from './showcase'

const item = (key: string, status: ShowcaseItem['status'] = 'APPROVED'): ShowcaseItem => ({ key, kind: 'AWARD', id: null, title: key, detail: '', year: 2025, month: null, source: 'SELF', status, proofUrl: null, proofs: [], reviewNote: null })

describe('ghim và ẩn', () => {
  it('ghim tối đa 3 mục, bỏ ghim được, mục đang ẩn không ghim được', () => {
    const full = { pins: ['a', 'b', 'c'], hidden: ['e'] }
    expect(togglePin(full, 'd').pins).toEqual(['a', 'b', 'c'])
    expect(togglePin(full, 'b').pins).toEqual(['a', 'c'])
    expect(togglePin({ pins: ['a'], hidden: ['e'] }, 'e').pins).toEqual(['a'])
    expect(togglePin({ pins: ['a'], hidden: [] }, 'd').pins).toEqual(['a', 'd'])
  })

  it('đưa một mục ghim lên đầu, giữ thứ tự các mục còn lại', () => {
    expect(pinFirst({ pins: ['a', 'b', 'c'], hidden: [] }, 'c').pins).toEqual(['c', 'a', 'b'])
    expect(pinFirst({ pins: ['a'], hidden: [] }, 'x').pins).toEqual(['a'])
  })

  it('năm của giải từ 2000 tới năm nay theo giờ Việt Nam', () => {
    const years = awardYears(new Date('2026-12-31T18:00:00Z'))
    expect([years[0], years.at(-1)]).toEqual([2027, 2000])
  })

  it('ẩn thì tự bỏ ghim, hiện lại thì không tự ghim', () => {
    const off = setShown({ pins: ['a', 'b'], hidden: [] }, 'a', false)
    expect(off).toEqual({ pins: ['b'], hidden: ['a'] })
    expect(setShown(off, 'a', true)).toEqual({ pins: ['b'], hidden: [] })
  })

  it('chỉ vẽ mục đã xác nhận, đang hiện, theo thứ tự ghim', () => {
    const items = [item('a'), item('b'), item('c', 'PENDING'), item('d')]
    expect(pinnedItems({ items, pins: ['d', 'c', 'x', 'b', 'a'], hidden: ['b'] }).map((pin) => pin.key)).toEqual(['d', 'a'])
  })
})
