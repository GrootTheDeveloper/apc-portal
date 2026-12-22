import { expect, it } from 'vitest'

import { cancelText, changeText, changeTitle, departmentText, inviteText, momentLabel, placeText, rangeText, restoreDaysLeft, sublineText } from './eventText'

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
  const moved = { ...event, previousStartAt: '2026-12-25T11:30:00Z' }
  expect(changeText(moved)).toBe('Workshop Git đổi sang 19:00 thứ Sáu 25/12, diễn ra tại Phòng 502 nhé.')
  expect(changeTitle(moved)).toBe('Đã đổi sang 19:00')
  expect(changeTitle({ ...event, previousStartAt: '2026-12-24T11:30:00Z' })).toBe('Đã đổi sang thứ Sáu 25/12')
  expect(changeText(event)).toBe('Workshop Git thứ Sáu 25/12 lúc 19:00 chuyển sang Phòng 502 nhé.')
  expect(changeText({ ...event, postponedAt: '2026-12-21T00:00:00Z' })).toContain('xin tạm hoãn')
  expect(cancelText('Workshop Git', event.startAt, 'Người đứng lớp bận đột xuất.')).toBe('Workshop Git thứ Sáu 25/12 xin phép hủy vì người đứng lớp bận đột xuất. Hẹn gặp mọi người ở buổi khác nhé.')
  expect(cancelText('Workshop Git', event.startAt, 'Hồ Gia Long ốm')).toContain('vì Hồ Gia Long ốm')
})

it('khôi phục được trong 30 ngày kể từ lúc hủy', () => {
  const cancelled = (cancelledAt: string | null) => restoreDaysLeft({ status: 'CANCELLED', cancelledAt }, now)
  expect(cancelled('2026-12-18T03:00:00Z')).toBe(26)
  expect(cancelled('2026-11-22T03:01:00Z')).toBe(0)
  expect(cancelled('2026-11-22T02:59:00Z')).toBeNull()
  expect(cancelled(null)).toBeNull()
  expect(restoreDaysLeft({ status: 'PUBLISHED', cancelledAt: '2026-12-18T03:00:00Z' }, now)).toBeNull()
})
