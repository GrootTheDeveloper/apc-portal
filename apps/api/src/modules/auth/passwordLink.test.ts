import { randomUUID } from 'node:crypto'

import type { FastifyBaseLogger } from 'fastify'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'

import { buildApp } from '../../app.js'
import { type AppConfig, canSendEmail, loadConfig } from '../../config.js'
import { db } from '../../db/client.js'
import type { AccountStatus } from '../../db/generated/client.js'
import { hashPassword } from '../../lib/password.js'
import { type Actor, lockAccount, revokeSessionsFromAdmin, unlockAccount } from '../accounts/service.js'
import { type Mailer, type OutgoingEmail, processEmailQueue } from '../email/service.js'
import { templateFor } from '../email/templates.js'
import { LINK_REPLY_MS } from './passwordLink.js'
import { issueLinkToken, LINK_MS } from './passwordLinkToken.js'
import { createSession, SESSION_COOKIE } from './session.js'

const config: AppConfig = { ...loadConfig({ NODE_ENV: 'test' }), SMTP_FROM: 'APC <no-reply@apc.local>' }
const app = buildApp(config)
const appWithoutEmail = buildApp({ ...config, SMTP_FROM: '' })
const tag = randomUUID().slice(0, 8)
const PASSWORD = 'mat-khau-cu-du-15-ky-tu'
const NEW_PASSWORD = 'con mèo thích ngủ trưa'
const ids: string[] = []
let passwordHash: string
let ipCounter = 0
const nextIp = () => `10.41.${Math.floor(++ipCounter / 250)}.${ipCounter % 250}`

async function createUser(name: string, status: AccountStatus = 'ACTIVE') {
  const user = await db.user.create({
    data: { username: `${name}-${tag}`, email: `${name}-${tag}@test.local`, passwordHash, fullName: `Lê ${name}`, status, mustChangePassword: false },
  })
  ids.push(user.id)
  return user
}

const post = (url: string, payload: object, options: { ip?: string; origin?: string; to?: typeof app } = {}) =>
  (options.to ?? app).inject({ method: 'POST', url, payload, remoteAddress: options.ip ?? nextIp(), headers: { origin: options.origin ?? config.WEB_URL } })
const ask = (email: string, ip?: string) => post('/auth/password-link', { email }, ip ? { ip } : {})
const use = (token: string, newPassword = NEW_PASSWORD) => post('/auth/password-link/use', { token, newPassword, confirmPassword: newPassword })
const check = (token: string) => post('/auth/password-link/check', { token })
const login = (username: string, password: string) => post('/auth/login', { username, password })

const linkOf = (userId: string) => db.passwordLink.findUniqueOrThrow({ where: { userId } })

/** Link mới kèm mã như trong thư, không qua giới hạn lượt. */
async function freshToken(user: { id: string; email: string }) {
  await db.passwordLink.deleteMany({ where: { userId: user.id } })
  const link = await db.passwordLink.create({ data: { userId: user.id, expiresAt: new Date(Date.now() + LINK_MS) } })
  return (await issueLinkToken(link.id, user.email))!.token
}

const grant = (userId: string, role: 'BOARD' | 'TECH_ADMIN', status: 'ACTIVE' | 'PENDING' = 'ACTIVE') =>
  db.userRole.create({ data: { userId, role, status, startsAt: new Date(Date.now() - 1000), reason: 'test' } })
const mailsOf = (recipient: string) => db.notificationDelivery.findMany({ where: { recipient, type: 'PASSWORD_LINK' }, orderBy: { createdAt: 'asc' } })

/** Chạy hàng đợi tới khi gặp thư của `recipient`; hàng đợi chung có thể còn thư khác đứng trước. */
async function deliverTo(recipient: string, failWith?: object) {
  let found: OutgoingEmail | undefined
  const mailer: Mailer = {
    from: config.SMTP_FROM,
    send: async (email) => {
      if (email.to === recipient) {
        found = email
        if (failWith) throw Object.assign(new Error('Lỗi giả lập'), failWith)
      }
      return {}
    },
  }
  const log = { error: vi.fn() } as unknown as FastifyBaseLogger
  for (let i = 0; i < 20 && !found; i++) await processEmailQueue(mailer, log)
  const url = new URL(/https?:\S+reset-password\S+/.exec(found!.text)![0])
  const values = new URLSearchParams(url.hash.slice(1))
  return { url, email: values.get('email'), token: values.get('token')! }
}

