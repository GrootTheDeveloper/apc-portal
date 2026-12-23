import { randomUUID } from 'node:crypto'
import * as OTPAuth from 'otpauth'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { buildApp } from '../../app.js'
import { loadConfig } from '../../config.js'
import { db } from '../../db/client.js'
import { hashPassword } from '../../lib/password.js'
import { decryptTotpSecret } from '../../lib/totpCrypto.js'
import { SESSION_COOKIE } from './session.js'

const config = loadConfig({ NODE_ENV: 'test' })
const app = buildApp(config)
const tag = randomUUID().slice(0, 8)
const testPassword = 'mat-khau-chuan-15-ky-tu'

let boardUserId: string
let memberUserId: string

beforeAll(async () => {
  const passwordHash = await hashPassword(testPassword)

  // 1. Tạo tài khoản BOARD có vai trò PENDING (chờ kích hoạt 2FA)
  const boardUser = await db.user.create({
    data: {
      username: `board_${tag}`,
      email: `board_${tag}@apc.test`,
      fullName: 'Trưởng Ban Chủ Nhiệm',
      passwordHash,
      status: 'ACTIVE',
      mustChangePassword: false,
      roles: {
        create: {
          role: 'BOARD',
          status: 'PENDING',
          startsAt: new Date(),
          reason: 'Bổ nhiệm nhiệm kỳ mới',
        },
      },
    },
  })
  boardUserId = boardUser.id

  // 2. Tạo tài khoản MEMBER bình thường
  const memberUser = await db.user.create({
    data: {
      username: `member_${tag}`,
      email: `member_${tag}@apc.test`,
      fullName: 'Thành Viên Bình Thường',
      passwordHash,
      status: 'ACTIVE',
      mustChangePassword: false,
    },
  })
  memberUserId = memberUser.id
})

afterAll(async () => {
  await db.session.deleteMany({ where: { userId: { in: [boardUserId, memberUserId] } } })
  await db.twoFactorRecoveryCode.deleteMany({ where: { userId: { in: [boardUserId, memberUserId] } } })
  await db.userRole.deleteMany({ where: { userId: { in: [boardUserId, memberUserId] } } })
  await db.user.deleteMany({ where: { id: { in: [boardUserId, memberUserId] } } })
})

const userAfterConfirm = (me: any) => ({
  twoFactor: me.twoFactor,
  twoFactorVerified: me.twoFactorVerified,
  twoFactorEnabled: me.twoFactorEnabled,
  board: me.roles.some((r: any) => r.role === 'BOARD'),
})

