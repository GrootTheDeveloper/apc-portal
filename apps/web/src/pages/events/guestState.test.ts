import { describe, expect, it } from 'vitest'

import { cancellationOpen, guestState, seatChip } from './types'

const HOUR_MS = 3_600_000
const fromNow = (hours: number) => new Date(Date.now() + hours * HOUR_MS).toISOString()

const event = (overrides: Partial<Parameters<typeof guestState>[0]> = {}) => ({
  status: 'PUBLISHED' as const,
  startAt: fromNow(46),
  endAt: fromNow(48),
  isOnline: false,
  isPostponed: false,
  needsSeat: true,
  capacity: 40,
  registeredCount: 28,
  allowGuestRegistration: true,
  registrationOpensAt: null,
  registrationClosesAt: null,
  ...overrides,
})

const registration = (overrides: {
  status?: 'REGISTERED' | 'CANCELLED'
  eventStatus?: 'PUBLISHED' | 'CANCELLED' | 'ENDED'
  endAt?: string
  registrationClosesAt?: string | null
  postponedAt?: string
  present?: boolean
} = {}) => ({
  status: overrides.status ?? ('REGISTERED' as const),
  attendanceStatus: overrides.present ? ('PRESENT' as const) : ('NOT_MARKED' as const),
  event: {
    status: overrides.eventStatus ?? ('PUBLISHED' as const),
    postponedAt: overrides.postponedAt ?? null,
    endAt: overrides.endAt ?? fromNow(48),
    registrationClosesAt: overrides.registrationClosesAt ?? null,
  },
})

describe('guestState', () => {
  const live = { startAt: fromNow(-1), endAt: fromNow(1) }
  it.each([
    ['còn chỗ', {}, 'open'],
    ['không giới hạn chỗ nhưng vẫn cần giữ chỗ', { capacity: null }, 'open'],
    ['đủ người', { registeredCount: 40 }, 'full'],
    ['khỏi giữ chỗ', { capacity: null, needsSeat: false }, 'walk_in'],
    ['chưa mở giữ chỗ', { registrationOpensAt: fromNow(2) }, 'not_open'],
    ['hết hạn giữ chỗ', { registrationClosesAt: fromNow(-2) }, 'closed'],
    ['không nhận khách', { allowGuestRegistration: false }, 'members_only'],
    ['đang diễn ra', live, 'live'],
    ['đang diễn ra mà hết hạn giữ chỗ', { ...live, registrationClosesAt: fromNow(-2) }, 'live'],
    ['đang họp online, còn nhận giữ chỗ', { ...live, isOnline: true }, 'open'],
    ['đang họp online, hết chỗ', { ...live, isOnline: true, registeredCount: 40 }, 'live'],
    ['đang hoãn, kể cả khi ngày cũ đã qua', { isPostponed: true, endAt: fromNow(-1) }, 'postponed'],
    ['đã hủy', { status: 'CANCELLED' }, 'cancelled'],
    ['đã kết thúc', { status: 'ENDED' }, 'past'],
    ['qua giờ mà trạng thái chưa kịp đổi', { endAt: fromNow(-1) }, 'past'],
  ] as const)('%s', (_, overrides, state) => {
    expect(guestState(event(overrides))).toBe(state)
  })

  it('nhãn: số chỗ còn, hoặc vì sao chưa giữ chỗ được', () => {
    expect(seatChip(event())?.label).toBe('Còn 12 chỗ')
    expect(seatChip(event({ registeredCount: 40 }))?.label).toBe('Hết chỗ')
    expect(seatChip(event({ capacity: null }))).toBeNull()
    expect(seatChip(event({ registrationClosesAt: fromNow(-2) }))?.label).toBe('Hết hạn giữ chỗ')
    expect(seatChip(event({ isPostponed: true }))?.label).toBe('Đang hoãn')
    expect(seatChip(event({ allowGuestRegistration: false }))?.label).toBe('Dành cho thành viên')
  })
})

describe('cancellationOpen', () => {
  it('chỉ cho hủy khi REGISTERED, sự kiện PUBLISHED, chưa diễn ra và còn trong hạn hủy', () => {
    expect(cancellationOpen(registration({}))).toBe(true)
    expect(cancellationOpen(registration({ status: 'CANCELLED' }))).toBe(false)
    expect(cancellationOpen(registration({ eventStatus: 'ENDED' }))).toBe(false)
    expect(cancellationOpen(registration({ eventStatus: 'CANCELLED' }))).toBe(false)
    expect(cancellationOpen(registration({ endAt: fromNow(-1) }))).toBe(false)
    expect(cancellationOpen(registration({ registrationClosesAt: fromNow(-1) }))).toBe(false)
    expect(cancellationOpen(registration({ registrationClosesAt: fromNow(2) }))).toBe(true)
    expect(cancellationOpen(registration({ present: true }))).toBe(false)
    // Đang hoãn thì giờ cũ, hạn cũ không còn nghĩa.
    expect(cancellationOpen(registration({ endAt: fromNow(-1), registrationClosesAt: fromNow(-2), postponedAt: fromNow(-3) }))).toBe(true)
  })
})
