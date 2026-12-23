import { expect, it } from 'vitest'

import { cancelText, canDecide, changeNews, changeText, changeTitle, departmentText, inviteText, momentLabel, placeText, rangeText, restoreDaysLeft, shortcutOf, sublineText } from './eventText'

const now = new Date('2026-12-22T03:00:00Z')
const event = {
  title: 'Workshop Git',
  status: 'PUBLISHED' as const,
  eventType: 'Workshop',
  startAt: '2026-12-25T12:00:00.000Z',
  endAt: '2026-12-25T14:00:00.000Z',
  location: 'Phòng 502',
  onlineUrl: null,
  postponedAt: null,
  previousStartAt: null,
  publishRequestedAt: null,
  cancelReason: null,
  qualifierStartAt: null,
  registrationOpensAt: null,
  registrationClosesAt: null,
}
const label = (extra: Partial<Omit<Parameters<typeof momentLabel>[0], never>>) => momentLabel({ ...event, ...extra }, now).text

it('ngày giờ và địa điểm theo giờ Việt Nam', () => {
  expect(rangeText(event)).toBe('Thứ Sáu 25/12, 19:00 đến 21:00')
  expect(rangeText({ ...event, endAt: '2026-12-26T14:00:00Z' })).toBe('Thứ Sáu 25/12, 19:00 đến 21:00 Thứ Bảy 26/12')
  expect(sublineText(event, now)).toBe('Thứ Sáu 25/12, 19:00, Phòng 502')
  expect(sublineText({ ...event, startAt: '2026-12-22T11:30:00Z' }, now)).toBe('Hôm nay 18:30, Phòng 502')
  expect(sublineText({ ...event, eventType: 'Cuộc thi', qualifierStartAt: '2026-12-10T01:00:00Z', location: 'UMT' }, now)).toBe('Sơ loại 10/12, chung kết thứ Sáu 25/12, tại UMT')
  expect(placeText({ location: null, isOnline: true })).toBe('Online')
  expect([departmentText('Sự kiện'), departmentText('Ban Sự kiện'), departmentText(undefined)]).toEqual(['Ban Sự kiện', 'Ban Sự kiện', 'Cả CLB'])
  expect(placeText({ location: 'Phòng 502', onlineUrl: 'https://a.test' })).toBe('Phòng 502 và online')
})

it('nhãn thời điểm', () => {
  expect(label({})).toBe('Còn 3 ngày')
  expect(label({ startAt: '2026-12-23T12:00:00Z' })).toBe('Ngày mai')
  expect(label({ startAt: '2026-12-22T11:30:00Z' })).toBe('Hôm nay')
  expect(label({ startAt: '2026-12-22T02:00:00Z' })).toBe('Đang diễn ra')
  expect(label({ startAt: '2026-12-20T02:00:00Z', endAt: '2026-12-20T04:00:00Z' })).toBe('Đã xong')
  expect(label({ endAt: '2026-12-20T04:00:00Z', postponedAt: '2026-12-19T00:00:00Z' })).toBe('Đang hoãn')
  expect(label({ status: 'DRAFT', publishRequestedAt: '2026-12-19T00:00:00Z' })).toBe('Chờ duyệt')
  expect(label({ eventType: 'Cuộc thi', startAt: '2027-04-17T01:00:00Z', endAt: '2027-04-17T05:00:00Z' })).toBe('Đang nhận đăng ký')
  expect(label({ eventType: 'Cuộc thi', startAt: '2027-04-17T01:00:00Z', endAt: '2027-04-17T05:00:00Z', registrationClosesAt: '2026-12-21T00:00:00Z' })).toBe('Còn 116 ngày')
})

it('tin soạn sẵn', () => {
  expect(inviteText(event, 'https://apc.test/e', true)).toBe('Thứ Sáu 25/12 lúc 19:00, tụi mình có Workshop Git tại Phòng 502 nha cả nhà. Mọi người giữ chỗ tại đây: https://apc.test/e')
  expect(changeText({ ...event, postponedAt: '2026-12-21T00:00:00Z' })).toContain('xin tạm hoãn')
  expect(cancelText('Workshop Git', event.startAt, 'Người đứng lớp bận đột xuất.')).toBe('Workshop Git thứ Sáu 25/12 xin phép hủy vì người đứng lớp bận đột xuất. Hẹn gặp mọi người ở buổi khác nhé.')
  expect(cancelText('Workshop Git', event.startAt, 'Hồ Gia Long ốm')).toContain('vì Hồ Gia Long ốm')
})