describe('B3: Xác thực 2 lớp (TOTP & Recovery Codes)', () => {
  let boardCookie: string
  let manualKey: string
  let savedRecoveryCodes: string[] = []

  it('1. Đăng nhập BOARD ban đầu: twoFactorVerified = false, vai trò ở PENDING, chưa gọi được API BOARD', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/auth/login',
      headers: { origin: config.WEB_URL },
      body: {
        username: `board_${tag}`,
        password: testPassword,
      },
    })

    expect(res.statusCode).toBe(200)
    const json = res.json()
    expect(json.twoFactorEnabled).toBe(false)
    expect(json.twoFactorVerified).toBe(false)
    expect(json.hasPrivilegedRole).toBe(true)
    expect(json.privilegedRole).toBe('BOARD')

    // Lấy cookie session
    boardCookie = res.cookies.find((c) => c.name === SESSION_COOKIE)?.value ?? ''
    expect(boardCookie).toBeTruthy()

    // Kiểm tra /auth/me: chưa có vai trò BOARD trong roles hiệu lực
    const meRes = await app.inject({
      method: 'GET',
      url: '/auth/me',
      cookies: { [SESSION_COOKIE]: boardCookie },
    })
    expect(meRes.statusCode).toBe(200)
    const meJson = meRes.json()
    expect(meJson.roles.some((r: any) => r.role === 'BOARD')).toBe(false)
  })

  it('1b. Chưa bật 2 lớp thì cả API thành viên cũng 403, chỉ còn bước thiết lập và đăng xuất (RP-13)', async () => {
    for (const url of ['/portal/members', '/portal/documents', '/portal/feed']) {
      expect((await app.inject({ method: 'GET', url, cookies: { [SESSION_COOKIE]: boardCookie } })).statusCode).toBe(403)
    }
  })

  it('2. Thiết lập TOTP: nhập mật khẩu nhận QR và manualKey', async () => {
    // Nhập sai mật khẩu -> 422
    const failRes = await app.inject({
      method: 'POST',
      url: '/auth/two-factor/setup',
      headers: { origin: config.WEB_URL },
      cookies: { [SESSION_COOKIE]: boardCookie },
      body: { password: 'sai-mat-khau-ne' },
    })
    expect(failRes.statusCode).toBe(422)
    expect((await db.user.findUniqueOrThrow({ where: { id: boardUserId } })).failedLoginAttempts).toBe(1)

    // Nhập đúng mật khẩu -> 200 kèm QR code data URL và manualKey
    const res = await app.inject({
      method: 'POST',
      url: '/auth/two-factor/setup',
      headers: { origin: config.WEB_URL },
      cookies: { [SESSION_COOKIE]: boardCookie },
      body: { password: testPassword },
    })

    expect(res.statusCode).toBe(200)
    const json = res.json()
    expect(json.qrCodeDataUrl).toMatch(/^data:image\/png;base64,/)
    expect(json.manualKey).toBeTruthy()
    manualKey = json.manualKey

    // Kiểm tra DB: secret đã được lưu dạng mã hóa, totpEnabledAt vẫn là null
    const userInDb = await db.user.findUniqueOrThrow({ where: { id: boardUserId } })
    expect(userInDb.totpSecret).toBeTruthy()
    expect(userInDb.totpSecret).not.toBe(manualKey) // Không lưu dạng rõ
    expect(userInDb.totpEnabledAt).toBeNull()

    // Giải mã ra đúng manualKey
    const decrypted = decryptTotpSecret(userInDb.totpSecret!, config.TOTP_ENCRYPTION_KEY)
    expect(decrypted).toBe(manualKey)
  })

  it('3. Xác nhận mã 6 số: kích hoạt 2FA, chuyển vai trò sang ACTIVE, sinh 10 mã khôi phục, thu hồi phiên khác', async () => {
    // Một phiên khác của cùng người (vd trên máy khác) phải bị thu hồi khi bật 2 lớp.
    const otherLogin = await app.inject({
      method: 'POST',
      url: '/auth/login',
      headers: { origin: config.WEB_URL },
      body: { username: `board_${tag}`, password: testPassword },
    })
    const otherCookie = otherLogin.cookies.find((c) => c.name === SESSION_COOKIE)?.value ?? ''

    const totp = new OTPAuth.TOTP({
      issuer: 'APC Portal',
      label: `board_${tag}`,
      algorithm: 'SHA1',
      digits: 6,
      period: 30,
      secret: OTPAuth.Secret.fromBase32(manualKey),
    })

    const validCode = totp.generate()

    // Nhập sai mã 6 số -> 422
    const failRes = await app.inject({
      method: 'POST',
      url: '/auth/two-factor/confirm',
      headers: { origin: config.WEB_URL },
      cookies: { [SESSION_COOKIE]: boardCookie },
      body: { code: '000000' },
    })
    expect(failRes.statusCode).toBe(422)

    // Lời giao vai của nhiệm kỳ trước, đã quá hạn mà chưa bật 2 bước lần nào: không được bật lên theo.
    const yesterday = new Date(Date.now() - 24 * 3600 * 1000)
    const outdated = await db.userRole.create({ data: { userId: boardUserId, role: 'TECH_ADMIN', status: 'PENDING', startsAt: yesterday, expiresAt: yesterday, reason: 'Nhiệm kỳ cũ' } })

    // Nhập đúng mã 6 số -> 200, trả về 10 mã khôi phục
    const res = await app.inject({
      method: 'POST',
      url: '/auth/two-factor/confirm',
      headers: { origin: config.WEB_URL },
      cookies: { [SESSION_COOKIE]: boardCookie },
      body: { code: validCode },
    })

    expect(res.statusCode).toBe(200)
    const json = res.json()
    expect(json.recoveryCodes).toHaveLength(10)
    savedRecoveryCodes = json.recoveryCodes
    expect(userAfterConfirm(json.me)).toEqual({ twoFactor: null, twoFactorVerified: true, twoFactorEnabled: true, board: true })

    // Kiểm tra DB:
    const userInDb = await db.user.findUniqueOrThrow({ where: { id: boardUserId } })
    expect(userInDb.totpEnabledAt).toBeInstanceOf(Date)
    expect(userInDb.totpLastTimeStep).not.toBeNull()

    // Vai trò BOARD đã chuyển sang ACTIVE
    const roleInDb = await db.userRole.findFirstOrThrow({
      where: { userId: boardUserId, role: 'BOARD' },
    })
    expect(roleInDb.status).toBe('ACTIVE')
    expect((await db.userRole.delete({ where: { id: outdated.id } })).status).toBe('PENDING')

    // Bảng mã khôi phục có đúng 10 dòng đã băm (không lưu dạng rõ)
    const recoveryRows = await db.twoFactorRecoveryCode.findMany({ where: { userId: boardUserId } })
    expect(recoveryRows).toHaveLength(10)
    for (const row of recoveryRows) {
      expect(savedRecoveryCodes.includes(row.codeHash)).toBe(false) // Phải là hash
    }

    // Phiên vừa nhập đúng mã giữ nguyên và đã qua 2 lớp (đi tiếp sang trang mã khôi phục được); phiên khác bị thu hồi.
    const meRes = await app.inject({ method: 'GET', url: '/auth/me', cookies: { [SESSION_COOKIE]: boardCookie } })
    expect(meRes.statusCode).toBe(200)
    expect(meRes.json().twoFactor).toBeNull()
    expect(meRes.json().roles.some((r: any) => r.role === 'BOARD')).toBe(true)
    const otherMe = await app.inject({ method: 'GET', url: '/auth/me', cookies: { [SESSION_COOKIE]: otherCookie } })
    expect(otherMe.statusCode).toBe(401)
  })

  it('3b. BOARD đã bật 2 lớp: chỉ đúng mật khẩu thì API quản trị trả 403, tạo lại mã khôi phục cũng 403', async () => {
    const loginRes = await app.inject({
      method: 'POST',
      url: '/auth/login',
      headers: { origin: config.WEB_URL },
      body: { username: `board_${tag}`, password: testPassword },
    })
    const cookie = loginRes.cookies.find((c) => c.name === SESSION_COOKIE)?.value ?? ''
    expect(loginRes.json().twoFactor).toBe('verify')
    const admin = await app.inject({ method: 'GET', url: '/admin/accounts', cookies: { [SESSION_COOKIE]: cookie } })
    expect(admin.statusCode).toBe(403)
    // Chỉ có mật khẩu thì khu thành viên cũng chưa mở (FLOW-10 bước 3); phiên đã nhập mã thì mở.
    for (const url of ['/portal/members', '/portal/documents', '/portal/feed']) {
      expect((await app.inject({ method: 'GET', url, cookies: { [SESSION_COOKIE]: cookie } })).statusCode).toBe(403)
      expect((await app.inject({ method: 'GET', url, cookies: { [SESSION_COOKIE]: boardCookie } })).statusCode).toBe(200)
    }
    const regen = await app.inject({
      method: 'POST',
      url: '/auth/two-factor/recovery-codes',
      headers: { origin: config.WEB_URL },
      cookies: { [SESSION_COOKIE]: cookie },
      body: { password: testPassword },
    })
    expect(regen.statusCode).toBe(403)
  })

  it('3d. Thành viên không giữ vai bắt buộc: không bật được 2 lớp (403), không lưu secret', async () => {
    const login = await app.inject({
      method: 'POST',
      url: '/auth/login',
      headers: { origin: config.WEB_URL },
      body: { username: `member_${tag}`, password: testPassword },
    })
    const res = await app.inject({
      method: 'POST',
      url: '/auth/two-factor/setup',
      headers: { origin: config.WEB_URL },
      cookies: { [SESSION_COOKIE]: login.cookies.find((c) => c.name === SESSION_COOKIE)?.value ?? '' },
      body: { password: testPassword },
    })
    expect(res.statusCode).toBe(403)
    expect((await db.user.findUniqueOrThrow({ where: { id: memberUserId } })).totpSecret).toBeNull()
  })

  it('3e. Đã bật rồi: thiết lập hay xác nhận lại đều 409, bộ mã dự phòng giữ nguyên', async () => {
    const before = await db.twoFactorRecoveryCode.findMany({ where: { userId: boardUserId }, orderBy: { id: 'asc' } })
    for (const [url, body] of [
      ['/auth/two-factor/setup', { password: testPassword }],
      ['/auth/two-factor/confirm', { code: '123456' }],
    ] as const) {
      const res = await app.inject({ method: 'POST', url, headers: { origin: config.WEB_URL }, cookies: { [SESSION_COOKIE]: boardCookie }, body })
      expect(res.statusCode).toBe(409)
    }
    expect(await db.twoFactorRecoveryCode.findMany({ where: { userId: boardUserId }, orderBy: { id: 'asc' } })).toEqual(before)
  })

  it('3f. Mới qua mật khẩu, chưa nhập mã: mọi API ngoài bước 2 lớp đều 403', async () => {
    const login = await app.inject({ method: 'POST', url: '/auth/login', headers: { origin: config.WEB_URL }, body: { username: `board_${tag}`, password: testPassword } })
    const cookies = { [SESSION_COOKIE]: login.cookies.find((c) => c.name === SESSION_COOKIE)?.value ?? '' }
    for (const url of ['/portal/members', '/portal/documents', '/portal/feed', '/portal/me/profile', '/admin/accounts']) {
      expect((await app.inject({ method: 'GET', url, cookies })).statusCode, url).toBe(403)
    }
    expect((await app.inject({ method: 'GET', url: '/auth/me', cookies })).statusCode).toBe(200)
    expect((await app.inject({ method: 'POST', url: '/auth/logout', cookies, headers: { origin: config.WEB_URL } })).statusCode).toBe(204)
  })

  it('3g. Vai đang chờ mà hết hạn hoặc bị thu hồi: đổi được mật khẩu, không còn bật được 2 lớp', async () => {
    const user = await db.user.create({
      data: { username: `het_han_${tag}`, email: `het_han_${tag}@apc.test`, fullName: 'Hết hạn', passwordHash: await hashPassword(testPassword), status: 'ACTIVE', mustChangePassword: false },
    })
    const role = await db.userRole.create({
      data: { userId: user.id, role: 'BOARD', status: 'PENDING', startsAt: new Date(Date.now() - 60_000), expiresAt: new Date(Date.now() + 3_600_000), reason: 'test' },
    })
    const post = (url: string, cookie: string, body: object) =>
      app.inject({ method: 'POST', url, headers: { origin: config.WEB_URL }, cookies: cookie ? { [SESSION_COOKIE]: cookie } : {}, body })
    const signIn = async (password: string) => {
      const res = await post('/auth/login', '', { username: user.username, password })
      return { json: res.json(), cookie: res.cookies.find((c) => c.name === SESSION_COOKIE)?.value ?? '' }
    }
    try {
      const pending = await signIn(testPassword)
      expect(pending.json.twoFactor).toBe('setup')
      const setup = await post('/auth/two-factor/setup', pending.cookie, { password: testPassword })
      expect(setup.statusCode).toBe(200)

      // Quét mã xong thì vai không còn hiệu lực: mã đúng cũng không bật được.
      await db.userRole.update({ where: { id: role.id }, data: { expiresAt: new Date(Date.now() - 1000) } })
      const code = new OTPAuth.TOTP({ algorithm: 'SHA1', digits: 6, period: 30, secret: OTPAuth.Secret.fromBase32(setup.json().manualKey) }).generate()
      expect((await post('/auth/two-factor/confirm', pending.cookie, { code })).statusCode).toBe(403)
      expect((await db.user.findUniqueOrThrow({ where: { id: user.id } })).totpEnabledAt).toBeNull()

      const member = await signIn(testPassword)
      expect(member.json).toMatchObject({ twoFactor: null, twoFactorVerified: true, privilegedRole: null })
      const next = 'mot cau hoan toan khac nha'
      expect((await post('/auth/change-password', member.cookie, { currentPassword: testPassword, newPassword: next, confirmPassword: next })).statusCode).toBe(204)
    } finally {
      await db.auditLog.deleteMany({ where: { OR: [{ actorId: user.id }, { targetId: user.id }] } })
      await db.session.deleteMany({ where: { userId: user.id } })
      await db.userRole.deleteMany({ where: { userId: user.id } })
      await db.user.delete({ where: { id: user.id } })
    }
  })

  it('3c. Không có phiên: các API 2 lớp trả 401', async () => {
    for (const url of ['/auth/two-factor/setup', '/auth/two-factor/confirm', '/auth/two-factor/verify', '/auth/two-factor/recovery-codes']) {
      const res = await app.inject({ method: 'POST', url, headers: { origin: config.WEB_URL }, body: { code: '123456', password: 'x' } })
      expect(res.statusCode).toBe(401)
    }
  })

  it('4. Đăng nhập lại bằng mã 6 số: đúng mã thì có quyền BOARD; dùng lại cùng mã bị từ chối (chống replay)', async () => {
    // Đăng nhập bước 1 (mật khẩu)
    const loginRes = await app.inject({
      method: 'POST',
      url: '/auth/login',
      headers: { origin: config.WEB_URL },
      body: { username: `board_${tag}`, password: testPassword },
    })
    expect(loginRes.statusCode).toBe(200)
    const newCookie = loginRes.cookies.find((c) => c.name === SESSION_COOKIE)?.value ?? ''

    // Trước khi nhập mã 2FA: chưa có quyền BOARD
    const meBefore = await app.inject({
      method: 'GET',
      url: '/auth/me',
      cookies: { [SESSION_COOKIE]: newCookie },
    })
    expect(meBefore.json().roles.some((r: any) => r.role === 'BOARD')).toBe(false)

    // Xác thực bước 2: sinh mã TOTP ở bước thời gian tiếp theo (tránh trùng time step vừa xác nhận ở test 3)
    const totp = new OTPAuth.TOTP({
      issuer: 'APC Portal',
      label: `board_${tag}`,
      algorithm: 'SHA1',
      digits: 6,
      period: 30,
      secret: OTPAuth.Secret.fromBase32(manualKey),
    })
    const validCode = totp.generate({ timestamp: Date.now() + 30_000 })

    const verifyRes = await app.inject({
      method: 'POST',
      url: '/auth/two-factor/verify',
      headers: { origin: config.WEB_URL },
      cookies: { [SESSION_COOKIE]: newCookie },
      body: { code: validCode },
    })
    expect(verifyRes.statusCode).toBe(200)
    expect(verifyRes.json()).toMatchObject({ twoFactor: null, twoFactorVerified: true })

    // Sau khi nhập mã: có quyền BOARD đầy đủ!
    const meAfter = await app.inject({
      method: 'GET',
      url: '/auth/me',
      cookies: { [SESSION_COOKIE]: newCookie },
    })
    expect(meAfter.json().roles.some((r: any) => r.role === 'BOARD')).toBe(true)
    expect(meAfter.json().twoFactorVerified).toBe(true)
    expect(verifyRes.json()).toEqual(meAfter.json())

    // Cùng phiên gửi lại (lần trước mạng rớt lúc trả lời): coi như xong, không báo sai.
    const resend = (cookie: string) =>
      app.inject({ method: 'POST', url: '/auth/two-factor/verify', headers: { origin: config.WEB_URL }, cookies: { [SESSION_COOKIE]: cookie }, remoteAddress: '10.21.0.1', body: { code: validCode } })
    expect((await resend(newCookie)).statusCode).toBe(200)

    // Phiên KHÁC dùng lại cùng mã: bị từ chối chống replay (422), nhưng mã đúng nên không tính lượt sai.
    const other = await app.inject({ method: 'POST', url: '/auth/login', headers: { origin: config.WEB_URL }, body: { username: `board_${tag}`, password: testPassword } })
    const otherCookie = other.cookies.find((c) => c.name === SESSION_COOKIE)?.value ?? ''
    for (let attempt = 0; attempt < 6; attempt++) expect((await resend(otherCookie)).statusCode).toBe(422)
    expect(await db.user.findUniqueOrThrow({ where: { id: boardUserId }, select: { failedLoginAttempts: true, lockoutUntil: true } })).toEqual({
      failedLoginAttempts: 0,
      lockoutUntil: null,
    })
  })

  it('5. Đăng nhập bằng mã khôi phục một lần: đúng mã thì thành công; dùng lại lần 2 bị từ chối', async () => {
    // Đăng nhập bước 1
    const loginRes = await app.inject({
      method: 'POST',
      url: '/auth/login',
      headers: { origin: config.WEB_URL },
      body: { username: `board_${tag}`, password: testPassword },
    })
    const sessionCookie = loginRes.cookies.find((c) => c.name === SESSION_COOKIE)?.value ?? ''

    const testRecoveryCode = savedRecoveryCodes[0]!

    // Dùng mã khôi phục để xác thực
    const verifyRes = await app.inject({
      method: 'POST',
      url: '/auth/two-factor/verify',
      headers: { origin: config.WEB_URL },
      cookies: { [SESSION_COOKIE]: sessionCookie },
      body: { code: testRecoveryCode },
    })
    expect(verifyRes.statusCode).toBe(200)
    expect(verifyRes.json().twoFactor).toBe('regenerate')

    // Sau khi dùng: phiên đã qua 2 lớp nhưng bắt buộc tạo bộ mã mới (FLOW-27)
    const meRes = await app.inject({
      method: 'GET',
      url: '/auth/me',
      cookies: { [SESSION_COOKIE]: sessionCookie },
    })
    expect(meRes.json().twoFactorVerified).toBe(true)
    expect(meRes.json().twoFactor).toBe('regenerate')
    expect(verifyRes.json()).toEqual(meRes.json())

    // Dùng lại mã khôi phục đã qua sử dụng trên phiên khác: BỊ TỪ CHỐI
    const loginRes2 = await app.inject({
      method: 'POST',
      url: '/auth/login',
      headers: { origin: config.WEB_URL },
      body: { username: `board_${tag}`, password: testPassword },
    })
    const sessionCookie2 = loginRes2.cookies.find((c) => c.name === SESSION_COOKIE)?.value ?? ''

    const reuseRes = await app.inject({
      method: 'POST',
      url: '/auth/two-factor/verify',
      headers: { origin: config.WEB_URL },
      cookies: { [SESSION_COOKIE]: sessionCookie2 },
      body: { code: testRecoveryCode },
    })
    expect(reuseRes.statusCode).toBe(422)

    // Bộ mã cũ hết hiệu lực luôn: mã chưa dùng khác cũng bị từ chối
    const otherCode = await app.inject({
      method: 'POST',
      url: '/auth/two-factor/verify',
      headers: { origin: config.WEB_URL },
      cookies: { [SESSION_COOKIE]: sessionCookie2 },
      body: { code: savedRecoveryCodes[1]! },
    })
    expect(otherCode.statusCode).toBe(422)
  })

  it('6. Tạo lại bộ mã khôi phục: nhập mật khẩu -> sinh 10 mã mới, mã cũ không còn dùng được', async () => {
    // Đăng nhập có 2FA
    const loginRes = await app.inject({
      method: 'POST',
      url: '/auth/login',
      headers: { origin: config.WEB_URL },
      body: { username: `board_${tag}`, password: testPassword },
    })
    const sessionCookie = loginRes.cookies.find((c) => c.name === SESSION_COOKIE)?.value ?? ''

    // Giả lập đã sang bước thời gian mới rồi nhập mã 6 số (bộ mã khôi phục cũ đã hết hiệu lực ở test 5)
    await db.user.update({ where: { id: boardUserId }, data: { totpLastTimeStep: null } })
    const totp = new OTPAuth.TOTP({ algorithm: 'SHA1', digits: 6, period: 30, secret: OTPAuth.Secret.fromBase32(manualKey) })
    const verifyRes = await app.inject({
      method: 'POST',
      url: '/auth/two-factor/verify',
      headers: { origin: config.WEB_URL },
      cookies: { [SESSION_COOKIE]: sessionCookie },
      body: { code: totp.generate() },
    })
    expect(verifyRes.statusCode).toBe(200)

    // Sai mật khẩu -> 422 (không phải 401, để web không coi là hết phiên)
    const wrong = await app.inject({
      method: 'POST',
      url: '/auth/two-factor/recovery-codes',
      headers: { origin: config.WEB_URL },
      cookies: { [SESSION_COOKIE]: sessionCookie },
      body: { password: 'sai-mat-khau' },
    })
    expect(wrong.statusCode).toBe(422)

    // Yêu cầu tạo lại bộ mã mới
    const regenRes = await app.inject({
      method: 'POST',
      url: '/auth/two-factor/recovery-codes',
      headers: { origin: config.WEB_URL },
      cookies: { [SESSION_COOKIE]: sessionCookie },
      body: { password: testPassword },
    })

    expect(regenRes.statusCode).toBe(200)
    const newCodes = regenRes.json().recoveryCodes
    expect(newCodes).toHaveLength(10)
    expect(newCodes).not.toEqual(savedRecoveryCodes)

    // Có bộ mới thì hết bước bắt buộc; mã mới dùng được để đăng nhập
    const me = await app.inject({ method: 'GET', url: '/auth/me', cookies: { [SESSION_COOKIE]: sessionCookie } })
    expect(me.json().twoFactor).toBeNull()
    expect(regenRes.json().me).toEqual(me.json())
    const loginAgain = await app.inject({
      method: 'POST',
      url: '/auth/login',
      headers: { origin: config.WEB_URL },
      body: { username: `board_${tag}`, password: testPassword },
    })
    const cookieAgain = loginAgain.cookies.find((c) => c.name === SESSION_COOKIE)?.value ?? ''
    const useNew = await app.inject({
      method: 'POST',
      url: '/auth/two-factor/verify',
      headers: { origin: config.WEB_URL },
      cookies: { [SESSION_COOKIE]: cookieAgain },
      body: { code: newCodes[0] },
    })
    expect(useNew.statusCode).toBe(200)
  })

  describe('chặn dò mã theo tài khoản', () => {
    let ip = 0
    const send = (url: string, cookie: string, body: object) =>
      app.inject({
        method: 'POST',
        url,
        headers: { origin: config.WEB_URL },
        cookies: cookie ? { [SESSION_COOKIE]: cookie } : {},
        remoteAddress: `10.20.0.${++ip}`, // mỗi lần một IP khác: chỉ khóa theo tài khoản mới chặn được
        body,
      })
    const signIn = async () => {
      const res = await send('/auth/login', '', { username: `board_${tag}`, password: testPassword })
      return { status: res.statusCode, cookie: res.cookies.find((c) => c.name === SESSION_COOKIE)?.value ?? '' }
    }
    const unlock = () => db.user.update({ where: { id: boardUserId }, data: { failedLoginAttempts: 0, lockoutUntil: null, totpLastTimeStep: null } })
    const counter = () => db.user.findUniqueOrThrow({ where: { id: boardUserId }, select: { failedLoginAttempts: true, lockoutUntil: true } })
    // Mã chắc chắn sai: khác cả ba mã đang được nhận.
    const wrongCode = () => {
      const totp = new OTPAuth.TOTP({ algorithm: 'SHA1', digits: 6, period: 30, secret: OTPAuth.Secret.fromBase32(manualKey) })
      const valid = [-60_000, -30_000, 0, 30_000, 60_000].map((shift) => totp.generate({ timestamp: Date.now() + shift }))
      return ['000000', '111111', '222222', '333333', '444444', '555555'].find((code) => !valid.includes(code))!
    }

    it('đăng nhập lại bằng mật khẩu đúng không xóa số lần sai; đủ 5 lần thì khóa, mã đúng cũng 429', async () => {
      await unlock()
      let session = await signIn()
      for (let attempt = 0; attempt < 5; attempt++) {
        expect((await send('/auth/two-factor/verify', session.cookie, { code: wrongCode() })).statusCode).toBe(422)
        if (attempt === 2) session = await signIn()
      }
      expect((await counter()).lockoutUntil!.getTime()).toBeGreaterThan(Date.now())
      const totp = new OTPAuth.TOTP({ algorithm: 'SHA1', digits: 6, period: 30, secret: OTPAuth.Secret.fromBase32(manualKey) })
      expect((await send('/auth/two-factor/verify', session.cookie, { code: totp.generate() })).statusCode).toBe(429)
      expect((await signIn()).status).toBe(401)

      // Hết hạn khóa: mã đúng thì vào được và xóa bộ đếm.
      await unlock()
      expect((await send('/auth/two-factor/verify', session.cookie, { code: wrongCode() })).statusCode).toBe(422)
      expect((await send('/auth/two-factor/verify', session.cookie, { code: totp.generate() })).statusCode).toBe(200)
      expect(await counter()).toEqual({ failedLoginAttempts: 0, lockoutUntil: null })
    })

    it('gửi 12 mã cùng lúc cũng chỉ được thử 5 mã', async () => {
      await unlock()
      const { cookie } = await signIn()
      const code = wrongCode()
      const statuses = (await Promise.all(Array.from({ length: 12 }, () => send('/auth/two-factor/verify', cookie, { code })))).map((res) => res.statusCode)
      expect(statuses.filter((status) => status === 422).length).toBeLessThanOrEqual(5)
      expect(statuses.filter((status) => status === 429).length).toBeGreaterThanOrEqual(7)
      await unlock()
    })

    it('sai mật khẩu khi tạo lại mã dự phòng cũng tính lượt sai; phiên chưa nhập mã không đổi được mật khẩu', async () => {
      await unlock()
      const { cookie } = await signIn()
      const change = await send('/auth/change-password', cookie, { currentPassword: testPassword, newPassword: 'mot cau hoan toan khac', confirmPassword: 'mot cau hoan toan khac' })
      expect(change.statusCode).toBe(403)

      await db.session.updateMany({ where: { userId: boardUserId, revokedAt: null }, data: { twoFactorVerified: true } })
      for (let attempt = 1; attempt <= 5; attempt++) {
        expect((await send('/auth/two-factor/recovery-codes', cookie, { password: 'sai-mat-khau' })).statusCode).toBe(422)
      }
      expect((await send('/auth/two-factor/recovery-codes', cookie, { password: testPassword })).statusCode).toBe(429)
      // Dò mật khẩu bằng phiên đang mở để lại dấu vết, kể cả lượt bị chặn; không có chữ đã gõ.
      const logs = await db.auditLog.findMany({ where: { targetId: boardUserId, action: 'auth.two_factor_reset', result: 'FAILURE' }, orderBy: { createdAt: 'desc' }, take: 6 })
      expect(logs.map((log) => log.reason)).toEqual(['Tài khoản đang bị chặn tạm thời', 'Sai mật khẩu khi được hỏi lại, đủ 5 lần nên tài khoản bị chặn 15 phút', ...Array(4).fill('Sai mật khẩu khi được hỏi lại')])
      expect(JSON.stringify(logs)).not.toContain('sai-mat-khau')
      await unlock()
    })

    it('bấm tạo lại mã dự phòng ba lần cùng lúc: chỉ một bộ 10 mã còn dùng được', async () => {
      await unlock()
      const { cookie } = await signIn()
      await db.session.updateMany({ where: { userId: boardUserId, revokedAt: null }, data: { twoFactorVerified: true } })
      const both = await Promise.all([1, 2, 3].map(() => send('/auth/two-factor/recovery-codes', cookie, { password: testPassword })))
      expect(both.map((res) => res.statusCode)).toEqual([200, 200, 200])
      expect(await db.twoFactorRecoveryCode.count({ where: { userId: boardUserId, usedAt: null } })).toBe(10)
    })

    describe('xác nhận mã lần đầu', () => {
      const extraIds: string[] = []
      afterAll(async () => {
        await db.session.deleteMany({ where: { userId: { in: extraIds } } })
        await db.twoFactorRecoveryCode.deleteMany({ where: { userId: { in: extraIds } } })
        await db.userRole.deleteMany({ where: { userId: { in: extraIds } } })
        await db.auditLog.deleteMany({ where: { OR: [{ actorId: { in: extraIds } }, { targetId: { in: extraIds } }] } })
        await db.user.deleteMany({ where: { id: { in: extraIds } } })
      })
      /** Một bạn đang chờ vai Ban Chủ nhiệm, đã quét mã nhưng chưa nhập 6 số. */
      const scanned = async (name: string) => {
        const user = await db.user.create({
          data: {
            username: `${name}_${tag}`,
            email: `${name}_${tag}@apc.test`,
            fullName: name,
            passwordHash: await hashPassword(testPassword),
            status: 'ACTIVE',
            mustChangePassword: false,
            roles: { create: { role: 'BOARD', status: 'PENDING', startsAt: new Date(Date.now() - 1000), reason: 'test' } },
          },
        })
        extraIds.push(user.id)
        const signedIn = await send('/auth/login', '', { username: user.email, password: testPassword })
        const cookie = signedIn.cookies.find((c) => c.name === SESSION_COOKIE)?.value ?? ''
        const setup = await send('/auth/two-factor/setup', cookie, { password: testPassword })
        const totp = new OTPAuth.TOTP({ algorithm: 'SHA1', digits: 6, period: 30, secret: OTPAuth.Secret.fromBase32(setup.json().manualKey) })
        return { id: user.id, cookie, code: () => totp.generate() }
      }
      const confirm = (cookie: string, code: string) => send('/auth/two-factor/confirm', cookie, { code })

      it('vai bị gỡ sau khi quét mã: mã đúng cũng 403, 2 lớp vẫn chưa bật', async () => {
        const { id, cookie, code } = await scanned('go-vai')
        await db.userRole.updateMany({ where: { userId: id }, data: { status: 'REVOKED' } })
        expect((await confirm(cookie, code())).statusCode).toBe(403)
        expect((await db.user.findUniqueOrThrow({ where: { id } })).totpEnabledAt).toBeNull()
        // Không còn vai bắt buộc thì phiên này dùng tiếp như thành viên thường.
        expect((await app.inject({ method: 'GET', url: '/portal/documents', cookies: { [SESSION_COOKIE]: cookie } })).statusCode).toBe(200)
      })

      it('sai 5 lần thì chặn cả mã đúng (429) và có nhật ký; bấm hai lần khi đúng thì chỉ một bộ mã', async () => {
        const { id, cookie, code } = await scanned('do-ma')
        const wrong = ['000000', '111111', '222222', '333333'].find((guess) => guess !== code())!
        for (let attempt = 0; attempt < 5; attempt++) expect((await confirm(cookie, wrong)).statusCode).toBe(422)
        expect((await confirm(cookie, code())).statusCode).toBe(429)
        expect(await db.auditLog.count({ where: { targetId: id, action: 'auth.two_factor_setup', result: 'FAILURE' } })).toBe(6)

        await db.user.update({ where: { id }, data: { failedLoginAttempts: 2, lockoutUntil: null } })
        const both = await Promise.all([confirm(cookie, code()), confirm(cookie, code())])
        expect(both.map((res) => res.statusCode).sort()).toEqual([200, 409])
        expect(await db.twoFactorRecoveryCode.count({ where: { userId: id } })).toBe(10)
        expect((await db.user.findUniqueOrThrow({ where: { id } })).failedLoginAttempts).toBe(0)
      })
    })
  })

  it('8. Khóa TOTP: production dùng khóa mẫu hoặc khóa sai định dạng thì API không khởi động', () => {
    const prod = {
      NODE_ENV: 'production',
      FILE_SCAN_MODE: 'clamav',
      WEB_URL: 'https://portal.example.test',
      DATABASE_URL: 'postgresql://apc:rieng@postgres:5432/apc_portal',
      S3_ENDPOINT: 'https://kho.example.test',
      S3_ACCESS_KEY: 'khoa-rieng',
      S3_SECRET_KEY: 'bi-mat-rieng',
    } as const
    expect(() => loadConfig(prod)).toThrow()
    expect(() => loadConfig({ ...prod, TOTP_ENCRYPTION_KEY: 'khong-phai-hex' })).toThrow()
    expect(loadConfig({ ...prod, TOTP_ENCRYPTION_KEY: 'b'.repeat(64) }).TOTP_ENCRYPTION_KEY).toBe('b'.repeat(64))
  })

  it('7. Thành viên MEMBER thông thường đăng nhập không bị ép nhập TOTP', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/auth/login',
      headers: { origin: config.WEB_URL },
      body: { username: `member_${tag}`, password: testPassword },
    })

    expect(res.statusCode).toBe(200)
    const json = res.json()
    expect(json.twoFactorEnabled).toBe(false)
    expect(json.hasPrivilegedRole).toBe(false)
    // Tài khoản member vẫn có vai trò MEMBER và dùng bình thường
    expect(json.roles.some((r: any) => r.role === 'MEMBER')).toBe(true)
  })
})
