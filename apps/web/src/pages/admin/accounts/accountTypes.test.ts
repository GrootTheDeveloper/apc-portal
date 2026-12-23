import { expect, it } from 'vitest'

import { type AccountRow, accountState, expiryFor, lastSeen, matchesAccount, roleTitle, sortAccounts, vnDate } from './accountTypes'

const account = (fullName: string, rest: Partial<AccountRow> = {}): AccountRow => ({
  id: fullName, username: 'ten.dang.nhap', fullName, status: 'ACTIVE', updatedAt: '', twoFactorEnabled: false, lastSeenAt: null, ...rest,
})

it('xếp bạn cần giúp lên đầu, rồi theo vai và ghế, người đã ngừng ở cuối', () => {
  const role = (role: 'BOARD' | 'DEPARTMENT_MANAGER' | 'TECH_ADMIN', position: 'CHAIR' | 'VICE_STANDING' | null = null) => [{ role, position, status: 'ACTIVE' as const, department: null, expiresAt: null }]
  const rows = [
    account('Đã ngừng', { status: 'INACTIVE', roles: role('BOARD') }),
    account('Thành viên B'),
    account('Thành viên A'),
    account('Trưởng ban', { roles: role('DEPARTMENT_MANAGER') }),
    account('Phó', { roles: role('BOARD', 'VICE_STANDING') }),
    account('Chủ nhiệm', { roles: role('BOARD', 'CHAIR') }),
    account('Bị khóa', { status: 'LOCKED' }),
    account('Vừa cấp lại', { mustChangePassword: true }),
  ]
  expect(sortAccounts(rows).map((row) => row.fullName)).toEqual(['Vừa cấp lại', 'Bị khóa', 'Chủ nhiệm', 'Phó', 'Trưởng ban', 'Thành viên A', 'Thành viên B', 'Đã ngừng'])
})

it('tìm không cần gõ dấu, tìm được theo email', () => {
  const row = account('Đào Khánh Vân', { email: 'van.dao@example.com' })
  expect(['dao khanh', 'VÂN', 'van.dao@', ' vân '].map((query) => matchesAccount(row, query))).toEqual([true, true, true, true])
  expect(matchesAccount(row, 'minh')).toBe(false)
})

it('tình trạng tài khoản', () => {
  expect(accountState({ status: 'ACTIVE', mustChangePassword: true })).toBe('waiting')
  expect(accountState({ status: 'LOCKED', mustChangePassword: true })).toBe('locked')
  expect(accountState({ status: 'ACTIVE' })).toBe('using')
})

it('lần đăng nhập gần nhất theo ngày Việt Nam', () => {
  const now = new Date('2026-12-22T18:00:00Z') // 01:00 ngày 23/12 ở Việt Nam
  expect(lastSeen('2026-12-22T17:30:00Z', now)).toBe('Hôm nay 00:30')
  expect(lastSeen('2026-12-22T14:15:00Z', now)).toBe('Hôm qua 21:15')
  expect(lastSeen('2026-12-10T13:14:00Z', now)).toBe('10/12 lúc 20:14')
  expect(lastSeen('2025-12-10T13:14:00Z', now)).toBe('10/12/2025 lúc 20:14')
})

it('hạn là hết ngày Việt Nam, không vượt ngày hết nhiệm kỳ', () => {
  expect(expiryFor('2027-05-01', '2027-10-31T16:59:59.000Z')).toBe('2027-05-01T16:59:59.000Z')
  expect(expiryFor('2027-10-31', '2027-10-31T10:00:00.000Z')).toBe('2027-10-31T10:00:00.000Z')
  expect(vnDate('2027-10-31T17:00:00Z')).toBe('2027-11-01')
})

it('chức danh', () => {
  expect(roleTitle({ role: 'BOARD', position: 'CHAIR', department: null })).toBe('Chủ nhiệm')
  expect(roleTitle({ role: 'BOARD', position: null, department: null })).toBe('Ban Chủ nhiệm')
  expect(roleTitle({ role: 'DEPARTMENT_MANAGER', position: null, department: { name: 'Ban Sự kiện' } })).toBe('Trưởng ban Sự kiện')
})
