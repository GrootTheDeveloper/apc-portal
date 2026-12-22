import { expect, it } from 'vitest'

import { dueInput, dueText, type Paper, paperNoteLabel, paperText, phaseSpan, remindText } from './prep'

const now = new Date('2026-12-22T03:00:00Z')
const startAt = '2026-12-25T12:00:00.000Z'
const task = (dueAt: string | null, extra: { doneAt?: string; late?: boolean } = {}) => ({ dueAt, doneAt: null, late: false, ...extra })
const paper = (extra: Partial<Paper>): Paper => ({ kind: 'PLAN', status: 'APPROVED', statusDate: '2026-11-08T17:00:00Z', place: null, note: null, fileName: null, ...extra })

it('khoảng ngày của ba chặng', () => {
  const event = { startAt, endAt: '2026-12-25T14:00:00Z' }
  expect(phaseSpan('BEFORE', event)).toBe('tới thứ Năm 24/12')
  expect(phaseSpan('DURING', event)).toBe('thứ Sáu 25/12')
  expect(phaseSpan('AFTER', event)).toBe('từ tối 25/12')
})

it('ô hạn: xong, trễ, giờ trong ngày diễn ra, ngày khác thì kèm thứ', () => {
  expect(dueText(task(null), startAt, now)).toBe('Chưa có hạn')
  expect(dueText(task('2026-12-18T13:00:00Z', { doneAt: '2026-12-18T08:00:00Z' }), startAt, now)).toBe('Xong 18/12')
  expect(dueText(task('2026-12-21T16:59:59Z', { late: true }), startAt, now)).toBe('Trễ 1 ngày')
  expect(dueText(task('2026-12-22T02:00:00Z', { late: true }), startAt, now)).toBe('Đã quá giờ')
  expect(dueText(task('2026-12-24T16:59:59Z'), startAt, now)).toBe('Thứ Năm 24/12')
  expect(dueText(task('2026-12-25T11:45:00Z'), startAt, now)).toBe('18:45')
  expect(dueText(task('2026-12-25T16:59:59Z'), startAt, now)).toBe('25/12')
})

it('ô nhập hạn: cuối ngày thì để trống giờ', () => {
  expect(dueInput('2026-12-25T16:59:59Z')).toEqual({ date: '2026-12-25', time: '' })
  expect(dueInput('2026-12-25T11:45:00Z')).toEqual({ date: '2026-12-25', time: '18:45' })
  expect(dueInput(null)).toEqual({ date: '', time: '' })
})

it('dòng chữ của từng tình trạng giấy', () => {
  expect(paperText(paper({ place: 'Văn phòng Khoa' }), true)).toEqual({ main: 'Văn phòng Khoa đã duyệt ngày 09/11' })
  expect(paperText(paper({ kind: 'ROOM', note: 'Phòng 502' }), true)).toEqual({ main: 'Đã được duyệt và cấp Phòng 502' })
  expect(paperText(paper({ status: 'SUBMITTED', place: 'Khoa' }), true)).toEqual({ main: 'Đã nộp 09/11, Khoa' })
  expect(paperText(paper({ status: 'RETURNED', note: 'Thiếu số khách mời.' }), true)).toEqual({ main: 'Trả lại 09/11', detail: 'Thiếu số khách mời, đã quá hạn' })
  expect(paperText(paper({ status: 'RETURNED' }), false)).toEqual({ main: 'Trả lại 09/11' })
  // Báo cáo nộp sau buổi nên không tính theo hạn nộp giấy trước buổi.
  expect(paperText(paper({ kind: 'REPORT', status: 'RETURNED' }), true)).toEqual({ main: 'Trả lại 09/11' })
  expect([paperNoteLabel('PLAN', 'APPROVED'), paperNoteLabel('ROOM', 'APPROVED'), paperNoteLabel('PLAN', 'RETURNED')]).toEqual([null, 'Phòng được cấp', 'Vì sao trả lại'])
})

it('tin nhắc việc gọi tên và nói trễ bao lâu', () => {
  const assignee = { id: '1', fullName: 'Đinh Ngọc Vy', avatarUrl: null, phone: null }
  expect(remindText({ title: 'Gửi hướng dẫn', dueAt: '2026-12-21T16:59:59Z', assignee }, 'Workshop Git', now)).toBe(
    'Vy ơi, việc “Gửi hướng dẫn” của Workshop Git đang trễ 1 ngày rồi. Bạn xem giúp tụi mình nhé, cần thêm người hỗ trợ thì nhắn tụi mình ngay.',
  )
  expect(remindText({ title: 'Gửi hướng dẫn', dueAt: '2026-12-22T02:00:00Z', assignee }, 'Workshop Git', now)).toContain('của Workshop Git đã quá giờ rồi.')
})
