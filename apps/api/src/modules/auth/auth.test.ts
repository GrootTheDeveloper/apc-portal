import { randomUUID } from 'node:crypto'

import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { buildApp } from '../../app.js'
import { loadConfig } from '../../config.js'
import { db } from '../../db/client.js'
import { hashPassword } from '../../lib/password.js'
import { FAILED_LOGIN_MS } from './service.js'
import { hashToken, SESSION_COOKIE, SESSION_IDLE_MS, SESSION_MAX_MS } from './session.js'

// Test tích hợp với Postgres thật: tự tạo tài khoản bằng db + hashPassword, không chờ dữ liệu mẫu D1.
const config = loadConfig({ NODE_ENV: 'test' })
const app = buildApp(config)
const ORIGIN = config.WEB_URL
const PASSWORD = 'mat-khau-test-du-15-ky-tu'
const GENERIC = 'Email hoặc mật khẩu chưa khớp, bạn kiểm tra lại nhé. Nếu dùng mật khẩu tạm, bạn chép cả tin nhắn Zalo rồi dán vào ô mật khẩu. Sai 5 lần liền thì bạn đợi 15 phút rồi thử lại nhé.'
const tag = randomUUID().slice(0, 8)
const createdUserIds: string[] = []
let passwordHash: string
let ipCounter = 0

async function createUser(
  name: string,
  data: { status?: 'ACTIVE' | 'LOCKED' | 'INACTIVE' | 'PENDING_ACTIVATION'; temporaryExpired?: boolean } = {},
) {
  const user = await db.user.create({
    data: {
      username: `${name}-${tag}`,
      email: `${name}-${tag}@test.local`,
      passwordHash,
      fullName: `Người dùng ${name}`,
      status: data.status ?? 'ACTIVE',
      mustChangePassword: false,
      ...(data.temporaryExpired
        ? { isTemporaryPassword: true, temporaryPasswordExpiresAt: new Date(Date.now() - 1000) }
        : {}),
    },
  })
  createdUserIds.push(user.id)
  return user
}

// Mỗi lần gọi một IP khác để giới hạn theo IP của route không ảnh hưởng test khác.
const nextIp = () => `10.0.${Math.floor(++ipCounter / 250)}.${ipCounter % 250}`

function login(username: string, password: string, options: { origin?: string | null; ip?: string } = {}) {
  const origin = options.origin === undefined ? ORIGIN : options.origin
  return app.inject({
    method: 'POST',
    url: '/auth/login',
    payload: { username, password },
    remoteAddress: options.ip ?? nextIp(),
    headers: origin ? { origin } : {},
  })
}

const sessionToken = (response: Awaited<ReturnType<typeof login>>) =>
  response.cookies.find((cookie) => cookie.name === SESSION_COOKIE)?.value

const me = (token?: string) =>
  app.inject({ method: 'GET', url: '/auth/me', cookies: token ? { [SESSION_COOKIE]: token } : {} })

beforeAll(async () => {
  passwordHash = await hashPassword(PASSWORD)
  await app.ready()
})

afterAll(async () => {
  await db.auditLog.deleteMany({ where: { targetId: { in: createdUserIds } } })
  await db.userRole.deleteMany({ where: { userId: { in: createdUserIds } } })
  await db.session.deleteMany({ where: { userId: { in: createdUserIds } } })
  await db.user.deleteMany({ where: { id: { in: createdUserIds } } })
  await app.close()
  await db.$disconnect()
})