beforeAll(async () => {
  passwordHash = await hashPassword(PASSWORD)
  await Promise.all([app.ready(), appWithoutEmail.ready()])
})

afterAll(async () => {
  await db.notificationDelivery.deleteMany({ where: { recipient: { endsWith: `${tag}@test.local` } } })
  await db.auditLog.deleteMany({ where: { targetId: { in: ids } } })
  await db.session.deleteMany({ where: { userId: { in: ids } } })
  await db.userRole.deleteMany({ where: { userId: { in: ids } } })
  await db.user.deleteMany({ where: { id: { in: ids } } })
  await Promise.all([app.close(), appWithoutEmail.close()])
  await db.$disconnect()
})

describe('máy chủ có gửi được email không', () => {
  it('production cần cả tài khoản SMTP, vì tệp cấu hình mẫu điền sẵn địa chỉ gửi', () => {
    expect(canSendEmail(config)).toBe(true)
    expect(canSendEmail({ ...config, SMTP_FROM: '' })).toBe(false)
    expect(canSendEmail({ ...config, NODE_ENV: 'production' })).toBe(false)
    expect(canSendEmail({ ...config, NODE_ENV: 'production', SMTP_USER: 'apc', SMTP_PASSWORD: 'x' })).toBe(true)
  })

  it('chưa gửi được thì cả ba route trả 404 và không ghi gì', async () => {
    const user = await createUser('tat')
    const token = await freshToken(user)
    for (const [url, body] of [
      ['/auth/password-link', { email: user.email }],
      ['/auth/password-link/check', { token }],
      ['/auth/password-link/use', { token, newPassword: NEW_PASSWORD, confirmPassword: NEW_PASSWORD }],
    ] as const) {
      expect((await post(url, body, { to: appWithoutEmail })).statusCode).toBe(404)
    }
    expect(await db.notificationDelivery.count({ where: { recipient: user.email } })).toBe(0)
    expect((await login(user.email, PASSWORD)).statusCode).toBe(200)
  })
})

