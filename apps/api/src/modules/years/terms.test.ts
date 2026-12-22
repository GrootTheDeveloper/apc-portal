import { describe, expect, it } from 'vitest'

import { openTerms, termAt, termRange } from './terms.js'
import { praiseSuggestion, type Work, workSummary } from './workSummary.js'

const semesters = { semester2StartsAt: new Date('2071-01-04T00:00:00+07:00'), semester3StartsAt: new Date('2071-05-10T00:00:00+07:00') }
const none = { semester2StartsAt: null, semester3StartsAt: null }

describe('học kỳ', () => {
  it('chia theo ngày bắt đầu, tính theo giờ Việt Nam', () => {
    expect(termAt(new Date('2071-01-03T16:59:59Z'), semesters)).toBe(1)
    expect(termAt(new Date('2071-01-03T17:00:00Z'), semesters)).toBe(2)
    expect(termAt(new Date('2071-05-10T00:00:00+07:00'), semesters)).toBe(3)
  })

  it('ba kỳ nối liền nhau và phủ hết năm học', () => {
    const [year, first, second, third] = ([0, 1, 2, 3] as const).map((term) => termRange(2070, term, semesters)!)
    expect(first!.from).toEqual(year!.from)
    expect(second!.from).toEqual(first!.to)
    expect(third!.from).toEqual(second!.to)
    expect(third!.to).toEqual(year!.to)
  })

  it('chưa đặt ngày thì chỉ mở học kỳ 1', () => {
    expect(openTerms(none)).toEqual([1])
    expect(termRange(2070, 2, none)).toBeNull()
    expect(termRange(2070, 1, none)).toEqual(termRange(2070, 0, none))
  })
})

describe('việc đã làm', () => {
  const nothing: Work = { lead: 0, parts: [], posts: 0, projects: [], tasks: 0, absent: false, joinedAt: null }

  it('kể việc chính trước, tối đa ba mục', () => {
    expect(workSummary({ ...nothing, lead: 3, posts: 1 })).toBe('Phụ trách 3 buổi, viết 1 bài')
    expect(workSummary({ ...nothing, projects: ['UMTOJ', 'Portal'] })).toBe('Làm UMTOJ và Portal')
    expect(workSummary({ ...nothing, lead: 1, parts: [{ label: 'Chụp ảnh', count: 4 }], posts: 2, tasks: 9 })).toBe('Phụ trách 1 buổi, chụp ảnh 4 buổi, viết 2 bài')
  })

  it('không làm gì thì nhắc vắng liền, rồi tới lúc vào CLB', () => {
    const joinedAt = new Date('2070-10-31T18:00:00Z')
    expect(workSummary({ ...nothing, absent: true, joinedAt })).toBe('Vắng 3 buổi liền')
    expect(workSummary({ ...nothing, joinedAt })).toBe('Vào CLB tháng 11')
    expect(workSummary(nothing)).toBeNull()
  })

  it('viết sẵn lý do khen', () => {
    expect(praiseSuggestion('Phụ trách 3 buổi', 9, 9)).toBe('Đi đủ 9 buổi, phụ trách 3 buổi')
    expect(praiseSuggestion('Viết 4 bài', 8, 9)).toBe('Viết 4 bài')
    expect(praiseSuggestion(null, 8, 9)).toBe('Có mặt 8 trên 9 buổi')
    expect(praiseSuggestion(null, 0, 0)).toBe('')
  })
})
