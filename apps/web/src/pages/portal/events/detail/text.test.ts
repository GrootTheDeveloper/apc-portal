import { expect, it } from 'vitest'

import { formatCode } from '../../../../lib/format'
import { documentText, hostText, peopleText, shiftText, timeRange } from './text'

const now = new Date('2026-12-22T03:00:00Z')

it('ngày giờ theo giờ Việt Nam, năm trước thì kèm năm, qua đêm thì kèm ngày kết thúc', () => {
  expect(timeRange({ startAt: '2026-12-25T12:00:00Z', endAt: '2026-12-25T14:00:00Z' }, now)).toBe('Thứ Sáu 25/12, 19:00 đến 21:00')
  expect(timeRange({ startAt: '2025-10-11T11:00:00Z', endAt: '2025-10-11T13:00:00Z' }, now)).toBe('Thứ Bảy 11/10/2025, 18:00 đến 20:00')
  expect(timeRange({ startAt: '2026-12-25T12:00:00Z', endAt: '2026-12-25T18:00:00Z' }, now)).toBe('Thứ Sáu 25/12, 19:00 đến 01:00 thứ Bảy 26/12')
})

it('độ lệch giờ khi đổi giờ', () => {
  expect(shiftText('2026-12-25T11:30:00Z', '2026-12-25T12:00:00Z')).toBe('Trễ 30 phút so với giờ cũ')
  expect(shiftText('2026-12-25T12:00:00Z', '2026-12-25T10:30:00Z')).toBe('Sớm 1 giờ 30 phút so với giờ cũ')
  expect(shiftText('2026-12-24T12:00:00Z', '2026-12-25T12:00:00Z')).toBe('Giờ cũ là 19:00 thứ Năm 24/12')
})

it('mã, người phụ trách, người cùng đi, tài liệu', () => {
  expect(formatCode('9TRM2KXD5HQ7')).toBe('9TRM 2KXD 5HQ7')
  expect(hostText({ host: { name: 'Minh Anh', departmentName: 'Truyền thông' }, contactPoint: 'Fanpage APC', departmentName: 'Sự kiện' })).toBe('Hỏi Minh Anh, Ban Truyền thông')
  expect(hostText({ host: null, contactPoint: null, departmentName: 'Ban Sự kiện' })).toBe('Hỏi Ban Sự kiện')
  expect(hostText({ host: null, contactPoint: null, departmentName: null })).toBe('Hỏi Ban Chủ nhiệm')
  const attendees = ['Đinh Khải Hoàng', 'Phạm Gia Minh', 'Đỗ Khánh Linh', 'Hồ Gia Long'].map((fullName) => ({ id: fullName, fullName, avatarUrl: null }))
  expect(peopleText(attendees, 28)).toBe('Hoàng, Minh, Linh và các bạn khác')
  expect(peopleText(attendees.slice(0, 1), 1)).toBe('Hoàng')
  expect(peopleText([], 28)).toBe('')
  expect(documentText({ mimeType: 'application/pdf', sharedBy: 'Hồ Gia Long' })).toBe('Tệp PDF do Hồ Gia Long chia sẻ')
  expect(documentText({ mimeType: null, sharedBy: 'Hồ Gia Long' })).toBe('Link do Hồ Gia Long chia sẻ')
})
