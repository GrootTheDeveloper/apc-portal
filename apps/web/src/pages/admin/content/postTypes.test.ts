import { describe, expect, it } from 'vitest'

import { audienceError, initialPostValues, postChanges, postPayload, restoreDaysLeft } from './postTypes'

const values = { ...initialPostValues(), title: 'Bài', content: 'Chữ' }

describe('post editor values', () => {
  it('lists only what differs from the published version, ignoring trailing spaces', () => {
    expect(postChanges({ ...values, title: 'Bài ' }, values)).toEqual([])
    expect(postChanges({ ...values, content: 'Khác', pinned: true }, values)).toEqual([{ title: 'Nội dung' }, { title: 'Ghim đầu trang tin' }])
  })

  it('sends the audience only for internal posts', () => {
    expect(postPayload(values)).not.toHaveProperty('audienceRoles')
    expect(postPayload({ ...values, scope: 'INTERNAL', audience: 'ALL' })).toMatchObject({ audience: 'ALL', audienceRoles: [] })
    expect(audienceError({ ...values, scope: 'INTERNAL', audience: 'ROLES' })?.field).toBe('audienceRoles')
    expect(audienceError({ ...values, audience: 'ROLES' })).toBeNull()
  })

  it('counts the days left to restore an archived post', () => {
    const now = new Date('2026-12-23T05:00:00Z')
    const daysAgo = (days: number) => new Date(now.getTime() - days * 86_400_000).toISOString()
    expect(restoreDaysLeft(daysAgo(4), now)).toBe(26)
    expect(restoreDaysLeft(daysAgo(31), now)).toBe(0)
    expect(restoreDaysLeft(null, now)).toBe(0)
  })
})