describe('POST /auth/password-link', () => {
  it('trả cùng một câu, cùng mốc thời gian cho mọi email; chỉ tài khoản đang hoạt động mới có thư', async () => {
    const active = await createUser('dang-dung')
    const locked = await createUser('khoa', 'LOCKED')
    const inactive = await createUser('ngung', 'INACTIVE')
    const pending = await createUser('cho', 'PENDING_ACTIVATION')
    const bodies: string[] = []
    for (const email of [active.email.toUpperCase(), locked.email, inactive.email, pending.email, `khong-co-${tag}@test.local`]) {
      const started = performance.now()
      const response = await ask(email)
      expect(performance.now() - started).toBeGreaterThanOrEqual(LINK_REPLY_MS - 5)
      expect(response.statusCode).toBe(200)
      bodies.push(response.body)
    }
    expect(new Set(bodies).size).toBe(1)

    const link = await linkOf(active.id)
    const mails = await db.notificationDelivery.findMany({
      where: { recipient: { endsWith: `${tag}@test.local` }, type: 'PASSWORD_LINK' },
      select: { recipient: true, refId: true },
    })
    expect(mails).toEqual([{ recipient: active.email, refId: link.id }])
    // Chưa gửi thư thì chưa có mã nào.
    expect(link.tokenHashes).toEqual([])
    expect(await db.passwordLink.count({ where: { userId: { in: [locked.id, inactive.id, pending.id] } } })).toBe(0)

    const logs = await db.auditLog.findMany({ where: { action: 'auth.password_link', targetId: { in: [active.id, locked.id] } }, select: { targetId: true, result: true } })
    expect(logs).toHaveLength(2)
    expect(logs).toEqual(
      expect.arrayContaining([
        { targetId: active.id, result: 'SUCCESS' },
        { targetId: locked.id, result: 'FAILURE' },
      ]),
    )
  })

  it('giữ vai cần xác minh 2 bước mà chưa bật thì không có link, câu trả lời vẫn như mọi email khác', async () => {
    const holders = [await createUser('bcn-moi'), await createUser('kt-cho-nhan')] as const
    await grant(holders[0].id, 'BOARD')
    await grant(holders[1].id, 'TECH_ADMIN', 'PENDING')
    const normal = await ask(`khong-co-3-${tag}@test.local`)
    for (const user of holders) {
      const response = await ask(user.email)
      expect([response.statusCode, response.body]).toEqual([200, normal.body])
      expect(await mailsOf(user.email)).toEqual([])
      expect(await db.passwordLink.count({ where: { userId: user.id } })).toBe(0)
      const log = await db.auditLog.findFirstOrThrow({ where: { action: 'auth.password_link', targetId: user.id } })
      expect(log).toMatchObject({ result: 'FAILURE', reason: expect.stringContaining('chưa bật') })
    }

    // Đã bật 2 bước thì được, vì đăng nhập vẫn phải nhập mã.
    await db.user.update({ where: { id: holders[0].id }, data: { totpEnabledAt: new Date(), totpSecret: 'khong-dung-toi' } })
    expect((await check(await freshToken(holders[0]))).statusCode).toBe(204)
  })

  it('xin link mới thì bỏ thư cũ chưa tới nơi, không để lại thư lỗi', async () => {
    const user = await createUser('xin-lai')
    const old = await freshToken(user)
    const { id } = await linkOf(user.id)
    for (const status of ['RETRY', 'FAILED', 'SENT'] as const) {
      await db.notificationDelivery.create({ data: { type: 'PASSWORD_LINK', recipient: user.email, refType: 'PASSWORD_LINK', refId: id, status, nextAttemptAt: new Date(Date.now() + 3_600_000) } })
    }
    await ask(user.email)
    const mails = await mailsOf(user.email)
    expect(mails.filter((mail) => mail.refId === id).map((mail) => mail.status)).toEqual(['SENT'])
    expect(mails.filter((mail) => mail.refId !== id)).toHaveLength(1)
    expect((await check(old)).statusCode).toBe(409)
  })

  it('email sai dạng 422, sai Origin 403', async () => {
    expect((await ask('khong-phai-email')).statusCode).toBe(422)
    expect((await post('/auth/password-link', { email: `a-${tag}@test.local` }, { origin: 'https://evil.example' })).statusCode).toBe(403)
  })

  it('cùng một email phải cách nhau 60 giây dù đổi địa chỉ mạng, có tài khoản hay không cũng bị chặn như nhau', async () => {
    const user = await createUser('lien-tiep')
    for (const email of [user.email, `khong-co-2-${tag}@test.local`]) {
      expect((await ask(email)).statusCode).toBe(200)
      const again = await ask(` ${email.toUpperCase()}`)
      expect(again.statusCode).toBe(429)
      expect(again.json().retryAfter).toBeLessThanOrEqual(60)
    }
    expect(await db.notificationDelivery.count({ where: { recipient: user.email } })).toBe(1)
  })

  it('tối đa 3 lần một giờ cho một email', async () => {
    const user = await createUser('ba-lan')
    vi.useFakeTimers({ toFake: ['Date'] })
    try {
      const statuses: number[] = []
      for (let i = 0; i < 4; i++) {
        statuses.push((await ask(user.email)).statusCode)
        vi.setSystemTime(Date.now() + 61_000)
      }
      expect(statuses).toEqual([200, 200, 200, 429])
      vi.setSystemTime(Date.now() + 60 * 60_000)
      expect((await ask(user.email)).statusCode).toBe(200)
    } finally {
      vi.useRealTimers()
    }
  })

  it('một địa chỉ mạng xin cho quá 10 email khác nhau trong một giờ thì bị chặn', async () => {
    const ip = nextIp()
    const statuses = await Promise.all(Array.from({ length: 11 }, async (_, i) => (await ask(`nhieu-${i}-${tag}@test.local`, ip)).statusCode))
    expect(statuses.filter((status) => status === 429)).toHaveLength(1)
  })

  it('gửi trùng cùng lúc chỉ có một thư và một link', async () => {
    const user = await createUser('cung-luc')
    const statuses = await Promise.all(Array.from({ length: 4 }, async () => (await ask(user.email)).statusCode))
    expect(statuses.sort()).toEqual([200, 429, 429, 429])
    expect(await db.notificationDelivery.count({ where: { recipient: user.email } })).toBe(1)
    expect(await db.passwordLink.count({ where: { userId: user.id } })).toBe(1)
  })
})

