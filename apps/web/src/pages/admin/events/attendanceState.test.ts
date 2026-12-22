import { describe, expect, it } from 'vitest'

import {
  ATTENDANCE_LABELS,
  ATTENDANCE_OPTIONS,
  attendanceSummary,
  canEditAttendance,
} from './attendanceState'

describe('attendanceSummary', () => {
  const counts = { NOT_MARKED: 18, PRESENT: 3, EXCUSED: 0, ABSENT: 0 }
  const items = [
    { id: 'a', attendanceStatus: 'NOT_MARKED' as const },
    { id: 'b', attendanceStatus: 'PRESENT' as const },
  ]

  it('lấy số của cả buổi, cộng lượt vừa bấm trên trang đang xem', () => {
    expect(attendanceSummary(counts, items, {})).toEqual(counts)
    expect(attendanceSummary(counts, items, { a: 'PRESENT', b: 'PRESENT' })).toEqual({ NOT_MARKED: 17, PRESENT: 4, EXCUSED: 0, ABSENT: 0 })
  })

  it('lượt bấm ở trang khác đã nằm trong số API, không cộng hai lần', () => {
    expect(attendanceSummary(counts, items, { khac: 'ABSENT' })).toEqual(counts)
  })

  it('chưa có dữ liệu thì bộ đếm 0', () => {
    expect(attendanceSummary(undefined, [], {})).toEqual({ NOT_MARKED: 0, PRESENT: 0, EXCUSED: 0, ABSENT: 0 })
  })
})

describe('canEditAttendance (docs/02 mục 8.3)', () => {
  it('trước khi chốt cả BOARD lẫn quản lý ban sửa được', () => {
    expect(canEditAttendance(true, false)).toBe(true)
    expect(canEditAttendance(false, false)).toBe(true)
  })

  it('sau khi chốt chỉ BOARD sửa được', () => {
    expect(canEditAttendance(true, true)).toBe(true)
    expect(canEditAttendance(false, true)).toBe(false)
  })
})

describe('nhãn và thứ tự nút', () => {
  it('bốn kết quả điểm danh đều có nhãn tiếng Việt và đủ trong danh sách nút (EVT-13)', () => {
    for (const status of ATTENDANCE_OPTIONS) {
      expect(ATTENDANCE_LABELS[status]).toBeTruthy()
    }
    expect(ATTENDANCE_OPTIONS).toEqual(['NOT_MARKED', 'PRESENT', 'EXCUSED', 'ABSENT'])
  })
})
