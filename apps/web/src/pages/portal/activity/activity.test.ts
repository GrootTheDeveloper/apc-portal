import { describe, expect, it } from 'vitest'

import { type ActivityItem, presentThisYear } from './activity'

const at = (startAt: string, extra: Partial<ActivityItem> = {}) =>
  ({ status: 'REGISTERED', attendanceStatus: 'PRESENT', event: { startAt }, ...extra }) as ActivityItem

describe('presentThisYear', () => {
  const now = new Date('2026-12-22T03:00:00Z')

  it('counts attended events from 00:00 on 1 September, Vietnam time', () => {
    // 17:00Z ngày 31/8 là 00:00 ngày 1/9 ở Việt Nam.
    expect(presentThisYear([at('2026-08-31T17:00:00Z')], now)).toBe(1)
    expect(presentThisYear([at('2026-08-31T16:59:00Z')], now)).toBe(0)
  })

  it('skips cancelled registrations and events the member missed', () => {
    expect(presentThisYear([at('2026-10-01T10:00:00Z', { status: 'CANCELLED' }), at('2026-10-01T10:00:00Z', { attendanceStatus: 'ABSENT' }), at('2026-10-01T10:00:00Z')], now)).toBe(1)
  })
})
