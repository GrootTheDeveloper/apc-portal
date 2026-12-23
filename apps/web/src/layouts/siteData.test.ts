import { describe, expect, it } from 'vitest'

import { daysUntil } from '../lib/vnTime'
import { timeLeft } from './siteData'

describe('timeLeft', () => {
  // 23:30 ngày 22/12 giờ Việt Nam.
  const now = new Date('2026-12-22T16:30:00Z')

  it('counts days on the Vietnamese calendar', () => {
    expect(timeLeft('2026-12-31T16:59:00Z', now)).toBe('còn 9 ngày')
    // Chỉ còn một tiếng nhưng đã sang ngày 23/12.
    expect(timeLeft('2026-12-22T17:30:00Z', now)).toBe('còn 1 ngày')
  })

  it('says so when the round closes today', () => {
    expect(timeLeft('2026-12-22T16:59:00Z', now)).toBe('hôm nay là hạn cuối')
  })

  it('goes negative once the day has passed', () => {
    expect(daysUntil('2026-12-21T10:00:00Z', now)).toBe(-1)
  })
})
