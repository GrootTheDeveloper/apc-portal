import { randomUUID } from 'node:crypto'

import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'

import { buildApp } from '../../app.js'
import { loadConfig } from '../../config.js'
import { db } from '../../db/client.js'
import { createSession, hashToken, SESSION_COOKIE, SESSION_IDLE_MS } from './session.js'

/** Trang bảo mật: các máy đang đăng nhập và khối xác minh 2 bước của chính mình (AUTH-08). */
const tag = randomUUID().slice(0, 8)
const config = loadConfig({ NODE_ENV: 'test' })
const app = buildApp(config)
const userIds: string[] = []
let me = ''
let other = ''

const make = async (key: string) => {
  const { id } = await db.user.create({
    data: { username: `may-${key}-${tag}`, email: `may-${key}-${tag}@test.local`, passwordHash: 'khong-dung', fullName: key, status: 'ACTIVE', mustChangePassword: false },
  })
  userIds.push(id)
  return id
}
const signIn = async (userId: string, userAgent: string) => {
  const { token } = await createSession(userId, { ipAddress: '10.1.2.3', userAgent })
  return { token, id: (await db.session.findUniqueOrThrow({ where: { tokenHash: hashToken(token) } })).id }
}
const call = (method: 'GET' | 'POST', url: string, token?: string) =>
  app.inject({ method, url, headers: { origin: config.WEB_URL }, ...(token ? { cookies: { [SESSION_COOKIE]: token } } : {}) })
const isLive = async (id: string) => (await db.session.findUniqueOrThrow({ where: { id } })).revokedAt === null

beforeAll(async () => {
  me = await make('a')
  other = await make('b')
  await app.ready()
})
beforeEach(async () => {
  await db.session.deleteMany({ where: { userId: { in: userIds } } })
  await db.auditLog.deleteMany({ where: { actorId: { in: userIds } } })
})
afterAll(async () => {
  await db.session.deleteMany({ where: { userId: { in: userIds } } })
  await db.auditLog.deleteMany({ where: { actorId: { in: userIds } } })
  await db.twoFactorRecoveryCode.deleteMany({ where: { userId: { in: userIds } } })
  await db.user.deleteMany({ where: { id: { in: userIds } } })
  await app.close()
  await db.$disconnect()
})

it('thẻ cũ của người trước gửi lệnh khi người khác vừa đăng nhập trên cùng máy: 401, không làm dưới tên người mới', async () => {
  const { token } = await signIn(other, 'Cùng máy')
  const send = (sender: string) => app.inject({ url: '/portal/me/profile', headers: { 'x-sent-by': sender }, cookies: { [SESSION_COOKIE]: token } })
  expect((await send(me)).statusCode).toBe(401)
  expect((await send(other)).statusCode).toBe(200)
})

describe('GET /auth/sessions', () => {
  it('chỉ kể máy còn đăng nhập của mình, máy này đứng đầu, không lộ IP hay token', async () => {
    const here = await signIn(me, 'Trình duyệt A')
    const phone = await signIn(me, 'Trình duyệt B')
    const stale = await signIn(me, 'Cũ')
    await db.session.update({ where: { id: stale.id }, data: { lastActiveAt: new Date(Date.now() - SESSION_IDLE_MS - 60_000) } })
    await signIn(other, 'Của người khác')

    const response = await call('GET', '/auth/sessions', here.token)
    expect(response.statusCode).toBe(200)
    expect(response.json()).toEqual({
      items: [
        { id: here.id, userAgent: 'Trình duyệt A', lastActiveAt: expect.any(String), current: true },
        { id: phone.id, userAgent: 'Trình duyệt B', lastActiveAt: expect.any(String), current: false },
      ],
    })
  })

  it('chưa đăng nhập thì 401; phiên còn thiếu bước nhập mã thì 403', async () => {
    expect((await call('GET', '/auth/sessions')).statusCode).toBe(401)
    const half = await signIn(me, 'A')
    await db.user.update({ where: { id: me }, data: { totpEnabledAt: new Date() } })
    await db.session.update({ where: { id: half.id }, data: { twoFactorVerified: false } })
    for (const [method, url] of [['GET', '/auth/sessions'], ['POST', '/auth/sessions/revoke-others'], ['GET', '/auth/two-factor/status']] as const) {
      expect((await call(method, url, half.token)).statusCode, url).toBe(403)
    }
    await db.user.update({ where: { id: me }, data: { totpEnabledAt: null } })
  })
})

describe('đăng xuất máy khác', () => {
  it('đăng xuất một máy của mình, có nhật ký; bấm lần nữa thì 404', async () => {
    const [here, phone] = [await signIn(me, 'A'), await signIn(me, 'B')]
    expect((await call('POST', `/auth/sessions/${phone.id}/revoke`, here.token)).json()).toEqual({ revoked: 1 })
    expect((await call('GET', '/auth/me', phone.token)).statusCode).toBe(401)
    expect(await db.auditLog.count({ where: { actorId: me, action: 'auth.logout' } })).toBe(1)
    expect((await call('POST', `/auth/sessions/${phone.id}/revoke`, here.token)).statusCode).toBe(404)
  })

  it('máy của người khác và máy đang dùng đều là 404, không ai bị đăng xuất', async () => {
    const [here, theirs] = [await signIn(me, 'A'), await signIn(other, 'B')]
    for (const { id } of [here, theirs]) expect((await call('POST', `/auth/sessions/${id}/revoke`, here.token)).statusCode).toBe(404)
    expect([await isLive(here.id), await isLive(theirs.id)]).toEqual([true, true])
  })

  it('đăng xuất mọi máy khác thì giữ máy này và máy của người khác; chưa đăng nhập thì 401', async () => {
    const [here, second, third, theirs] = [await signIn(me, 'A'), await signIn(me, 'B'), await signIn(me, 'C'), await signIn(other, 'D')]
    expect((await call('POST', '/auth/sessions/revoke-others')).statusCode).toBe(401)
    expect((await call('POST', '/auth/sessions/revoke-others', here.token)).json()).toEqual({ revoked: 2 })
    expect(await Promise.all([here, second, third, theirs].map(({ id }) => isLive(id)))).toEqual([true, false, false, true])
  })
})

describe('GET /auth/two-factor/status', () => {
  it('trả ngày bật và số mã dự phòng chưa dùng; chưa đăng nhập thì 401', async () => {
    const here = await signIn(me, 'A')
    expect((await call('GET', '/auth/two-factor/status', here.token)).json()).toEqual({ enabledAt: null, unusedRecoveryCodes: 0 })
    const enabledAt = new Date()
    await db.user.update({ where: { id: me }, data: { totpEnabledAt: enabledAt } })
    await db.twoFactorRecoveryCode.createMany({ data: [null, null, new Date()].map((usedAt) => ({ userId: me, codeHash: randomUUID(), usedAt })) })
    expect((await call('GET', '/auth/two-factor/status', here.token)).json()).toEqual({ enabledAt: enabledAt.toISOString(), unusedRecoveryCodes: 2 })
    expect((await call('GET', '/auth/two-factor/status')).statusCode).toBe(401)
  })
})
