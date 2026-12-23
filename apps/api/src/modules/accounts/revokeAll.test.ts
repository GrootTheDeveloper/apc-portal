import { randomUUID } from 'node:crypto'

import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { buildApp } from '../../app.js'
import { loadConfig } from '../../config.js'
import { db } from '../../db/client.js'
import { createSession, findActiveSession } from '../auth/session.js'
import type { AuthUser } from '../auth/rbac.js'

// Thu hồi phiên của MỌI người trong database nên tệp này chạy riêng ở lượt cuối (vitest.config.ts).
const config = loadConfig({ NODE_ENV: 'test' })
const app = buildApp(config)
const tag = randomUUID().slice(0, 8)
const users = {} as Record<'board' | 'tech' | 'member', AuthUser>

app.addHook('onRequest', async (request) => {
  const key = request.headers['x-test-user'] as keyof typeof users | undefined
  request.user = key ? users[key] : null
})

const revoke = (user: keyof typeof users | null, payload: object = {}) =>
  app.inject({ method: 'POST', url: '/admin/accounts/revoke-all-sessions', payload, headers: { origin: config.WEB_URL, ...(user ? { 'x-test-user': user } : {}) } })

beforeAll(async () => {
  for (const key of ['board', 'tech', 'member'] as const) {
    const { id } = await db.user.create({
      data: { username: `thu-hoi-${key}-${tag}`, email: `thu-hoi-${key}-${tag}@test.local`, passwordHash: 'khong-dung', fullName: key, status: 'ACTIVE' },
    })
    const roles: AuthUser['roles'] = [{ role: 'MEMBER', departmentId: null }]
    if (key === 'board') roles.push({ role: 'BOARD', departmentId: null })
    if (key === 'tech') roles.push({ role: 'TECH_ADMIN', departmentId: null })
    users[key] = { id, departmentId: null, roles }
  }
  await app.ready()
})

afterAll(async () => {
  await app.close()
  const ids = Object.values(users).map((user) => user.id)
  await db.auditLog.deleteMany({ where: { actorId: { in: ids } } })
  await db.session.deleteMany({ where: { userId: { in: ids } } })
  await db.user.deleteMany({ where: { id: { in: ids } } })
})

describe('POST /admin/accounts/revoke-all-sessions', () => {
  it('chưa đăng nhập 401, thành viên 403, và không phiên nào bị đụng tới', async () => {
    const { token } = await createSession(users.member.id, { ipAddress: '127.0.0.1', userAgent: 'test' })
    expect((await revoke(null)).statusCode).toBe(401)
    expect((await revoke('member')).statusCode).toBe(403)
    expect(await findActiveSession(token)).not.toBeNull()
  })

  it('người giữ quyền kỹ thuật đăng xuất được cả CLB, gồm cả người bấm, và có nhật ký', async () => {
    const tokens = await Promise.all(
      [users.member.id, users.member.id, users.tech.id].map(async (id) => (await createSession(id, { ipAddress: '127.0.0.1', userAgent: 'test' })).token),
    )
    await db.passwordLink.create({ data: { userId: users.member.id, expiresAt: new Date(Date.now() + 3_600_000) } })
    const response = await revoke('tech', { reason: 'Nghi lộ máy' })
    expect(response.statusCode).toBe(200)
    expect(response.json().users).toBeGreaterThanOrEqual(2)
    expect(response.json().sessions).toBeGreaterThanOrEqual(3)
    for (const token of tokens) expect(await findActiveSession(token)).toBeNull()
    // Link đặt lại mật khẩu đang chờ cũng là một đường vào.
    expect(await db.passwordLink.count({ where: { userId: users.member.id } })).toBe(0)
    const log = await db.auditLog.findFirst({ where: { actorId: users.tech.id, action: 'account.revoke_session', targetType: 'SESSION' } })
    expect(log).toMatchObject({ category: 'SECURITY', result: 'SUCCESS', reason: 'Nghi lộ máy', metadata: response.json() })
  })

  it('Ban Chủ nhiệm cũng làm được, không còn phiên nào thì báo 0', async () => {
    const response = await revoke('board')
    expect(response.statusCode).toBe(200)
    expect(response.json()).toEqual({ users: 0, sessions: 0 })
  })
})