describe('POST /auth/login', () => {
  it('logs in, sets an HttpOnly apc_session cookie and stores only the token hash', async () => {
    const user = await createUser('ok')
    const response = await login(user.username, PASSWORD)

    expect(response.statusCode).toBe(200)
    const body = response.json()
    expect(body).toMatchObject({
      id: user.id,
      username: user.username,
      status: 'ACTIVE',
      roles: [{ role: 'MEMBER', departmentId: null }],
      mustChangePassword: false,
    })
    expect(JSON.stringify(body)).not.toContain('argon2')

    const cookie = response.cookies.find((item) => item.name === SESSION_COOKIE)
    expect(cookie).toMatchObject({ httpOnly: true, sameSite: 'Lax', path: '/' })
    const token = cookie?.value ?? ''
    expect(token).toMatch(/^[\w-]{43}$/) // 32 byte base64url

    const sessions = await db.session.findMany({ where: { userId: user.id } })
    expect(sessions).toHaveLength(1)
    expect(sessions[0]?.tokenHash).toBe(hashToken(token))
    expect(sessions[0]?.tokenHash).not.toBe(token)
  })

  it('answers a wrong password and an unknown username with the same generic 401', async () => {
    const user = await createUser('wrong')
    const started = performance.now()
    const wrongPassword = await login(user.username, 'mat-khau-sai-hoan-toan')
    const between = performance.now()
    const unknownUser = await login(`khong-ton-tai-${tag}`, PASSWORD)
    // Cùng một mốc trả lời tối thiểu, để thời gian không lộ email nào có tài khoản.
    expect(Math.min(between - started, performance.now() - between)).toBeGreaterThanOrEqual(145)

    expect(wrongPassword.statusCode).toBe(401)
    expect(wrongPassword.json()).toEqual({ error: 'unauthenticated', message: GENERIC })
    expect(unknownUser.body).toBe(wrongPassword.body)
    expect(sessionToken(wrongPassword)).toBeUndefined()
  })

  it('makes the account wait 15 minutes after 5 wrong passwords in a row', async () => {
    const user = await createUser('lockout')
    for (let attempt = 1; attempt <= 5; attempt++) {
      expect((await login(user.username, `sai-mat-khau-lan-${attempt}`)).statusCode).toBe(401)
    }
    // Đúng mật khẩu vẫn bị chặn trong thời gian chờ, và trả lời y hệt sai mật khẩu (SEC-08).
    const blocked = await login(user.username, PASSWORD)
    expect(blocked.statusCode).toBe(401)
    expect(blocked.json()).toEqual({ error: 'unauthenticated', message: GENERIC })
    expect(sessionToken(blocked)).toBeUndefined()

    const locked = await db.user.findUniqueOrThrow({ where: { id: user.id } })
    expect(locked.lockoutUntil!.getTime() - Date.now()).toBeGreaterThan(14 * 60 * 1000)

    // Hết 15 phút thì đăng nhập lại được và bộ đếm về 0.
    await db.user.update({ where: { id: user.id }, data: { lockoutUntil: new Date(Date.now() - 1000) } })
    expect((await login(user.username, PASSWORD)).statusCode).toBe(200)
    expect((await db.user.findUniqueOrThrow({ where: { id: user.id } })).failedLoginAttempts).toBe(0)
  })

  it.each([
    ['cấp lại mật khẩu', { passwordHash: 'da-doi' }],
    ['khóa tài khoản', { status: 'LOCKED' as const }],
  ])('đang đăng nhập bằng mật khẩu cũ thì bị %s: không có phiên nào sống sót', async (name, change) => {
    const user = await createUser(`race-${Object.keys(change)[0]!.toLowerCase()}`)
    let pending!: ReturnType<typeof login>
    await db.$transaction(async (tx) => {
      await tx.user.update({ where: { id: user.id }, data: change })
      await tx.session.updateMany({ where: { userId: user.id, revokedAt: null }, data: { revokedAt: new Date() } })
      pending = login(user.username, PASSWORD)
      pending.catch(() => undefined)
      // Đủ lâu để lượt đăng nhập đọc xong mật khẩu cũ và tới bước tạo phiên trước khi thay đổi này được ghi.
      await new Promise((resolve) => setTimeout(resolve, 1500))
    })
    const response = await pending
    expect(response.statusCode, name).toBe(401)
    expect(response.json()).toEqual({ error: 'unauthenticated', message: GENERIC })
    expect(await db.session.count({ where: { userId: user.id, revokedAt: null } })).toBe(0)
  })

  it('compares only 5 passwords when 20 wrong ones arrive at once, then refuses even the right one', async () => {
    const user = await createUser('burst')
    const burst = await Promise.all(Array.from({ length: 20 }, (_, index) => login(user.username, `sai-mat-khau-dong-loat-${index}`)))
    expect(burst.every((response) => response.statusCode === 401)).toBe(true)
    const reasons = (await db.auditLog.findMany({ where: { targetId: user.id }, select: { reason: true } })).map((log) => log.reason ?? '')
    expect(reasons.filter((reason) => reason.startsWith('Sai mật khẩu'))).toHaveLength(5)
    expect(reasons.filter((reason) => reason.includes('bị chặn 15 phút'))).toHaveLength(1)
    expect(reasons.filter((reason) => reason === 'Tài khoản đang bị chặn tạm thời')).toHaveLength(15)
    expect((await login(user.username, PASSWORD)).statusCode).toBe(401)
  })

  it('answers every kind of failed login after the same minimum time, and leaves updatedAt alone', async () => {
    const user = await createUser('timing')
    const locked = await createUser('timing-locked', { status: 'LOCKED' })
    for (const [username, password] of [[`khong-co-${tag}@test.local`, 'sai'], [user.email, 'sai'], [locked.email, PASSWORD]] as const) {
      const started = performance.now()
      expect((await login(username, password)).statusCode).toBe(401)
      expect(performance.now() - started).toBeGreaterThanOrEqual(FAILED_LOGIN_MS - 5)
    }
    expect((await login(user.email, PASSWORD)).statusCode).toBe(200)
    expect((await db.user.findUniqueOrThrow({ where: { id: user.id } })).updatedAt).toEqual(user.updatedAt)
  })

  it('ignores extra fields in the body', async () => {
    const user = await createUser('extra')
    const response = await app.inject({
      method: 'POST',
      url: '/auth/login',
      payload: { username: user.username, password: PASSWORD, roles: [{ role: 'BOARD' }], twoFactorVerified: true, id: 'khac' },
      remoteAddress: nextIp(),
      headers: { origin: ORIGIN },
    })
    expect(response.json()).toMatchObject({ id: user.id, roles: [{ role: 'MEMBER', departmentId: null }] })
    expect((await app.inject({ method: 'POST', url: '/auth/login', payload: { username: { not: '' }, password: PASSWORD }, remoteAddress: nextIp(), headers: { origin: ORIGIN } })).statusCode).toBe(422)
  })

  it('refuses locked and inactive accounts with the generic message', async () => {
    for (const status of ['LOCKED', 'INACTIVE'] as const) {
      const user = await createUser(status.toLowerCase(), { status })
      const response = await login(user.username, PASSWORD)
      expect(response.statusCode).toBe(401)
      expect(response.json().message).toBe(GENERIC)
    }
  })

  it('refuses a temporary password older than 72 hours', async () => {
    const user = await createUser('expired', { status: 'PENDING_ACTIVATION', temporaryExpired: true })
    const response = await login(user.username, PASSWORD)
    expect(response.statusCode).toBe(401)
    expect(response.json().error).toBe('temporary_password_expired')
    expect(sessionToken(response)).toBeUndefined()
    // Chỉ người có đúng mật khẩu tạm mới biết nó đã hết hạn.
    expect((await login(user.username, 'mat-khau-sai-hoan-toan')).json()).toEqual({ error: 'unauthenticated', message: GENERIC })
  })

  it('signs in with the email in any letter case, and answers an unknown email like a wrong password', async () => {
    const user = await createUser('email')
    const response = await login(`  ${user.email.toUpperCase()} `, PASSWORD)
    expect(response.statusCode).toBe(200)
    expect(response.json()).toMatchObject({ id: user.id, email: user.email, departmentName: null, avatarUrl: null, privilegedRole: null })

    const wrong = await login(user.email, 'mat-khau-sai-hoan-toan')
    const unknown = await login(`khong-co-${tag}@test.local`, PASSWORD)
    expect(wrong.statusCode).toBe(401)
    expect(unknown.statusCode).toBe(401)
    expect(unknown.body).toBe(wrong.body)
  })

  it('records successful and failed logins and logouts, without what was typed', async () => {
    const user = await createUser('audit')
    const typed = `go-nham-mat-khau-${tag}@test.local`
    const ip = nextIp()
    await login(typed, PASSWORD, { ip })
    await login(user.email, 'mat-khau-sai-hoan-toan')
    const token = sessionToken(await login(user.email, PASSWORD)) ?? ''
    await app.inject({ method: 'POST', url: '/auth/logout', cookies: { [SESSION_COOKIE]: token }, headers: { origin: ORIGIN } })

    const logs = await db.auditLog.findMany({ where: { targetId: user.id }, orderBy: { createdAt: 'asc' } })
    expect(logs.map((log) => [log.action, log.result, log.actorId])).toEqual([
      ['auth.login', 'FAILURE', null],
      ['auth.login', 'SUCCESS', user.id],
      ['auth.logout', 'SUCCESS', user.id],
    ])
    const unknown = await db.auditLog.findFirstOrThrow({ where: { action: 'auth.login', targetId: null, ipAddress: ip }, orderBy: { createdAt: 'desc' } })
    expect(unknown).toMatchObject({ result: 'FAILURE', category: 'SECURITY' })
    expect(JSON.stringify([...logs, unknown])).not.toContain(typed)
  })

  it('rejects requests without the web Origin (CSRF) and invalid bodies', async () => {
    const user = await createUser('origin')
    expect((await login(user.username, PASSWORD, { origin: null })).statusCode).toBe(403)
    expect((await login(user.username, PASSWORD, { origin: 'https://evil.example' })).statusCode).toBe(403)

    const empty = await app.inject({ method: 'POST', url: '/auth/login', payload: {}, headers: { origin: ORIGIN } })
    expect(empty.statusCode).toBe(422)

    // Mọi POST/PUT/PATCH/DELETE đều phải có Origin đúng, kể cả khi có phiên hợp lệ.
    const token = sessionToken(await login(user.username, PASSWORD))
    const logout = await app.inject({ method: 'POST', url: '/auth/logout', cookies: { [SESSION_COOKIE]: token ?? '' } })
    expect(logout.statusCode).toBe(403)
    expect((await me(token)).statusCode).toBe(200)
  })

  it('limits login attempts per IP address', async () => {
    const ip = nextIp()
    // Lần lượt từng lượt: gửi dồn thì bộ đếm tính đủ 21 trước khi trả lời, lượt nào cũng 429.
    const statuses: number[] = []
    for (let attempt = 0; attempt < 21; attempt++) statuses.push((await login(`ip-${tag}-${attempt}`, PASSWORD, { ip })).statusCode)
    expect(statuses).toEqual([...Array(20).fill(401), 429])
  }, 20_000)
})

