import { expect, it } from 'vitest'

import { milestonesText, roleText, teamText } from './myProject'

const milestone = (title: string, date: string, doneAt: string | null = null) => ({ id: title, title, date, doneAt })

it('kể mốc đang làm và mốc kế tiếp', () => {
  const list = [milestone('Chạy cho cả CLB', '2026-10-01T00:00:00Z', '2026-10-02T00:00:00Z'), milestone('Chấm thêm Python', '2027-01-10T00:00:00Z'), milestone('APC Contest', '2027-03-27T00:00:00Z')]
  expect(milestonesText(list)).toBe('Đang làm: chấm thêm Python. Kế tiếp: APC Contest 27/03/2027.')
  expect(milestonesText(list.slice(0, 1))).toBe('Nhóm đã xong mọi mốc.')
  expect(milestonesText([])).toBe('Nhóm chưa đặt mốc nào.')
})

it('kể ai làm phần nào bằng tên gọi', () => {
  expect(
    teamText([
      { userId: 'a', fullName: 'Hồ Gia Long', part: 'Máy chấm bài', isMentor: false },
      { userId: 'b', fullName: 'Nguyễn Hữu Tín', part: null, isMentor: true },
    ]),
  ).toBe('Gia Long: máy chấm bài. Hữu Tín: hướng dẫn.')
  expect(roleText({ fullName: 'Vũ Hoàng Nam', part: 'Bộ đề và sửa lỗi', isMentor: false })).toBe('Bạn là Vũ Hoàng Nam, phụ trách bộ đề và sửa lỗi.')
  expect(roleText({ fullName: 'Vũ Hoàng Nam', part: null, isMentor: false })).toBe('Bạn là Vũ Hoàng Nam.')
})
