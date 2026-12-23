import { randomUUID } from 'node:crypto'

import type { FastifyBaseLogger } from 'fastify'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'

import { buildApp } from '../../app.js'
import { type AppConfig, loadConfig } from '../../config.js'
import { db } from '../../db/client.js'
import type { AccountStatus } from '../../db/generated/client.js'
import { hashPassword } from '../../lib/password.js'
import { createSession, SESSION_COOKIE } from '../auth/session.js'
import { isSampleAddress, type OutgoingEmail, processEmailQueue } from '../email/service.js'
import { INVITE_MS } from './invite.js'

const config: AppConfig = { ...loadConfig({ NODE_ENV: 'test' }), SMTP_FROM: 'APC <no-reply@apc.local>' }
const app = buildApp(config)
const appWithoutEmail = buildApp({ ...config, SMTP_FROM: '' })
const tag = randomUUID().slice(0, 8)
const NEW_PASSWORD = 'con mèo thích ngủ trưa'
const ids: string[] = []
let passwordHash: string
let board: string
let member: string

async function createUser(name: string, status: AccountStatus = 'PENDING_ACTIVATION') {
  const user = await db.user.create({
    data: { username: `${name}-${tag}`, email: `${name}-${tag}@test.local`, passwordHash, fullName: `Lê ${name}`, status, mustChangePassword: status !== 'ACTIVE', isTemporaryPassword: status !== 'ACTIVE' },
  })
  ids.push(user.id)
  return user
}

async function signIn(userId: string) {
  const { token } = await createSession(userId, { ipAddress: '10.0.0.1', userAgent: undefined })
  await db.session.updateMany({ where: { userId }, data: { twoFactorVerified: true } })
  return `${SESSION_COOKIE}=${token}`
}

const post = (url: string, payload: object, cookie?: string, to = app) =>
  to.inject({ method: 'POST', url, payload, headers: { origin: config.WEB_URL, ...(cookie ? { cookie } : {}) } })
const invite = (list: string[], cookie = board, to = app) => post('/admin/accounts/invitations', { ids: list }, cookie, to)
const mailOf = (recipient: string) => db.notificationDelivery.findMany({ where: { recipient, type: 'ACCOUNT_INVITE' }, orderBy: { createdAt: 'asc' } })

/** Gửi thư đang chờ bằng máy gửi giả, trả mã trong link. */
async function tokenFor(recipient: string) {
  let found: OutgoingEmail | undefined
  const mailer = { from: config.SMTP_FROM, send: async (email: OutgoingEmail) => ((found = email), {}) }
  await processEmailQueue(mailer, { error: vi.fn() } as unknown as FastifyBaseLogger, async () => null, (await mailOf(recipient)).map(({ id }) => id))
  expect(found!.text).toContain('&invite=1')
  return /#token=([^&\s]+)/.exec(found!.text)![1]!
}

beforeAll(async () => {
  passwordHash = await hashPassword('mat-khau-tam-du-15-ky-tu')
  const [boss, plain] = [await createUser('sep', 'ACTIVE'), await createUser('thuong', 'ACTIVE')]
  await db.user.update({ where: { id: boss.id }, data: { totpEnabledAt: new Date() } })
  await db.userRole.create({ data: { userId: boss.id, role: 'BOARD', status: 'ACTIVE', startsAt: new Date(Date.now() - 1000), reason: 'test' } })
  ;[board, member] = [await signIn(boss.id), await signIn(plain.id)]
})

afterAll(async () => {
  await db.notificationDelivery.deleteMany({ where: { recipient: { endsWith: `-${tag}@test.local` } } })
  await db.session.deleteMany({ where: { userId: { in: ids } } })
  await db.userRole.deleteMany({ where: { userId: { in: ids } } })
  await db.user.deleteMany({ where: { id: { in: ids } } })
  await Promise.all([app.close(), appWithoutEmail.close()])
})

describe('gửi thư mời vào Portal', () => {
  it('khách 401, thành viên 403, máy chủ chưa gửi được email 404, danh sách trống 422', async () => {
    expect((await post('/admin/accounts/invitations', { ids: ['a'] })).statusCode).toBe(401)
    expect((await invite(['a'], member)).statusCode).toBe(403)
    expect((await invite(['a'], board, appWithoutEmail)).statusCode).toBe(404)
    expect((await invite([])).statusCode).toBe(422)
  })

  it('chỉ gửi cho người chưa vào lần nào, bỏ qua người đang dùng, bị khóa và người giữ vai quản trị', async () => {
    const [fresh, using, locked, privileged] = [await createUser('moi'), await createUser('dang-dung', 'ACTIVE'), await createUser('khoa', 'LOCKED'), await createUser('quan-tri')]
    await db.userRole.create({ data: { userId: privileged.id, role: 'TECH_ADMIN', status: 'PENDING', startsAt: new Date(), reason: 'test' } })
    const response = await invite([fresh.id, fresh.id, using.id, locked.id, privileged.id])
    expect(response.statusCode).toBe(200)
    expect(response.json()).toEqual({ sent: 1 })
    expect(await mailOf(fresh.email)).toHaveLength(1)
    const { expiresAt } = await db.passwordLink.findUniqueOrThrow({ where: { userId: fresh.id } })
    expect(Math.abs(expiresAt.getTime() - Date.now() - INVITE_MS)).toBeLessThan(60_000)
  })

  it('đặt mật khẩu từ thư thì tài khoản được kích hoạt và đăng nhập được, không có thư báo đổi; link dùng một lần', async () => {
    const user = await createUser('dat')
    await invite([user.id])
    const token = await tokenFor(user.email)
    const use = () => post('/auth/password-link/use', { token, newPassword: NEW_PASSWORD, confirmPassword: NEW_PASSWORD })
    expect((await post('/auth/password-link/check', { token })).statusCode).toBeLessThan(300)
    expect((await use()).statusCode).toBeLessThan(300)
    expect(await db.user.findUniqueOrThrow({ where: { id: user.id } })).toMatchObject({ status: 'ACTIVE', mustChangePassword: false, isTemporaryPassword: false })
    expect((await post('/auth/login', { username: user.email, password: NEW_PASSWORD })).statusCode).toBe(200)
    expect(await db.notificationDelivery.count({ where: { recipient: user.email, type: 'PASSWORD_CHANGED' } })).toBe(0)
    expect((await use()).statusCode).toBe(409)
  })

  it('gửi lại thì link trước hết hiệu lực', async () => {
    const user = await createUser('gui-lai')
    await invite([user.id])
    const old = await tokenFor(user.email)
    await invite([user.id])
    expect((await post('/auth/password-link/check', { token: old })).statusCode).toBe(409)
  })
})

it('địa chỉ ví dụ không được gửi ra ngoài', () => {
  expect(['a@example.com', 'a@x.example.org', 'a@test.local'].every(isSampleAddress)).toBe(true)
  expect(['a@st.umt.edu.vn', 'a@gmail.com', 'a@myexample.com'].some(isSampleAddress)).toBe(false)
})
