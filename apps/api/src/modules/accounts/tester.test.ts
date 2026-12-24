import { randomUUID } from 'node:crypto'

import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { passTwoFactor } from '../../../test/twoFactor.js'
import { buildApp } from '../../app.js'
import { loadConfig } from '../../config.js'
import { db } from '../../db/client.js'
import { loadAuthUser } from '../auth/service.js'
import { createSession, SESSION_COOKIE } from '../auth/session.js'

// Vai Tester: xem và thử mọi trang quản trị, không phải chức danh, không đổi được tài khoản và dữ liệu cá nhân của người khác.
const config = loadConfig({ NODE_ENV: 'test' })
const app = buildApp(config)
const tag = randomUUID().slice(0, 8)
const users: Record<string, { id: string }> = {}
const tokens: Record<string, string> = {}

const call = (as: string, method: 'GET' | 'POST' | 'PATCH' | 'PUT', url: string, payload?: object) =>
  app.inject({ method, url, cookies: { [SESSION_COOKIE]: tokens[as]! }, headers: { origin: config.WEB_URL }, ...(payload && { payload }) })
const signIn = async (name: string) => {
  const { token } = await createSession(users[name]!.id, { ipAddress: '127.0.0.1', userAgent: 'test' })
  tokens[name] = name === 'board' ? await passTwoFactor(token) : token
}

beforeAll(async () => {
  await app.ready()
  const department = await db.department.create({ data: { name: `Ban thử ${tag}`, code: `thu-${tag}` } })
  for (const name of ['board', 'tester', 'member']) {
    users[name] = await db.user.create({
      data: { username: `${name}-${tag}`, email: `${name}-${tag}@test.local`, passwordHash: 'x', fullName: `Người ${name} ${tag}`, status: 'ACTIVE', mustChangePassword: false, departmentId: department.id },
    })
  }
  await db.userRole.create({ data: { userId: users.board!.id, role: 'BOARD', status: 'ACTIVE', startsAt: new Date(Date.now() - 1000), reason: 'test' } })
  await signIn('board')
})

afterAll(async () => {
  const ids = Object.values(users).map(({ id }) => id)
  await db.auditLog.deleteMany({ where: { OR: [{ actorId: { in: ids } }, { targetId: { in: ids } }] } })
  await db.session.deleteMany({ where: { userId: { in: ids } } })
  await db.userRole.deleteMany({ where: { userId: { in: ids } } })
  await db.user.deleteMany({ where: { id: { in: ids } } })
  await db.department.deleteMany({ where: { code: `thu-${tag}` } })
  await app.close()
  await db.$disconnect()
})