describe('thư mang link', () => {
  it('mã chỉ sinh lúc gửi, nằm sau dấu #; database chỉ giữ băm', async () => {
    const user = await createUser('nhan-thu')
    await ask(user.email)
    const { url, email, token } = await deliverTo(user.email)
    expect(url.search).toBe('')
    expect(email).toBe(user.email)
    expect(token).toMatch(/^\w+\.[\w-]{43}$/) // 32 byte base64url

    const stored = [
      await linkOf(user.id),
      await db.notificationDelivery.findMany({ where: { recipient: user.email } }),
      await db.auditLog.findMany({ where: { targetId: user.id } }),
    ]
    expect(JSON.stringify(stored)).not.toContain(token.split('.')[1])
    expect((await check(token)).statusCode).toBe(204)
  })

  it('máy chủ thư báo lỗi sau khi đã nhận thư: link ở cả hai lần gửi đều dùng được, dùng một link thì link kia hết', async () => {
    const user = await createUser('gui-hai-lan')
    await ask(user.email)
    const first = await deliverTo(user.email, { code: 'ECONNRESET' })
    const [mail] = await mailsOf(user.email)
    expect(mail!.status).toBe('RETRY')
    await db.notificationDelivery.update({ where: { id: mail!.id }, data: { nextAttemptAt: new Date(Date.now() - 1000) } })
    const second = await deliverTo(user.email)
    expect(second.token).not.toBe(first.token)
    expect((await check(second.token)).statusCode).toBe(204)
    expect((await use(first.token)).statusCode).toBe(204)
    expect((await use(second.token, 'một câu khác hẳn nữa')).statusCode).toBe(409)
  })

  it('dựng lại lời để xem không sinh mã mới, và không gửi link tới địa chỉ khác email đang dùng', async () => {
    const user = await createUser('xem-lai')
    const token = await freshToken(user)
    const { id } = await linkOf(user.id)
    const template = templateFor('PASSWORD_LINK')!
    expect(await template(id)).toBeNull()
    expect(await template(id, `cu-${user.email}`)).toBeNull()
    expect((await check(token)).statusCode).toBe(204)
  })
})

