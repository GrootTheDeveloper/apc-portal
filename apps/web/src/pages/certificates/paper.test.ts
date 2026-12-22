import { expect, it } from 'vitest'

import { eventWhen, paperTitle, periodRange, roleStory, studentLine } from './paper'

it('giai đoạn kết thúc đúng tháng còn giữ vai cũ, theo giờ Việt Nam', () => {
  // 17:00Z ngày 31/10 là 0 giờ ngày 1/11 ở Việt Nam, lúc vai mới bắt đầu.
  expect(periodRange({ from: '2025-10-05T00:00:00Z', to: '2026-10-31T17:00:00Z' })).toBe('10/2025 tới 10/2026')
  expect(periodRange({ from: '2026-10-31T17:00:00Z', to: null })).toBe('11/2026 tới nay')
  expect(periodRange({ from: '2026-11-02T00:00:00Z', to: '2026-11-20T00:00:00Z' })).toBe('11/2026')
})

it('tên tờ giấy theo loại, giấy khen có học kỳ và năm học', () => {
  const event = { eventTitle: 'Seminar', startAt: '2026-12-25T11:00:00Z', location: 'Online' }
  expect(paperTitle({ event, praise: null })).toBe('Giấy xác nhận, Seminar')
  expect(paperTitle({ event: null, praise: { year: 2026, term: 1, reason: 'Giữ UMTOJ chạy' } })).toBe('Giấy khen học kỳ 1, năm học 2026-2027')
  expect(paperTitle({ event: null, praise: null })).toBe('Giấy xác nhận thời gian và vai trò')
})

it('kể vai theo thứ tự, đổi ban mà vẫn là thành viên thì không kể lại', () => {
  const from = '2026-10-31T17:00:00Z'
  expect(roleStory([{ from, role: 'Thành viên, Ban Sự kiện' }, { from, role: 'Thành viên, Ban Truyền thông' }, { from, role: 'Trưởng ban Truyền thông' }])).toBe(
    'Thành viên, sau đó là Trưởng ban Truyền thông từ 11/2026',
  )
})

it('thiếu MSSV hay lớp thì bỏ phần đó, buổi trực tuyến thì không ghi "tại"', () => {
  expect(studentLine({ studentId: '2612', className: 'SE26A' })).toBe('MSSV 2612, lớp SE26A')
  expect(studentLine({ studentId: null, className: 'SE26A' })).toBe('Lớp SE26A')
  expect(studentLine({ studentId: null, className: null })).toBe('')
  expect(eventWhen({ eventTitle: 'x', startAt: '2026-12-25T11:00:00Z', location: 'Phòng 502' })).toBe('ngày 25/12/2026 tại Phòng 502')
  expect(eventWhen({ eventTitle: 'x', startAt: '2026-12-25T11:00:00Z', location: 'Online' })).toBe('ngày 25/12/2026 theo hình thức trực tuyến')
})
