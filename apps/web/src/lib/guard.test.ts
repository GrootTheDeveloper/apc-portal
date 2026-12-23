import { describe, expect, it } from 'vitest'

import { ADMIN_ROLES, guardRedirect, type Me, ownersText, portalHome, type RoleGrant, roleTitle, whoText } from './auth'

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

  it('then checks the narrower condition: a manager without web duty gets 403', () => {
    const manager = (canPublishWeb: boolean) => person({ canPublishWeb }, [{ role: 'DEPARTMENT_MANAGER', departmentId: 'a' }])
    const page = { roles: ADMIN_ROLES, onlyFor: (user: Me) => !!user.canPublishWeb }
    expect(guardRedirect(manager(false), page)).toEqual({ action: 'forbidden' })
    expect(guardRedirect(manager(true), page)).toEqual({ action: 'allow' })
  })
})

describe('cựu thành viên', () => {
  const alumna = person({ alumni: true })
  it('chỉ mở được trang có ghi alumni, và về thẳng trang của mình', () => {
    expect(guardRedirect(alumna, { roles: ['MEMBER'] })).toEqual({ action: 'forbidden' })
    expect(guardRedirect(alumna, { roles: ['MEMBER'], alumni: true })).toEqual({ action: 'allow' })
    expect(portalHome(alumna)).toBe('/portal/alumni')
    expect(portalHome(person())).toBe('/portal/feed')
  })
  it('vẫn phải đổi mật khẩu tạm trước, và được gọi đúng tên', () => {
    expect(guardRedirect({ ...alumna, mustChangePassword: true }, { alumni: true })).toEqual({ action: 'redirect', to: '/account/activate' })
    expect(roleTitle(alumna)).toBe('Cựu thành viên')
    expect(whoText(alumna)).toContain('cựu thành viên')
  })
})

describe('màn không vào được', () => {
  it('nói trang của ai theo đúng các vai mở được', () => {
    expect(ownersText(['BOARD'])).toBe('Ban Chủ nhiệm')
    expect(ownersText(['DEPARTMENT_MANAGER', 'BOARD'])).toBe('Ban Chủ nhiệm và trưởng ban')
    expect(ownersText(ADMIN_ROLES)).toBe('Ban Chủ nhiệm, trưởng ban và người giữ quyền kỹ thuật')
  })

  it('nói bạn đang là ai, tên ban luôn có một chữ Ban', () => {
    expect(whoText(null)).toBeUndefined()
    expect(whoText(person())).toBe('Bạn đang là thành viên CLB.')
    for (const departmentName of ['Chuyên môn', 'Ban Chuyên môn']) {
      expect(whoText(person({ departmentName }))).toBe('Bạn đang là thành viên Ban Chuyên môn.')
      expect(whoText(person({ departmentName }, [{ role: 'DEPARTMENT_MANAGER', departmentId: 'a' }]))).toBe('Bạn đang là trưởng ban Chuyên môn.')
    }
    expect(whoText(person({}, [{ role: 'TECH_ADMIN', departmentId: null }]))).toBe('Bạn đang giữ quyền kỹ thuật.')
  })
})
