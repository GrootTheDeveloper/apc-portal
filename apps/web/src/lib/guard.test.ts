import { describe, expect, it } from 'vitest'

import { ADMIN_ROLES, guardRedirect, type Me, ownersText, type RoleGrant, whoText } from './auth'

const person = (overrides: Partial<Me> = {}, roles: RoleGrant[] = []): Me => ({
  id: 'u',
  username: 'u',
  fullName: 'Người dùng',
  status: 'ACTIVE',
  departmentId: null,
  roles: [{ role: 'MEMBER', departmentId: null }, ...roles],
  mustChangePassword: false,
  twoFactor: null,
  ...overrides,
})

describe('guardRedirect — thứ tự kiểm tra Sitemap §11.1', () => {
  it('sends a signed-out visitor to login', () => {
    expect(guardRedirect(null)).toEqual({ action: 'login' })
    expect(guardRedirect(null, { gate: 'activation' })).toEqual({ action: 'login' })
  })

  it('sends a pending or temporary-password account to /account/activate before anything else', () => {
    const pending = person({ status: 'PENDING_ACTIVATION', mustChangePassword: true, twoFactor: 'setup' })
    expect(guardRedirect(pending, { roles: ADMIN_ROLES })).toEqual({ action: 'redirect', to: '/account/activate' })
    expect(guardRedirect(person({ mustChangePassword: true }))).toEqual({ action: 'redirect', to: '/account/activate' })
    // Chính trang kích hoạt thì cho qua.
    expect(guardRedirect(pending, { gate: 'activation' })).toEqual({ action: 'allow' })
  })

  it('then routes privileged accounts to two-factor setup or verification', () => {
    const board = (twoFactor: Me['twoFactor']) => person({ twoFactor }, [{ role: 'BOARD', departmentId: null }])
    expect(guardRedirect(board('regenerate'))).toEqual({ action: 'redirect', to: '/account/recovery-codes' })
    expect(guardRedirect(board('setup'), { roles: ADMIN_ROLES })).toEqual({ action: 'redirect', to: '/account/setup-two-factor' })
    expect(guardRedirect(board('verify'), { roles: ADMIN_ROLES })).toEqual({ action: 'redirect', to: '/account/two-factor' })
    expect(guardRedirect(board('setup'), { gate: 'two-factor' })).toEqual({ action: 'allow' })
    expect(guardRedirect(board(null), { roles: ADMIN_ROLES })).toEqual({ action: 'allow' })
  })

  it('then checks the role: a member opening /admin gets 403', () => {
    expect(guardRedirect(person(), { roles: ADMIN_ROLES })).toEqual({ action: 'forbidden' })
    expect(guardRedirect(person())).toEqual({ action: 'allow' })
    expect(guardRedirect(person({}, [{ role: 'DEPARTMENT_MANAGER', departmentId: 'a' }]), { roles: ADMIN_ROLES })).toEqual({ action: 'allow' })
  })
})

describe('màn không vào được', () => {
  it('nói trang của ai theo đúng các vai mở được', () => {
    expect(ownersText(['BOARD'])).toBe('Ban Chủ nhiệm')
    expect(ownersText(['DEPARTMENT_MANAGER', 'BOARD'])).toBe('Ban Chủ nhiệm và trưởng ban')
    expect(ownersText(ADMIN_ROLES)).toBe('Ban Chủ nhiệm, trưởng ban và người phụ trách kỹ thuật')
  })

  it('nói bạn đang là ai, tên ban luôn có một chữ Ban', () => {
    expect(whoText(null)).toBeUndefined()
    expect(whoText(person())).toBe('Bạn đang là thành viên CLB.')
    for (const departmentName of ['Chuyên môn', 'Ban Chuyên môn']) {
      expect(whoText(person({ departmentName }))).toBe('Bạn đang là thành viên Ban Chuyên môn.')
      expect(whoText(person({ departmentName }, [{ role: 'DEPARTMENT_MANAGER', departmentId: 'a' }]))).toBe('Bạn đang là trưởng ban Chuyên môn.')
    }
    expect(whoText(person({}, [{ role: 'TECH_ADMIN', departmentId: null }]))).toBe('Bạn đang là người phụ trách kỹ thuật.')
  })
})
