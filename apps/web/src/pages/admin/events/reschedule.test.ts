import { expect, it } from 'vitest'

import { EMPTY_RESCHEDULE, readReschedule, type RescheduleForm } from './reschedule'

const now = new Date('2026-12-22T03:00:00Z')
// Thứ Sáu 25/12, 19:00 đến 21:00
const event = {
  status: 'PUBLISHED' as const,
  eventType: 'Workshop',
  startAt: '2026-12-25T12:00:00.000Z',
  endAt: '2026-12-25T14:00:00.000Z',
  location: 'Phòng 502',
  onlineUrl: null,
  postponedAt: null as string | null,
  qualifierStartAt: null as string | null,
  qualifierEndAt: null as string | null,
  registrationClosesAt: '2026-12-25T12:00:00.000Z',
}
const contest = {
  ...event,
  eventType: 'Cuộc thi',
  startAt: '2027-04-17T06:00:00.000Z',
  endAt: '2027-04-17T09:00:00.000Z',
  qualifierStartAt: '2027-03-27T06:00:00.000Z',
  qualifierEndAt: '2027-03-27T09:00:00.000Z',
  registrationClosesAt: '2027-03-15T16:59:59.000Z',
}
const read = (source: typeof event, form: Partial<RescheduleForm>) => readReschedule(source, { ...EMPTY_RESCHEDULE, ...form }, now)

it('chỉ gửi mốc thật sự đổi', () => {
  expect(read(event, { to: '21:30' }).body).toEqual({ endAt: '2026-12-25T14:30:00.000Z' })
  expect(read(event, { from: '18:30' }).body).toEqual({ startAt: '2026-12-25T11:30:00.000Z' })
  expect(read(event, { date: '2026-12-26' }).body).toEqual({ startAt: '2026-12-26T12:00:00.000Z', endAt: '2026-12-26T14:00:00.000Z' })
  expect(read(event, { location: ' Phòng 402 ' }).body).toEqual({ location: 'Phòng 402' })
  expect(read(event, { date: '2026-12-25', from: '19:00', location: 'Phòng 502' }).body).toEqual({})
  expect(read({ ...event, endAt: '2026-12-25T18:00:00.000Z' }, { date: '2026-12-31' }).body).toMatchObject({ endAt: '2026-12-31T18:00:00.000Z' })
})

it('giờ đã qua, giờ kết thúc trước giờ bắt đầu thì báo ở ô', () => {
  expect(read(event, { date: '2026-12-20' }).problems.startAt).toContain('Ngày này đã qua')
  expect(read(event, { date: '2026-12-22', from: '07:00', to: '09:00' }).problems.startAt).toContain('Giờ này đã qua')
  expect(read(event, { from: '21:30' }).problems.endAt).toBe('Giờ kết thúc cần sau giờ bắt đầu 21:30.')
  expect(read({ ...event, status: 'DRAFT' as never }, { date: '2026-12-20' }).problems).toEqual({})
  // Buổi vừa diễn ra xong vẫn sửa được địa điểm.
  expect(read({ ...event, startAt: '2026-12-21T12:00:00.000Z', endAt: '2026-12-21T14:00:00.000Z' }, { location: 'Phòng 402' }).body).toEqual({ location: 'Phòng 402' })
  expect(read(event, { date: '20277-01-08' }).problems.startAt).toContain('chọn lại ngày')
})

it('buổi đang hoãn: lưu gì cũng là hết hoãn, giờ cũ đã qua thì phải chọn ngày mới', () => {
  const postponed = { ...event, postponedAt: '2026-12-21T00:00:00.000Z' }
  expect(read(postponed, { date: '2026-12-25' }).body).toEqual({ reopen: true })
  expect(read(postponed, { location: 'Phòng 402' }).body).toEqual({ location: 'Phòng 402', reopen: true })
  expect(read(postponed, {}).body).toEqual({})
  expect(read({ ...postponed, startAt: '2026-12-21T12:00:00.000Z', endAt: '2026-12-21T14:00:00.000Z' }, { location: 'Phòng 402' }).problems.startAt).toContain('đã qua')
})

it('hạn giữ chỗ riêng dời theo số ngày, không quá giờ bắt đầu', () => {
  const own = { ...event, registrationClosesAt: '2026-12-23T15:00:00.000Z' }
  expect(read(own, { date: '2027-01-01' }).follow?.registrationClosesAt).toBe('2026-12-30T15:00:00.000Z')
  expect(read(own, { date: '2026-12-23', from: '15:00' }).follow?.registrationClosesAt).toBe('2026-12-23T08:00:00.000Z')
  expect(read(event, { from: '18:30' }).follow?.registrationClosesAt).toBe('2026-12-25T11:30:00.000Z')
  expect(read(own, { location: 'Phòng 402' }).follow).toBeNull()
})

it('cuộc thi: sơ loại, hạn đăng ký', () => {
  expect(read(contest, { qualifierDate: '2027-03-28' }).body).toEqual({ qualifierStartAt: '2027-03-28T06:00:00.000Z', qualifierEndAt: '2027-03-28T09:00:00.000Z' })
  expect(read(contest, { closesOn: '2027-03-20' }).body).toEqual({ registrationClosesAt: '2027-03-20T16:59:00.000Z' })
  expect(read(contest, { closesOn: '2027-03-15' }).body).toEqual({})
  expect(read(contest, { closesOn: '2027-05-01' }).problems.registrationClosesAt).toBe('Hạn nhận cần trước khi buổi kết thúc.')
  expect(read(contest, { date: '2027-03-20' }).problems.qualifierEndAt).toContain('trước khi chung kết')
  expect(read(contest, { date: '2027-04-24' }).follow).toMatchObject({ qualifierStartAt: contest.qualifierStartAt, registrationClosesAt: contest.registrationClosesAt })
  expect(read({ ...contest, qualifierStartAt: null, qualifierEndAt: null }, { qualifierDate: '2027-03-28', qualifierFrom: '13:00' }).problems.qualifierEndAt).toBe('Vòng sơ loại cần giờ kết thúc.')
  // Hạn đang là giờ sơ loại thì đi theo sơ loại.
  expect(read({ ...contest, registrationClosesAt: contest.qualifierStartAt }, { qualifierFrom: '14:00' }).body).toEqual({ qualifierStartAt: '2027-03-27T07:00:00.000Z', registrationClosesAt: '2027-03-27T07:00:00.000Z' })
})

it('cả cuộc thi đang hoãn: đặt ngày mới thì sơ loại và hạn dời theo', () => {
  const { follow } = read({ ...contest, postponedAt: '2026-12-21T00:00:00.000Z' }, { date: '2027-04-24' })
  expect(follow).toEqual({ qualifierStartAt: '2027-04-03T06:00:00.000Z', qualifierEndAt: '2027-04-03T09:00:00.000Z', registrationClosesAt: '2027-03-22T16:59:59.000Z' })
})
