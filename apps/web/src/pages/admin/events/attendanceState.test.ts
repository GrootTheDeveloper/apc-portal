import { describe, expect, it } from 'vitest'

import { byGivenName, byResult, closedReason, countView, noPhotoNames, placeOf, serverRows, withQueue } from './attendanceState'
import type { AttendanceRow } from './types'

const row = (id: string, data: Partial<AttendanceRow> = {}): AttendanceRow => ({
  id,
  userId: null,
  kind: 'UMT',
  fullName: 'Nguyễn Hoài An',
  avatarUrl: null,
  department: null,
  school: null,
  studentId: null,
  attendanceStatus: 'NOT_MARKED',
  checkedInAt: null,
  noPhoto: false,
  busy: null,
  appeal: null,
  ...data,
})
const EARLY = '2026-12-25T12:00:00.000Z'
const LATER = '2026-12-25T12:00:01.000Z'

describe('ghép bản tải với lượt vừa lưu', () => {
  it('lượt lưu sau lúc đọc thì thắng, bản tải đọc sau lượt lưu thì lấy bản tải', () => {
    const present = row('a', { attendanceStatus: 'PRESENT' })
    expect(serverRows({ asOf: EARLY, items: [row('a')] }, { a: { row: present, asOf: LATER } })).toEqual([present])
    const excused = row('a', { attendanceStatus: 'EXCUSED' })
    expect(serverRows({ asOf: LATER, items: [excused] }, { a: { row: present, asOf: EARLY } })).toEqual([excused])
  })

  it('người vừa thêm nằm cuối; thành viên vừa có mã dòng thay đúng dòng chưa có mã', () => {
    expect(serverRows({ asOf: EARLY, items: [row('a')] }, { b: { row: row('b'), asOf: LATER } }).map(({ id }) => id)).toEqual(['a', 'b'])
    const created = row('moi', { userId: 'u1', kind: 'MEMBER' })
    expect(serverRows({ asOf: EARLY, items: [{ ...created, id: null }] }, { u1: { row: created, asOf: LATER } })).toEqual([created])
  })
})

describe('lượt bấm chưa gửi', () => {
  it('hiện ngay kết quả và giờ bấm; bỏ có mặt thì mất giờ; chỉ đổi ảnh thì giữ kết quả', () => {
    const came = row('b', { attendanceStatus: 'PRESENT', checkedInAt: EARLY })
    const shown = withQueue([row('a'), came, { ...came, id: 'c' }], { a: { to: 'PRESENT', at: LATER }, b: { to: 'NOT_MARKED', at: LATER }, c: { noPhoto: true, at: LATER } })
    expect(shown.map(({ attendanceStatus, checkedInAt, noPhoto }) => [attendanceStatus, checkedInAt, noPhoto])).toEqual([
      ['PRESENT', LATER, false],
      ['NOT_MARKED', null, false],
      ['PRESENT', EARLY, true],
    ])
  })
})

describe('lọc, đếm và xếp', () => {
  const rows = [
    row('a', { fullName: 'Trần Thanh Tùng', attendanceStatus: 'PRESENT', checkedInAt: LATER }),
    row('b', { fullName: 'Phạm Hữu Phước', attendanceStatus: 'ABSENT', noPhoto: true }),
    row('c', { fullName: 'Đinh Ngọc Vy', attendanceStatus: 'EXCUSED' }),
    row('d', { fullName: 'Lương Bảo Châu', attendanceStatus: 'PRESENT', checkedInAt: EARLY }),
    row('e', { fullName: 'Nguyễn Hoài An' }),
  ]
  it('trước khi chốt, người bị ghi vắng vẫn tính là chưa tới', () => {
    expect((['waiting', 'present', 'excused', 'absent', 'all'] as const).map((view) => countView(view, rows))).toEqual([2, 2, 1, 1, 5])
  })
  it('xếp theo tên gọi; sau khi chốt thì vắng trước, có mặt theo giờ vào', () => {
    expect([...rows].sort(byGivenName).map(({ id }) => id)).toEqual(['e', 'd', 'b', 'a', 'c'])
    expect([...rows].sort(byResult).map(({ id }) => id)).toEqual(['b', 'e', 'c', 'd', 'a'])
  })
  it('kể tên gọn những bạn không đăng ảnh', () => expect(noPhotoNames(rows)).toBe('Hữu Phước'))
})

it('ghi rõ ban hoặc trường, thiếu gì thì bỏ phần đó', () => {
  expect(placeOf({ kind: 'MEMBER', department: 'Chuyên môn', school: null })).toBe('Ban Chuyên môn')
  expect(placeOf({ kind: 'OTHER_SCHOOL', department: null, school: 'Đại học Sài Gòn' })).toBe('Khách, Đại học Sài Gòn')
  expect(placeOf({ kind: 'GUEST', department: null, school: null })).toBe('Khách')
})

it('buổi nháp, đã hủy, đang hoãn thì nói vì sao chưa điểm danh được', () => {
  expect(closedReason({ status: 'PUBLISHED', postponedAt: null })).toBeNull()
  expect(closedReason({ status: 'ENDED', postponedAt: null })).toBeNull()
  expect(closedReason({ status: 'PUBLISHED', postponedAt: EARLY })).toContain('đang hoãn')
  expect(closedReason({ status: 'CANCELLED', postponedAt: null })).toContain('đã hủy')
})