describe('GET /auth/me', () => {
  it('returns the signed-in user with roles from user_roles', async () => {
    const user = await createUser('me')
    await db.userRole.create({
      data: { userId: user.id, role: 'BOARD', status: 'ACTIVE', startsAt: new Date(Date.now() - 1000), reason: 'test' },
    })
    const token = sessionToken(await login(user.username, PASSWORD))

    // B3: BOARD ACTIVE chưa bật 2 lớp, chỉ đúng mật khẩu → phiên chưa qua 2 lớp, mất BOARD (RP-13), API quản trị 403.
    expect((await db.session.findFirstOrThrow({ where: { userId: user.id } })).twoFactorVerified).toBe(false)
    expect((await me(token)).json()).toMatchObject({
      id: user.id,
      username: user.username,
      status: 'ACTIVE',
      mustChangePassword: false,
      roles: [{ role: 'MEMBER', departmentId: null }],
      twoFactor: 'setup',
    })
    const admin = await app.inject({ method: 'GET', url: '/admin/accounts', cookies: { [SESSION_COOKIE]: token ?? '' } })
    expect(admin.statusCode).toBe(403)

    // Qua 2 lớp rồi thì có lại BOARD.
    await db.session.updateMany({ where: { userId: user.id }, data: { twoFactorVerified: true } })
    expect((await me(token)).json().roles).toEqual([
      { role: 'MEMBER', departmentId: null },
      { role: 'BOARD', departmentId: null },
    ])
    await db.userRole.deleteMany({ where: { userId: user.id } })
  })

  it('tells the web which two-factor step a privileged account still needs', async () => {
    const roleRow = (userId: string, role: 'BOARD' | 'TECH_ADMIN', status: 'ACTIVE' | 'PENDING') => ({
      userId,
      role,
      status,
      startsAt: new Date(Date.now() - 1000),
      reason: 'test',
    })
    const member = await createUser('tf-member')
    const pendingBoard = await createUser('tf-pending')
    const activeTech = await createUser('tf-tech')
    await db.userRole.createMany({
      data: [roleRow(pendingBoard.id, 'BOARD', 'PENDING'), roleRow(activeTech.id, 'TECH_ADMIN', 'ACTIVE')],
    })

    const step = async (username: string) => {
      const token = sessionToken(await login(username, PASSWORD))
      return { token, twoFactor: (await me(token)).json().twoFactor }
    }
    expect((await step(member.username)).twoFactor).toBeNull()
    // Vai trò còn PENDING = chưa thiết lập 2 lớp → trang thiết lập.
    expect((await step(pendingBoard.username)).twoFactor).toBe('setup')
    // Vai trò ACTIVE mà chưa bật 2 lớp (vd sau khi đặt lại) → vẫn phải thiết lập.
    const tech = await step(activeTech.username)
    expect(tech.twoFactor).toBe('setup')
    // Đã bật 2 lớp, phiên chưa nhập mã → trang nhập mã; nhập xong → không cần gì.
    await db.user.update({ where: { id: activeTech.id }, data: { totpEnabledAt: new Date(), totpSecret: 'x' } })
    await db.twoFactorRecoveryCode.create({ data: { userId: activeTech.id, codeHash: `tf-${activeTech.id}` } })
    expect((await me(tech.token)).json().twoFactor).toBe('verify')
    await db.session.updateMany({ where: { userId: activeTech.id }, data: { twoFactorVerified: true } })
    expect((await me(tech.token)).json().twoFactor).toBeNull()
    // Hết mã khôi phục (vừa đăng nhập bằng mã khôi phục) → bắt buộc tạo bộ mới.
    await db.twoFactorRecoveryCode.updateMany({ where: { userId: activeTech.id }, data: { usedAt: new Date() } })
    expect((await me(tech.token)).json().twoFactor).toBe('regenerate')

    await db.userRole.deleteMany({ where: { userId: { in: [pendingBoard.id, activeTech.id] } } })
  })

  it('returns 401 without a session, with an unknown token or after 8 idle hours', async () => {
    expect((await me()).statusCode).toBe(401)
    expect((await me('token-gia-mao')).statusCode).toBe(401)

    const user = await createUser('idle')
    const token = sessionToken(await login(user.username, PASSWORD))
    await db.session.updateMany({
      where: { userId: user.id },
      data: { lastActiveAt: new Date(Date.now() - SESSION_IDLE_MS - 60_000) },
    })
    const response = await me(token)
    expect(response.statusCode).toBe(401)
    expect(response.json().error).toBe('unauthenticated')
  })

  it('ends a session after 7 days even when it is still in use', async () => {
    const user = await createUser('absolute')
    const token = sessionToken(await login(user.username, PASSWORD))
    const age = (ms: number) => db.session.updateMany({ where: { userId: user.id }, data: { createdAt: new Date(Date.now() - ms) } })
    await age(SESSION_MAX_MS - 60_000)
    expect((await me(token)).statusCode).toBe(200)
    await age(SESSION_MAX_MS + 60_000)
    expect((await me(token)).statusCode).toBe(401)
  })

  it('rejects an existing session as soon as the account is locked, and revokes it', async () => {
    const user = await createUser('locked-later')
    const token = sessionToken(await login(user.username, PASSWORD))
    expect((await me(token)).statusCode).toBe(200)

    await db.user.update({ where: { id: user.id }, data: { status: 'LOCKED' } })
    expect((await me(token)).statusCode).toBe(401)
    const session = await db.session.findFirstOrThrow({ where: { userId: user.id } })
    expect(session.revokedAt).not.toBeNull()
  })
})