describe('vai Tester', () => {
  it('Ban Chủ nhiệm giao được, có quyền ngay dù chưa bật 2 bước; thành viên không tự giao được', async () => {
    const id = users.tester!.id
    const { termEndsAt } = (await call('board', 'GET', '/admin/access-control/roles')).json<{ termEndsAt: string | null }>()
    const body = { role: 'TESTER', reason: 'Thử web', expiresAt: new Date(Math.min(Date.now() + 86_400_000, termEndsAt ? Date.parse(termEndsAt) : Infinity)).toISOString() }
    await signIn('member')
    expect((await call('member', 'POST', `/admin/accounts/${id}/roles`, body)).statusCode).toBe(403)
    if (termEndsAt) {
      expect((await call('board', 'POST', `/admin/accounts/${id}/roles`, body)).json()).toMatchObject({ kind: 'role', status: 'ACTIVE' })
      expect((await call('board', 'POST', `/admin/accounts/${id}/roles`, body)).statusCode).toBe(409)
    } else await db.userRole.create({ data: { userId: id, role: 'TESTER', status: 'ACTIVE', startsAt: new Date(Date.now() - 1000), reason: 'test' } })
    const tester = (await loadAuthUser(id, { twoFactorVerified: false }))!
    expect(tester).toMatchObject({ tester: true, roles: [{ role: 'MEMBER' }, { role: 'BOARD' }, { role: 'TECH_ADMIN' }] })
    expect(tester.pendingTwoFactor).toBeUndefined()
    // Giữ thêm vai thật thì vai thật vẫn đòi 2 bước.
    const { id: board } = await db.userRole.create({ data: { userId: id, role: 'BOARD', status: 'ACTIVE', startsAt: new Date(Date.now() - 1000), reason: 'test' } })
    expect(await loadAuthUser(id, { twoFactorVerified: false })).toMatchObject({ pendingTwoFactor: true })
    await db.userRole.delete({ where: { id: board } })
  })

  it('xem được mọi khu quản trị, thử được việc nghiệp vụ, nhật ký ghi đúng là Tester', async () => {
    await signIn('tester')
    for (const url of [`/admin/members/${users.member!.id}`, '/admin/events', '/admin/accounts', '/admin/access-control/roles', '/admin/audit-logs', '/admin/ledger', '/admin/today', '/admin/members/counts']) {
      // Nhật ký cần thêm khoảng ngày nên trả 422, miễn là không bị chặn quyền.
      expect([200, 422], url).toContain((await call('tester', 'GET', url)).statusCode)
    }
    const saved = await call('tester', 'POST', '/admin/content/posts', { title: `Bài thử ${tag}`, postType: 'NEWS' })
    expect(saved.statusCode).not.toBe(403)
  })

  it('không đổi được tài khoản, vai trò, hồ sơ và dữ liệu cá nhân của người khác', async () => {
    const id = users.member!.id
    for (const [method, url] of [
      ['POST', `/admin/accounts/${id}/roles`],
      ['POST', `/admin/accounts/${id}/reset-password`],
      ['POST', `/admin/accounts/${id}/lock`],
      ['POST', '/admin/accounts/revoke-all-sessions'],
      ['PATCH', `/admin/members/${id}`],
      ['POST', `/admin/members/${id}/status`],
      ['POST', '/admin/members/import/commit'],
      ['POST', '/admin/data-requests/khong-co/anonymize'],
      ['POST', '/admin/years/2026/rollover'],
    ] as const) {
      const refused = await call('tester', method, url, {})
      expect(refused.statusCode, url).toBe(403)
      expect(refused.json().message).toContain('Vai Tester')
    }
    expect((await call('tester', 'POST', '/admin/members/search', {})).statusCode).not.toBe(403)
    expect(await db.auditLog.findFirst({ where: { actorId: users.tester!.id, action: 'auth.denied' } })).toMatchObject({ actorRole: 'TESTER' })
  })

  it('không thành chức danh: hồ sơ, danh bạ, danh sách thành viên đều vẫn là thành viên; trang Phân quyền thì thấy', async () => {
    const id = users.tester!.id
    expect((await call('tester', 'GET', '/auth/me')).json()).toMatchObject({ tester: true })
    expect((await call('tester', 'GET', '/portal/me/profile')).json().roles.map((row: { role: string }) => row.role)).toEqual(['MEMBER'])
    expect((await call('member', 'GET', `/portal/members/${id}`)).json().roles.map((row: { role: string }) => row.role)).toEqual(['MEMBER'])
    expect((await call('board', 'GET', `/admin/members/${id}`)).json().organization.roles.map((row: { role: string }) => row.role)).toEqual(['MEMBER'])
    expect((await db.user.count({ where: { id, roles: { some: { role: { in: ['BOARD', 'DEPARTMENT_MANAGER', 'TECH_ADMIN'] } } } } }))).toBe(0)
    const { holders } = (await call('board', 'GET', '/admin/access-control/roles')).json<{ holders: { userId: string; role: string }[] }>()
    expect(holders.filter((row) => row.userId === id).map((row) => row.role)).toEqual(['TESTER'])
  })

  it('hết hạn là hết quyền', async () => {
    await db.userRole.updateMany({ where: { userId: users.tester!.id }, data: { expiresAt: new Date(Date.now() - 1000) } })
    expect((await call('tester', 'GET', `/admin/members/${users.member!.id}`)).statusCode).toBe(403)
  })
})
