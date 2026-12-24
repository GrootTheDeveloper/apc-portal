import { describe, expect, it } from 'vitest'

import { nextMoment, sessionView } from './session'

const start = new Date('2026-12-25T12:00:00Z')
const at = (minutes: number) => new Date(start.getTime() + minutes * 60_000)

const event = {
  status: 'PUBLISHED',
  state: 'registered',
  startAt: start.toISOString(),
  endAt: at(120).toISOString(),
  needsSeat: true,
  isOnline: false,
  onlineUrl: null,
  previousStartAt: null,
  registrationClosesAt: null,
  certificateId: null,
  myRegistration: null,
  myAttendance: 'NOT_MARKED',
} satisfies Parameters<typeof sessionView>[0]
type Session = Parameters<typeof sessionView>[0]
const view = (patch: Partial<Session>, now = at(-600)) => sessionView({ ...event, ...patch }, now)

describe('sessionView', () => {
  it.each<[string, Partial<Session>, Date, string, string | null]>([
    ['chưa giữ chỗ', { state: 'open' }, at(-600), 'open', 'register'],
    ['hết chỗ', { state: 'full' }, at(-600), 'full', 'others'],
    ['chưa mở giữ chỗ', { state: 'not_open' }, at(-600), 'not_open', 'others'],
    ['hết hạn giữ chỗ', { state: 'closed' }, at(-600), 'closed', 'others'],
    ['đã giữ chỗ', {}, at(-600), 'registered', 'calendar'],
    ['đã đổi giờ', { previousStartAt: at(-30).toISOString() }, at(-600), 'registered', 'update-calendar'],
    ['khỏi giữ chỗ', { needsSeat: false, state: 'free' }, at(-600), 'free', 'calendar'],
    ['đúng giờ bắt đầu là đang diễn ra', {}, at(0), 'live', null],
    ['tới sớm, vừa điểm danh xong', { myAttendance: 'PRESENT' }, at(-20), 'live', null],
    ['tới sớm ở buổi khỏi giữ chỗ', { needsSeat: false, state: 'free', myAttendance: 'PRESENT' }, at(-20), 'live', null],
    ['đúng giờ kết thúc là đã qua', {}, at(120), 'past', null],
    ['đã qua, có giấy', { status: 'ENDED', certificateId: 'g' }, at(300), 'past', 'certificate'],
    ['đã lưu trữ', { status: 'ARCHIVED', state: 'ended' }, at(9000), 'past', null],
    ['đã hủy', { status: 'CANCELLED', state: 'cancelled' }, at(-600), 'cancelled', 'others'],
    ['đang hoãn, kể cả khi giờ cũ đã trôi qua', { state: 'postponed' }, at(300), 'postponed', 'others'],
  ])('%s', (_name, patch, now, state, main) => {
    expect(view(patch, now)).toMatchObject({ state, main })
  })

  it('buổi trực tuyến: có link thì vào họp, chưa có link thì chờ, chưa có chỗ thì không có khối họp', () => {
    const online = { isOnline: true }
    expect(view(online)).toMatchObject({ meeting: 'locked', main: 'calendar' })
    expect(view({ ...online, onlineUrl: 'https://hop.test' }, at(-10))).toMatchObject({ state: 'registered', meeting: 'open', main: 'meeting' })
    expect(view({ ...online, onlineUrl: 'https://hop.test', needsSeat: false, state: 'free' }, at(5))).toMatchObject({ state: 'live', meeting: 'open', main: 'meeting' })
    expect(view({ ...online, state: 'open' })).toMatchObject({ meeting: null, main: 'register' })
    // Vào trễ vẫn giữ chỗ được để lấy link.
    expect(view({ ...online, state: 'open' }, at(5))).toMatchObject({ state: 'live', meeting: null, main: 'register' })
    expect(view({ ...online, status: 'CANCELLED', state: 'cancelled' })).toMatchObject({ meeting: null })
  })

  it('chỉ hủy chỗ được khi còn hạn', () => {
    expect(view({}).canCancel).toBe(true)
    expect(view({ registrationClosesAt: at(-700).toISOString() }).canCancel).toBe(false)
    expect(view({}, at(121)).canCancel).toBe(false)
    expect(view({ state: 'open' }).canCancel).toBe(false)
    expect(view({ needsSeat: false, state: 'registered' }).canCancel).toBe(false)
    // Đang hoãn: trả chỗ được dù giờ cũ và hạn cũ đã qua.
    expect(view({ state: 'postponed', registrationClosesAt: at(-700).toISOString(), myRegistration: { status: 'REGISTERED' } }, at(300)).canCancel).toBe(true)
    expect(view({ state: 'postponed', myRegistration: { status: 'CANCELLED' } }).canCancel).toBe(false)
  })
})

it('nextMoment: mốc gần nhất còn ở phía trước, hết mốc thì null', () => {
  const moments = { startAt: event.startAt, endAt: event.endAt, onlineOpensAt: at(-15).toISOString(), registrationOpensAt: null, registrationClosesAt: at(-60).toISOString() }
  expect(nextMoment(moments, at(-600))).toEqual(at(-60))
  expect(nextMoment(moments, at(-20))).toEqual(at(-15))
  expect(nextMoment(moments, at(0))).toEqual(at(120))
  expect(nextMoment(moments, at(120))).toBeNull()
})
