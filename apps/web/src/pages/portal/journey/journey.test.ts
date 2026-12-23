import { expect, it } from 'vitest'

import { certificateGroups, type JourneyItem, journeyYears, milestones, monthBars, nextGoal, yearStats } from './journey'

let next = 0
const item = (startAt: string, state: JourneyItem['state'], extra: Partial<JourneyItem> = {}): JourneyItem => ({
  eventId: `e${(next += 1)}`, title: 'Buổi', startAt, location: 'P.502', isOnline: false, year: 2026, state, finalized: state !== 'HELD' && state !== 'WAITING', appealed: false, certificateId: null, ...extra,
})
const present = (count: number) => Array.from({ length: count }, (_, index) => item(`2026-10-${String(index + 1).padStart(2, '0')}T11:00:00Z`, 'PRESENT'))

it('tỷ lệ chỉ tính buổi đã chốt, có phép không kéo xuống; chưa có buổi nào chốt thì chưa có tỷ lệ', () => {
  const items = [...present(3), item('2026-11-01T11:00:00Z', 'ABSENT'), item('2026-11-02T11:00:00Z', 'EXCUSED'), item('2026-11-03T11:00:00Z', 'WAITING'), item('2026-11-04T11:00:00Z', 'PRESENT', { finalized: false })]
  expect(yearStats(items)).toMatchObject({ present: 4, rate: 75 })
  expect(yearStats([item('2026-12-25T11:00:00Z', 'HELD')])).toMatchObject({ present: 0, rate: null })
})

it('mốc kế tiếp: 1, 5, 10, 20 rồi mỗi 10 buổi', () => {
  expect([0, 1, 8, 10, 20, 34].map(nextGoal)).toEqual([1, 5, 10, 20, 30, 40])
})

it('cột mốc: đã đạt kèm tháng, một mốc số buổi đang tới, mốc sau thì khóa', () => {
  const list = milestones(present(6))
  expect(list.map(({ need, state }) => `${need} ${state}`)).toEqual(['1 done', '5 done', '3 next', '10 next', '20 later'])
  expect(list[1]!.note).toBe('Đã đạt vào tháng 10')
  expect(list[3]!.note).toBe('Bạn đã tham gia 6 buổi, còn 4 buổi nữa là đạt mốc này')
})

it('ba tuần liền: đang duy trì hay đã đứt thì nói khác nhau', () => {
  const weeks = ['2026-11-04', '2026-11-11', '2026-11-18'].map((day) => item(`${day}T11:00:00Z`, 'PRESENT'))
  expect(milestones(weeks)[2]).toMatchObject({ state: 'done', note: 'Bạn đã đạt mốc này và đang duy trì 3 tuần liền' })
  expect(milestones([...weeks, item('2026-11-25T11:00:00Z', 'ABSENT')])[2]).toMatchObject({ state: 'done', note: 'Chuỗi dài nhất của bạn là 3 tuần' })
  // Năm đã qua: không còn gì đang duy trì hay sắp đạt.
  expect(milestones(weeks, true)[2]).toMatchObject({ state: 'done', note: 'Chuỗi dài nhất của bạn là 3 tuần' })
  expect(milestones(weeks, true).map(({ state }) => state)).toEqual(['done', 'later', 'done', 'later', 'later'])
})

it('biểu đồ theo tháng giờ Việt Nam; tháng 7, 8 chỉ hiện khi có buổi', () => {
  // 17:30Z ngày 30/9 là 0 giờ 30 ngày 1/10 ở Việt Nam.
  const bars = monthBars([item('2026-09-30T17:30:00Z', 'PRESENT'), item('2026-12-25T11:00:00Z', 'HELD')])
  expect(bars.map(({ month }) => month)).toEqual([9, 10, 11, 12, 1, 2, 3, 4, 5, 6])
  expect(bars[1]).toEqual({ month: 10, done: 1, held: 0 })
  expect(bars[3]).toEqual({ month: 12, done: 0, held: 1 })
  expect(monthBars([item('2027-07-05T11:00:00Z', 'PRESENT')]).at(-1)).toEqual({ month: 7, done: 1, held: 0 })
})

it('giấy theo năm, ô chờ là buổi sắp tới gần nhất; năm hiện tại luôn chọn được', () => {
  const items = [
    item('2026-12-30T11:00:00Z', 'HELD'),
    item('2026-12-25T11:00:00Z', 'HELD', { title: 'Gần nhất' }),
    item('2026-12-13T11:00:00Z', 'PRESENT', { certificateId: 'a' }),
    item('2025-12-06T11:00:00Z', 'PRESENT', { certificateId: 'b', year: 2025 }),
  ]
  const { total, groups } = certificateGroups(items)
  expect(total).toBe(2)
  const praised = certificateGroups(items, [{ certificateId: 'k', year: 2025, term: 2, issuedAt: '2026-06-01T00:00:00Z' }])
  expect(praised.total).toBe(3)
  expect(praised.groups[1]!.papers.map(({ id, title }) => [id, title])).toEqual([['k', 'Giấy khen học kỳ 2'], ['b', 'Buổi']])
  expect(groups.map(({ year, papers, waiting }) => [year, papers.length, waiting?.title ?? null])).toEqual([[2026, 1, 'Gần nhất'], [2025, 1, null]])
  expect(journeyYears([item('2025-12-06T11:00:00Z', 'PRESENT', { year: 2025 })], 2025, new Date('2026-12-22T00:00:00Z'))).toEqual([2026, 2025])
})