describe('POST /auth/password-link/use', () => {
  it('đặt mật khẩu mới: đăng xuất mọi máy, xóa bộ đếm khóa, ghi nhật ký, xếp thư báo, không cấp phiên', async () => {
    const user = await createUser('doi-xong')
    const session = await createSession(user.id, { ipAddress: '10.0.0.1', userAgent: undefined })
    await db.user.update({ where: { id: user.id }, data: { failedLoginAttempts: 3, lockoutUntil: new Date(Date.now() + 600_000) } })

    const response = await use(await freshToken(user))
    expect(response.statusCode).toBe(204)
    expect(response.cookies).toEqual([])

    expect((await app.inject({ method: 'GET', url: '/auth/me', cookies: { [SESSION_COOKIE]: session.token } })).statusCode).toBe(401)
    expect(await db.user.findUniqueOrThrow({ where: { id: user.id } })).toMatchObject({ failedLoginAttempts: 0, lockoutUntil: null, passwordChangedAt: expect.any(Date) })
    expect((await login(user.email, PASSWORD)).statusCode).toBe(401)
    expect((await login(user.email, NEW_PASSWORD)).statusCode).toBe(200)

    const log = await db.auditLog.findFirstOrThrow({ where: { action: 'auth.password_link_use', targetId: user.id } })
    expect(log).toMatchObject({ result: 'SUCCESS', metadata: { revokedSessions: 1 } })
    expect(await db.notificationDelivery.count({ where: { recipient: user.email, type: 'PASSWORD_CHANGED' } })).toBe(1)
    expect((await templateFor('PASSWORD_CHANGED')!(user.id, user.email))?.text).toContain('vừa được đặt lại lúc')
  })

  it('dùng lần hai, kể cả hai lượt cùng lúc, thì 409 và giữ mật khẩu của lượt đầu', async () => {
    const user = await createUser('hai-lan')
    const token = await freshToken(user)
    const [first, second] = await Promise.all([use(token, 'câu thứ nhất của mình'), use(token, 'câu thứ hai của mình')])
    expect([first.statusCode, second.statusCode].sort()).toEqual([204, 409])

    const third = await use(token, 'câu thứ ba của mình đây')
    expect(third.statusCode).toBe(409)
    expect(third.json().error).toBe('link_expired')
    const winner = first.statusCode === 204 ? 'câu thứ nhất của mình' : 'câu thứ hai của mình'
    expect((await login(user.email, winner)).statusCode).toBe(200)
  })

  it('quá 60 phút, mã sai, hoặc đã xin link mới thì link cũ hết hiệu lực', async () => {
    const user = await createUser('het-han')
    const old = await freshToken(user)
    expect((await use(`${old}x`)).statusCode).toBe(409)
    expect((await use('khong-co-link-nay.abc')).statusCode).toBe(409)

    await ask(user.email)
    expect((await use(old)).statusCode).toBe(409)

    const late = await freshToken(user)
    await db.passwordLink.update({ where: { userId: user.id }, data: { expiresAt: new Date(Date.now() - 1000) } })
    expect((await check(late)).statusCode).toBe(409)
    expect((await use(late)).statusCode).toBe(409)
    expect((await login(user.email, PASSWORD)).statusCode).toBe(200)
  })

  it('khóa rồi mở khóa, hoặc bị đăng xuất mọi máy, thì link cũ không sống lại', async () => {
    const user = await createUser('khoa-roi-mo')
    const board = await createUser('nguoi-khoa')
    const actor: Actor = { user: { id: board.id, departmentId: null, roles: [{ role: 'BOARD', departmentId: null }] }, ip: '10.0.0.1', headers: {} }
    const body = async () => ({ reason: 'Nghi bị lộ hộp thư', updatedAt: (await db.user.findUniqueOrThrow({ where: { id: user.id } })).updatedAt.toISOString() })

    const first = await freshToken(user)
    await lockAccount(actor, user.id, await body(), { enforcePrivilegedMinimum: false })
    await unlockAccount(actor, user.id, await body())
    expect((await use(first)).statusCode).toBe(409)

    const second = await freshToken(user)
    await revokeSessionsFromAdmin(actor, user.id, {})
    expect((await use(second)).statusCode).toBe(409)
    expect((await login(user.email, PASSWORD)).statusCode).toBe(200)
  })

  it('vừa được giao vai cần xác minh 2 bước thì link xin từ trước không dùng được', async () => {
    const user = await createUser('vua-giao-vai')
    const token = await freshToken(user)
    await grant(user.id, 'BOARD')
    expect((await check(token)).statusCode).toBe(409)
    expect((await use(token)).statusCode).toBe(409)
  })

  it('tài khoản vừa bị khóa, vừa đổi email hoặc đổi mật khẩu ở nơi khác thì link không dùng được', async () => {
    const user = await createUser('doi-noi-khac')
    for (const data of [{ status: 'LOCKED' as const }, { email: `moi-${tag}@test.local` }, { passwordHash: await hashPassword('mat-khau-tam-vua-cap') }]) {
      const token = await freshToken(user)
      await db.user.update({ where: { id: user.id }, data })
      expect((await use(token)).statusCode).toBe(409)
      await db.user.update({ where: { id: user.id }, data: { status: 'ACTIVE', email: user.email, passwordHash } })
    }
  })

  it('theo đúng luật mật khẩu đang có; sai luật thì link vẫn còn dùng được', async () => {
    const user = await createUser('luat')
    const token = await freshToken(user)
    const short = await use(token, 'ngắn quá')
    expect(short.statusCode).toBe(422)
    expect(short.json().issues[0].path).toEqual(['newPassword'])
    expect((await use(token, PASSWORD)).statusCode).toBe(422)
    expect((await post('/auth/password-link/use', { token, newPassword: NEW_PASSWORD, confirmPassword: 'khác hẳn câu ở trên' })).statusCode).toBe(422)
    expect((await use(token)).statusCode).toBe(204)
  })

  it('đã bật xác minh 2 bước thì đăng nhập lại vẫn phải nhập mã', async () => {
    const user = await createUser('hai-buoc')
    await db.user.update({ where: { id: user.id }, data: { totpEnabledAt: new Date(), totpSecret: 'khong-dung-toi' } })
    expect((await use(await freshToken(user))).statusCode).toBe(204)
    const response = await login(user.email, NEW_PASSWORD)
    expect(response.json()).toMatchObject({ twoFactorEnabled: true, twoFactorVerified: false, twoFactor: 'verify' })
    const token = response.cookies.find((cookie) => cookie.name === SESSION_COOKIE)!.value
    expect((await app.inject({ method: 'GET', url: '/portal/me/profile', cookies: { [SESSION_COOKIE]: token } })).statusCode).toBe(403)
  })
})