describe('POST /auth/logout', () => {
  it('revokes the session and clears the cookie', async () => {
    const user = await createUser('logout')
    const token = sessionToken(await login(user.username, PASSWORD))

    const response = await app.inject({
      method: 'POST',
      url: '/auth/logout',
      cookies: { [SESSION_COOKIE]: token ?? '' },
      headers: { origin: ORIGIN },
    })
    expect(response.statusCode).toBe(204)
    expect(response.cookies.find((cookie) => cookie.name === SESSION_COOKIE)?.value).toBe('')
    expect((await me(token)).statusCode).toBe(401)
  })

  it('returns 401 without a session', async () => {
    const response = await app.inject({ method: 'POST', url: '/auth/logout', headers: { origin: ORIGIN } })
    expect(response.statusCode).toBe(401)
  })
})

describe('mọi route /auth/* cần phiên', () => {
  const urls = ['/auth/logout', '/auth/activate', '/auth/change-password', '/auth/two-factor/setup', '/auth/two-factor/confirm', '/auth/two-factor/verify', '/auth/two-factor/recovery-codes']
  const post = async (url: string, token?: string, origin: string | null = ORIGIN) =>
    (await app.inject({ method: 'POST', url, payload: {}, cookies: token ? { [SESSION_COOKIE]: token } : {}, headers: origin ? { origin } : {}, remoteAddress: nextIp() })).statusCode

  it('từ chối khi không có phiên, sai Origin, phiên bị thu hồi hoặc tài khoản bị khóa', async () => {
    const user = await createUser('sweep')
    const token = sessionToken(await login(user.username, PASSWORD))
    for (const url of urls) {
      expect([url, await post(url), await post(url, token, null), await post(url, token, 'https://evil.example')]).toEqual([url, 401, 403, 403])
    }
    // Các lượt bị từ chối vì Origin không làm mất phiên.
    expect((await me(token)).statusCode).toBe(200)

    await db.session.updateMany({ where: { userId: user.id }, data: { revokedAt: new Date() } })
    for (const url of urls) expect([url, await post(url, token)]).toEqual([url, 401])

    const again = sessionToken(await login(user.username, PASSWORD))
    await db.user.update({ where: { id: user.id }, data: { status: 'LOCKED' } })
    for (const url of urls) expect([url, await post(url, again)]).toEqual([url, 401])
  })
})
