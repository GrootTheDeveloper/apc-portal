import { expect, it } from 'vitest'

import { progressText, type Rollover, rolloverSteps } from './rollover'

const member = (id: string, choice: 'STAY' | 'LEAVE' | null) => ({ id, fullName: id, avatarUrl: null, cohort: null, department: null, choice })
const event = { id: 'e', title: 'Hội xuân', startAt: '2027-01-10T01:00:00Z' }
const start: Rollover = {
  year: 2026,
  daysLeft: 16,
  opensAt: '2027-09-30T17:00:00Z',
  canOpen: true,
  stats: { programs: 11, events: 8, projects: 3, visits: 236, posts: 40 },
  missing: [{ ...event, kind: 'REPORT' }],
  hasReport: true,
  nextPlan: { programs: 0, hasDocument: false },
  lessons: { total: 5, missing: [event, event, event] },
  members: [member('a', 'STAY'), member('b', null)],
  handover: { status: 'DRAFT', roles: 0, papers: 1 },
  targets: { programs: 11, visits: 200, posts: 40 },
}

it('đang làm dở thì mỗi bước nói rõ còn thiếu gì', () => {
  const steps = rolloverSteps(start)
  expect(steps.map((step) => step.state)).toEqual(['DOING', 'DOING', 'DOING', 'TODO', 'TODO'])
  expect(steps[0]!.note).toBe('Năm nay có 11 chương trình (8 buổi, 3 dự án), 236 lượt tham gia và 40 bài viết. Hiện còn thiếu 1 mục.')
  expect(steps[3]!.note).toBe('Hiện chưa giao vai và giấy bầu còn thiếu 2 tệp.')
  expect(progressText(start, steps)).toBe('Còn 16 ngày nữa là hết nhiệm kỳ. Bạn đã xong 0 trên 5 bước, cứ làm dần từng bước cũng được.')
})

it('xong bốn bước thì tới bước cuối', () => {
  const ready: Rollover = { ...start, missing: [], lessons: { total: 5, missing: [] }, members: [member('a', 'STAY'), member('b', 'LEAVE')], handover: { status: 'SCHEDULED', roles: 10, papers: 3 } }
  const steps = rolloverSteps(ready)
  expect(steps.map((step) => step.state)).toEqual(['DONE', 'DONE', 'DONE', 'DONE', 'DOING'])
  expect(steps[3]!.note).toBe('Đã giao 10 vai và giấy bầu đã đủ 3 tệp')
  expect(progressText(ready, steps)).toBe('Bạn đã xong 4 trên 5 bước, còn một bước cuối nữa.')
})