it('tin báo nói đúng việc vừa đổi, đủ giờ và chỗ hiện tại', () => {
  const none = { startAt: false, endAt: false, place: false, link: false, qualifier: false }
  const all = (extra: object) => {
    const changed = { ...event, previousStartAt: '2026-12-25T11:30:00Z', ...extra }
    return [changeTitle(changed), changeText(changed), changeNews(changed)]
  }
  expect(all({ lastChange: { ...none, startAt: true, endAt: true } })).toEqual(['Đã đổi sang 19:00', 'Workshop Git đổi sang 19:00 thứ Sáu 25/12, vẫn diễn ra ở Phòng 502 nhé.', 'giờ mới'])
  expect(all({ previousStartAt: '2026-12-24T11:30:00Z', lastChange: { ...none, startAt: true, endAt: true, place: true } })).toEqual(['Đã đổi sang thứ Sáu 25/12', 'Workshop Git đổi sang 19:00 thứ Sáu 25/12 và chuyển sang Phòng 502 nhé.', 'giờ và chỗ mới'])
  // Chỉ đổi giờ kết thúc
  expect(all({ previousStartAt: null, lastChange: { ...none, endAt: true } })).toEqual(['Đã đổi giờ kết thúc', 'Workshop Git đổi giờ kết thúc sang 21:00, vẫn bắt đầu lúc 19:00 thứ Sáu 25/12 ở Phòng 502 nhé.', 'giờ kết thúc mới'])
  expect(all({ lastChange: { ...none, endAt: true, place: true } })).toEqual(['Đã đổi giờ kết thúc và địa điểm', 'Workshop Git đổi giờ kết thúc sang 21:00 và chuyển sang Phòng 502, vẫn bắt đầu lúc 19:00 thứ Sáu 25/12 nhé.', 'giờ kết thúc và chỗ mới'])
  // Từng đổi giờ, lần này chỉ đổi phòng
  expect(all({ lastChange: { ...none, place: true } })).toEqual(['Đã đổi địa điểm', 'Workshop Git thứ Sáu 25/12 lúc 19:00 chuyển sang Phòng 502 nhé.', 'chỗ mới'])
  expect(all({ lastChange: none })).toEqual(['Buổi vẫn diễn ra như lịch cũ', 'Workshop Git vẫn diễn ra như lịch cũ, lúc 19:00 thứ Sáu 25/12 ở Phòng 502 nhé.', 'là buổi này vẫn diễn ra như lịch cũ'])
  // Buổi cũ chưa ghi lần đổi gần nhất
  expect(all({ lastChange: null })[0]).toBe('Đã đổi sang 19:00')
  expect(all({ previousStartAt: null, lastChange: null })[0]).toBe('Đã đổi địa điểm')
  expect(all({ location: null, onlineUrl: 'https://a.test', lastChange: { ...none, place: true } })[1]).toBe('Workshop Git thứ Sáu 25/12 lúc 19:00 chuyển sang online nhé.')
  expect(all({ qualifierStartAt: '2026-12-10T01:00:00Z', lastChange: { ...none, startAt: true } })[1]).toContain('Chung kết Workshop Git đổi sang')
  // Có phòng mà chỉ đổi link họp; cuộc thi chỉ đổi giờ sơ loại
  expect(all({ onlineUrl: 'https://a.test', lastChange: { ...none, link: true } })).toEqual(['Đã đổi link họp', 'Workshop Git thứ Sáu 25/12 lúc 19:00 có link họp mới nhé.', 'link họp mới'])
  expect(all({ onlineUrl: 'https://a.test', lastChange: { ...none, startAt: true, link: true } })[1]).toBe('Workshop Git đổi sang 19:00 thứ Sáu 25/12, vẫn diễn ra ở Phòng 502 và online nhé. Buổi này cũng có link họp mới nhé.')
  expect(all({ qualifierStartAt: '2026-12-10T01:00:00Z', lastChange: { ...none, qualifier: true } })).toEqual(['Đã đổi giờ sơ loại', 'Sơ loại Workshop Git diễn ra lúc 08:00 thứ Năm 10/12 nhé.', 'giờ sơ loại mới'])
  expect(changeNews({ ...event, status: 'CANCELLED' })).toBe('là buổi này đã hủy')
})

it('trưởng ban chỉ tự quyết buổi trong ban', () => {
  const user = (role: 'BOARD' | 'DEPARTMENT_MANAGER') => ({ roles: [{ role, departmentId: null }] }) as Parameters<typeof canDecide>[0]
  expect(canDecide(user('DEPARTMENT_MANAGER'), { audience: 'PUBLIC' })).toBe(false)
  expect(canDecide(user('DEPARTMENT_MANAGER'), { audience: 'DEPARTMENT' })).toBe(true)
  expect(canDecide(user('BOARD'), { audience: 'CLUB' })).toBe(true)
})

it('lối tắt: tới ngày thì Điểm danh, buổi của cả CLB không cần giữ chỗ cũng vậy', () => {
  const tab = (startAt: string, expectedCount: number | null = null) => shortcutOf({ ...event, startAt, expectedCount, attendanceFinalizedAt: null }, now)?.tab
  const [today, soon, later] = ['2026-12-22T11:30:00Z', '2026-12-24T12:00:00Z', '2027-01-08T12:00:00Z']
  expect([today, soon, later].map((day) => tab(day))).toEqual(['attendance', 'prep', 'registrations'])
  expect([today, soon, later].map((day) => tab(day, 31))).toEqual(['attendance', 'prep', undefined])
  expect(shortcutOf({ ...event, status: 'DRAFT', expectedCount: null, attendanceFinalizedAt: null }, now)).toBeNull()
  expect(shortcutOf({ ...event, startAt: today, expectedCount: 31, attendanceFinalizedAt: today }, now)?.tab).toBe('summary')
})

it('chủ nhật đứng giữa câu thì viết thường cả hai chữ', () => {
  expect(cancelText('Workshop Git', '2026-12-27T12:00:00Z', 'Diễn giả bận')).toContain('Workshop Git chủ nhật 27/12 xin phép hủy vì diễn giả bận.')
})

it('khôi phục được trong 30 ngày kể từ lúc hủy', () => {
  const cancelled = (cancelledAt: string | null) => restoreDaysLeft({ status: 'CANCELLED', cancelledAt }, now)
  expect(cancelled('2026-12-18T03:00:00Z')).toBe(26)
  expect(cancelled('2026-11-22T03:01:00Z')).toBe(0)
  expect(cancelled('2026-11-22T02:59:00Z')).toBeNull()
  expect(cancelled(null)).toBeNull()
  expect(restoreDaysLeft({ status: 'PUBLISHED', cancelledAt: '2026-12-18T03:00:00Z' }, now)).toBeNull()
})
