import { describe, expect, it } from 'vitest'

import type { Me } from '../../../lib/auth'
import { audienceError, initialPostValues, postChanges, postPayload, restoreDaysLeft, scopePatch } from './postTypes'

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

  it('switches to an internal post with the audience and options the API will store', () => {
    const user = (role: Me['roles'][number]['role']) => ({ roles: [{ role: 'MEMBER', departmentId: 'khac' }, { role, departmentId: role === 'BOARD' ? null : 'ban-a' }] }) as unknown as Me
    const internal = { ...values, pinned: true, ...scopePatch('INTERNAL', user('DEPARTMENT_MANAGER')) }
    expect(internal).toMatchObject({ audience: 'DEPARTMENT', audienceDepartmentId: 'ban-a', pinned: false, toFeed: false })
    expect(audienceError(internal)).toBeNull()
    expect(scopePatch('INTERNAL', user('BOARD'))).toMatchObject({ audience: 'ALL', audienceDepartmentId: null })
    expect(postChanges({ ...internal, ...scopePatch('PUBLIC', user('BOARD')) }, values)).toEqual([])
  })

  it('counts the days left to restore an archived post', () => {
    const now = new Date('2026-12-23T05:00:00Z')
    const daysAgo = (days: number) => new Date(now.getTime() - days * 86_400_000).toISOString()
    expect(restoreDaysLeft(daysAgo(4), now)).toBe(26)
    expect(restoreDaysLeft(daysAgo(31), now)).toBe(0)
    expect(restoreDaysLeft(null, now)).toBe(0)
  })
})
