import { describe, expect, it } from 'vitest'

import type { TimelineItem } from '../members.types'
import { spacedPhone, timelineText } from './memberText'

const year: Extract<TimelineItem, { kind: 'YEAR' }> = { kind: 'YEAR', year: 2026, department: 'Chuyên môn', title: null, joinedAt: null, attendance: null, led: 0, projects: [] }

describe('timelineText', () => {
  it('kể một năm học, thiếu phần nào thì bỏ phần đó', () => {
    expect(timelineText({ ...year, attendance: { present: 8, held: 9 }, led: 1, projects: ['UMTOJ', 'Portal'] })).toEqual({
      when: '2026-2027',
      title: 'Ban Chuyên môn',
      text: 'Thành viên, có mặt 8 trên 9 buổi, phụ trách 1 buổi và tham gia làm UMTOJ, Portal.',
    })
    expect(timelineText({ ...year, joinedAt: '2025-10-09T00:00:00Z', attendance: { present: 10, held: 12 } }).text).toBe('Là thành viên từ 10/2025 và có mặt 10 trên 12 buổi.')
    expect(timelineText({ ...year, department: null, title: 'Trưởng ban' })).toMatchObject({ title: 'Chưa vào ban', text: 'Trưởng ban.' })
  })

  it('lúc vào CLB và lúc còn là khách', () => {
    expect(timelineText({ kind: 'JOINED', at: '2025-10-09T00:00:00Z', submittedAt: '2025-10-03T05:00:00Z', interviewedAt: '2025-10-07T05:00:00Z' })).toEqual({
      when: '10/2025',
      title: 'Vào CLB',
      text: 'Nộp đơn ngày 03/10 và phỏng vấn ngày 07/10.',
    })
    // Không có đơn (được thêm tay) thì không bịa câu nào.
    expect(timelineText({ kind: 'JOINED', at: '2025-10-09T00:00:00Z', submittedAt: null, interviewedAt: null }).text).toBe('')
    expect(timelineText({ kind: 'GUEST', at: '2025-09-20T05:00:00Z', events: ['Ngày hội CLB', 'Workshop Git'], count: 4 }).text).toBe('Đã đến Ngày hội CLB, Workshop Git và 2 buổi khác.')
  })
})

it('spacedPhone chỉ ngắt số di động đủ mười chữ số', () => {
  expect(spacedPhone('0900000201')).toBe('0900 000 201')
  expect(spacedPhone('+84 900')).toBe('+84 900')
})
