import { randomUUID } from 'node:crypto'

import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { buildApp } from '../../app.js'
import { loadConfig } from '../../config.js'
import { db } from '../../db/client.js'
import { hashPassword, verifyPassword } from '../../lib/password.js'
import { newPasswordSchema, passwordProblems } from './password-policy.js'
import { SESSION_COOKIE } from './session.js'

// A4 — kích hoạt tài khoản và đổi mật khẩu, test với Postgres thật.
const config = loadConfig({ NODE_ENV: 'test' })
const app = buildApp(config)
const headers = { origin: config.WEB_URL }
const TEMP = 'mat-khau-tam-thoi-du-dai'
const NEW = 'cau mat khau moi cua toi 2026'
const tag = randomUUID().slice(0, 8)
const createdUserIds: string[] = []
let tempHash: string
let ip = 0

async function createUser(name: string, pending = true) {
  const user = await db.user.create({
    data: {
      username: `${name}-${tag}`,
      email: `${name}-${tag}@test.local`,
      passwordHash: tempHash,
      fullName: `Người dùng ${name}`,
      status: pending ? 'PENDING_ACTIVATION' : 'ACTIVE',
      mustChangePassword: pending,
      isTemporaryPassword: pending,
      temporaryPasswordExpiresAt: pending ? new Date(Date.now() + 72 * 3600 * 1000) : null,
    },
  })
  createdUserIds.push(user.id)
  return user
}

async function login(username: string, password: string) {
  const response = await app.inject({
    method: 'POST',
    url: '/auth/login',
    payload: { username, password },
    headers,
    remoteAddress: `10.9.0.${++ip}`,
  })
  return { status: response.statusCode, token: response.cookies.find((c) => c.name === SESSION_COOKIE)?.value ?? '' }
}

const post = (url: string, token: string, payload: object, withOrigin = true) =>
  app.inject({
    method: 'POST',
    url,
    payload,
    cookies: token ? { [SESSION_COOKIE]: token } : {},
    headers: withOrigin ? headers : {},
    remoteAddress: `10.9.1.${++ip % 250}`,
  })

const me = (token: string) => app.inject({ method: 'GET', url: '/auth/me', cookies: { [SESSION_COOKIE]: token } })
const issueMessages = (response: { json: () => { issues?: { message: string }[] } }) =>
  (response.json().issues ?? []).map((issue) => issue.message).join(' | ')

/** Gửi `send` rồi lưu `data` vào tài khoản đúng lúc yêu cầu đó đã đọc xong và đang chờ ghi. */
async function changedMeanwhile(userId: string, data: { status?: 'LOCKED'; passwordHash?: string }, send: () => ReturnType<typeof post>) {
  let response: Promise<Awaited<ReturnType<typeof post>>> | undefined
  let answered = false
  await db.$transaction(
    async (tx) => {
      await tx.user.update({ where: { id: userId }, data })
      response = send().then((res) => {
        answered = true
        return res
      })
      // Trong một giao dịch, pg_stat_activity giữ danh sách kết nối của lần đọc đầu nên không thấy kết nối mở sau đó; pg_locks thì luôn mới.
      const waiting = async () => (await tx.$queryRaw<unknown[]>`SELECT 1 FROM pg_locks WHERE NOT granted AND pg_backend_pid() = ANY(pg_blocking_pids(pid))`).length > 0
      // Trả lời sớm thì để bài so mã trạng thái; không trả lời cũng không chờ ghi thì báo lỗi, đừng giữ khóa làm treo cả tệp.
      for (let tries = 0; !answered && !(await waiting()); tries++) {
        if (tries > 150) throw new Error('Yêu cầu chưa trả lời mà cũng chưa chờ ghi')
        await new Promise((resolve) => setTimeout(resolve, 20))
      }
    },
    { timeout: 20_000 },
  )
  return (await response!).statusCode
}

beforeAll(async () => {
  tempHash = await hashPassword(TEMP)
  await app.ready()
})

afterAll(async () => {
  await db.auditLog.deleteMany({ where: { actorId: { in: createdUserIds } } })
  await db.session.deleteMany({ where: { userId: { in: createdUserIds } } })
  await db.user.deleteMany({ where: { id: { in: createdUserIds } } })
  await app.close()
  await db.$disconnect()
})

describe('password policy (SEC-11)', () => {
  it('accepts long passphrases with spaces and Vietnamese, without forcing character mixes', () => {
    expect(passwordProblems('đây là cụm mật khẩu của tôi', 'member.a')).toEqual([])
    expect(passwordProblems(NEW, 'member.a')).toEqual([])
  })

  it('rejects short, too long, common, repetitive and username-based passwords', () => {
    expect(passwordProblems('mưa rơi', 'x').join()).toContain('ít nhất 8')
    expect(passwordProblems('mưa rơi!', 'x')).toEqual([])
    const own = newPasswordSchema({ username: 'han', email: 'han.2300001234@st.umt.edu.vn' })
    expect(own.safeParse({ newPassword: '2300001234', confirmPassword: '2300001234' }).success).toBe(false)
    expect(passwordProblems('x'.repeat(129), 'u').join()).toContain('tối đa 128')
    expect(passwordProblems('Password12345678', 'u').join()).toContain('phổ biến')
    expect(passwordProblems('abcabcabcabcabcabc', 'u').join()).toContain('phổ biến')
    expect(passwordProblems('member.a ngay hom nay', 'member.a').join()).toContain('tên đăng nhập')
  })

  it('blocks the part of the email before @, which is what people sign in with', async () => {
    const user = await createUser('han.le.moi')
    const { token } = await login(user.email, TEMP)
    const guessable = `${user.email.split('@')[0]} vao clb`
    const response = await post('/auth/activate', token, { newPassword: guessable, confirmPassword: guessable })
    expect(response.statusCode).toBe(422)
    expect(issueMessages(response)).toContain('email')
  })

  it('blocks a username inside the password only when the username has 4+ characters; an exact match is always blocked', () => {
    expect(passwordProblems('anh yeu cau mat khau nay', 'anh')).toEqual([])
    expect(passwordProblems('ngay mai em di hoc som', 'em')).toEqual([])
    expect(passwordProblems('nguyen van an 2026 ok', 'nguyen')).not.toEqual([])
    expect(passwordProblems('Thanh.Vien.Moi.2026', 'thanh.vien.moi.2026').join()).toContain('tên đăng nhập')
  })

  it('reads the common-password list from the .txt file, including Vietnamese entries with accents and spaces', () => {
    expect(passwordProblems('Tôi Yêu Việt Nam', 'u').join()).toContain('phổ biến')
    expect(passwordProblems('anhyeuemnhieulam123', 'u').join()).toContain('phổ biến')
  })
})

describe('POST /auth/activate', () => {
  it('keeps a pending account out of every other API until it changes the temporary password', async () => {
    const user = await createUser('pending-gate')
    const { status, token } = await login(user.username, TEMP)
    expect(status).toBe(200)
    // /auth/me vẫn dùng được (web cần biết phải chuyển sang /account/activate).
    expect((await me(token)).json()).toMatchObject({ status: 'PENDING_ACTIVATION', mustChangePassword: true })
    // API cần requireAuth: 403.
    const blocked = await post('/auth/change-password', token, { currentPassword: TEMP, newPassword: NEW, confirmPassword: NEW })
    expect(blocked.statusCode).toBe(403)
  })

  it('rejects a weak, mismatched or unchanged password with 422 naming the unmet rule, and changes nothing', async () => {
    const user = await createUser('weak')
    const { token } = await login(user.username, TEMP)
    const cases = [
      [{ newPassword: 'mưa rơi', confirmPassword: 'mưa rơi' }, 'ít nhất 8'],
      [{ newPassword: '12345678', confirmPassword: '12345678' }, 'phổ biến'],
      [{ newPassword: 'matkhau123456789', confirmPassword: 'matkhau123456789' }, 'phổ biến'],
      [{ newPassword: NEW, confirmPassword: `${NEW}!` }, 'chưa khớp'],
      [{ newPassword: TEMP, confirmPassword: TEMP }, 'khác mật khẩu tạm'],
    ] as const
    for (const [payload, expected] of cases) {
      const response = await post('/auth/activate', token, payload)
      expect(response.statusCode).toBe(422)
      expect(issueMessages(response)).toContain(expected)
    }
    const after = await db.user.findUniqueOrThrow({ where: { id: user.id } })
    expect(after.status).toBe('PENDING_ACTIVATION')
    expect(await verifyPassword(after.passwordHash, TEMP)).toBe(true)
  })

  it('activates, revokes the old session and issues a new one', async () => {
    const user = await createUser('activate')
    const { token: oldToken } = await login(user.username, TEMP)

    const response = await post('/auth/activate', oldToken, { newPassword: NEW, confirmPassword: NEW })
    expect(response.statusCode).toBe(200)
    expect(response.json()).toMatchObject({ status: 'ACTIVE', mustChangePassword: false })
    const newToken = response.cookies.find((c) => c.name === SESSION_COOKIE)?.value ?? ''
    expect(newToken).not.toBe(oldToken)

    expect((await me(oldToken)).statusCode).toBe(401)
    expect((await me(newToken)).statusCode).toBe(200)

    const saved = await db.user.findUniqueOrThrow({ where: { id: user.id } })
    expect(saved).toMatchObject({ status: 'ACTIVE', mustChangePassword: false, isTemporaryPassword: false })
    expect(saved.passwordChangedAt).not.toBeNull()
    expect((await login(user.username, TEMP)).status).toBe(401)
    expect((await login(user.username, NEW)).status).toBe(200)
  })

  it('never overwrites a lock or a new temporary password saved meanwhile (409)', async () => {
    const body = { newPassword: NEW, confirmPassword: NEW }
    const locked = await createUser('khoa-xen-giua')
    const first = await login(locked.username, TEMP)
    expect(await changedMeanwhile(locked.id, { status: 'LOCKED' }, () => post('/auth/activate', first.token, body))).toBe(409)
    expect(await db.user.findUniqueOrThrow({ where: { id: locked.id } })).toMatchObject({ status: 'LOCKED', passwordHash: tempHash, mustChangePassword: true })

    const reissued = await createUser('cap-lai-xen-giua')
    const second = await login(reissued.username, TEMP)
    const other = await hashPassword('mat-khau-tam-vua-cap-lai')
    expect(await changedMeanwhile(reissued.id, { passwordHash: other }, () => post('/auth/activate', second.token, body))).toBe(409)
    expect(await db.user.findUniqueOrThrow({ where: { id: reissued.id } })).toMatchObject({ status: 'PENDING_ACTIVATION', passwordHash: other })
  })

  it('pressed twice activates once, and extra fields change nothing', async () => {
    const user = await createUser('bam-hai-lan')
    const { token } = await login(user.username, TEMP)
    const send = () => post('/auth/activate', token, { newPassword: NEW, confirmPassword: NEW, username: 'khac', fullName: 'Tên khác' })
    const statuses = (await Promise.all([send(), send()])).map((res) => res.statusCode).sort()
    expect(statuses[0]).toBe(200)
    expect([401, 409]).toContain(statuses[1])
    expect(await db.user.findUniqueOrThrow({ where: { id: user.id } })).toMatchObject({ username: user.username, fullName: user.fullName, status: 'ACTIVE' })
    expect(await db.auditLog.count({ where: { targetId: user.id, action: 'auth.activate' } })).toBe(1)
  })

  it('refuses an account that is already active (409), a request without Origin (403) and no session (401)', async () => {
    const active = await createUser('already', false)
    const { token } = await login(active.username, TEMP)
    expect((await post('/auth/activate', token, { newPassword: NEW, confirmPassword: NEW })).statusCode).toBe(409)
    expect((await post('/auth/activate', token, { newPassword: NEW, confirmPassword: NEW }, false)).statusCode).toBe(403)
    expect((await post('/auth/activate', '', { newPassword: NEW, confirmPassword: NEW })).statusCode).toBe(401)
  })
})

describe('góp ý review A4', () => {
  it('blocks an ACTIVE account that still has a temporary password from every API except activation (403)', async () => {
    const user = await createUser('active-temp', false)
    await db.user.update({ where: { id: user.id }, data: { mustChangePassword: true, isTemporaryPassword: true, temporaryPasswordExpiresAt: new Date(Date.now() + 3600_000) } })
    const { token } = await login(user.username, TEMP)
    expect((await me(token)).statusCode).toBe(200)
    const blocked = await post('/auth/change-password', token, { currentPassword: TEMP, newPassword: NEW, confirmPassword: NEW })
    expect(blocked.statusCode).toBe(403)
    const activated = await post('/auth/activate', token, { newPassword: NEW, confirmPassword: NEW })
    expect(activated.statusCode).toBe(200)
    expect(activated.json()).toMatchObject({ status: 'ACTIVE', mustChangePassword: false })
  })

  it('writes an audit row for activation and for a password change, without the password', async () => {
    const user = await createUser('audited')
    const first = await login(user.username, TEMP)
    const activated = await post('/auth/activate', first.token, { newPassword: NEW, confirmPassword: NEW })
    const token = activated.cookies.find((c) => c.name === SESSION_COOKIE)?.value ?? ''
    const NEWER = 'mot cau mat khau khac nua 2027'
    expect((await post('/auth/change-password', token, { currentPassword: NEW, newPassword: NEWER, confirmPassword: NEWER })).statusCode).toBe(204)

    const logs = await db.auditLog.findMany({ where: { targetId: user.id }, orderBy: { createdAt: 'asc' } })
    expect(logs.map((log) => log.action)).toEqual(expect.arrayContaining(['auth.activate', 'auth.password_change']))
    expect(logs.every((log) => log.actorId === user.id && log.category === 'SECURITY')).toBe(true)
    const dump = JSON.stringify(logs)
    for (const secret of [TEMP, NEW, NEWER]) expect(dump).not.toContain(secret)
  })

  it('normalizes passwords to NFC: set with decomposed accents, sign in with precomposed ones', async () => {
    const user = await createUser('nfc')
    const { token } = await login(user.username, TEMP)
    const decomposed = 'mật khẩu có dấu tiếng việt'.normalize('NFD')
    expect((await post('/auth/activate', token, { newPassword: decomposed, confirmPassword: decomposed })).statusCode).toBe(200)
    expect((await login(user.username, decomposed.normalize('NFC'))).status).toBe(200)
    expect((await login(user.username, decomposed)).status).toBe(200)
  })

  it('limits password requests per session, so switching IP does not help (429)', async () => {
    const user = await createUser('limit', false)
    const { token } = await login(user.username, TEMP)
    const statuses: number[] = []
    for (let attempt = 0; attempt < 11; attempt++) {
      // Mật khẩu mới quá ngắn → 422 trước khi so Mật khẩu hiện tại, nên chỉ bộ giới hạn theo phiên chặn được.
      const response = await app.inject({
        method: 'POST',
        url: '/auth/change-password',
        payload: { currentPassword: TEMP, newPassword: 'ngan', confirmPassword: 'ngan' },
        cookies: { [SESSION_COOKIE]: token },
        headers,
        remoteAddress: `10.9.2.${attempt + 1}`, // mỗi lần một IP khác
      })
      statuses.push(response.statusCode)
    }
    expect(statuses.slice(0, 10).every((status) => status === 422)).toBe(true)
    expect(statuses[10]).toBe(429)
  })

  it('counts a wrong current password like a failed login: 5 misses lock the account for 15 minutes (429)', async () => {
    const user = await createUser('guess', false)
    const { token } = await login(user.username, TEMP)
    for (let attempt = 0; attempt < 5; attempt++) {
      const wrong = await post('/auth/change-password', token, { currentPassword: `sai-${attempt}-mat-khau`, newPassword: NEW, confirmPassword: NEW })
      expect(wrong.statusCode).toBe(422)
    }
    // Đúng Mật khẩu hiện tại cũng bị chặn trong 15 phút, đăng nhập cũng vậy.
    const right = await post('/auth/change-password', token, { currentPassword: TEMP, newPassword: NEW, confirmPassword: NEW })
    expect(right.statusCode).toBe(429)
    expect((await login(user.username, TEMP)).status).toBe(401)
    const saved = await db.user.findUniqueOrThrow({ where: { id: user.id } })
    expect(saved.lockoutUntil?.getTime()).toBeGreaterThan(Date.now())
    expect(await verifyPassword(saved.passwordHash, TEMP)).toBe(true)
  })

  it('refuses activation with 403 when the temporary password expired after sign-in, and changes nothing', async () => {
    const user = await createUser('expired')
    const { token } = await login(user.username, TEMP)
    await db.user.update({ where: { id: user.id }, data: { temporaryPasswordExpiresAt: new Date(Date.now() - 1000) } })
    const response = await post('/auth/activate', token, { newPassword: NEW, confirmPassword: NEW })
    expect(response.statusCode).toBe(403)
    expect(response.json().error).toBe('temporary_password_expired')
    const saved = await db.user.findUniqueOrThrow({ where: { id: user.id } })
    expect(saved.status).toBe('PENDING_ACTIVATION')
    expect(await verifyPassword(saved.passwordHash, TEMP)).toBe(true)
  })

  it('never overwrites a lock or a re-issued password that lands while the new password is being saved (409)', async () => {
    // Giữ khóa dòng để lệnh lưu mật khẩu phải chờ, rồi mới ghi việc của quản trị viên.
    const race = async (userId: string, send: () => ReturnType<typeof post>, data: { status: 'LOCKED' } | { passwordHash: string }) => {
      const sent: ReturnType<typeof post>[] = []
      await db.$transaction(
        async (tx) => {
          await tx.$queryRaw`SELECT id FROM users WHERE id = ${userId} FOR UPDATE`
          sent.push(send())
          await new Promise((resolve) => setTimeout(resolve, 700))
          await tx.user.update({ where: { id: userId }, data })
        },
        { timeout: 10_000 },
      )
      return (await sent[0]!).statusCode
    }
    const pending = await createUser('race-lock')
    const first = await login(pending.username, TEMP)
    expect(await race(pending.id, () => post('/auth/activate', first.token, { newPassword: NEW, confirmPassword: NEW }), { status: 'LOCKED' })).toBe(409)
    expect(await db.user.findUniqueOrThrow({ where: { id: pending.id } })).toMatchObject({ status: 'LOCKED', passwordHash: pending.passwordHash })

    const active = await createUser('race-reissue', false)
    const second = await login(active.username, TEMP)
    const reissued = await hashPassword('mat-khau-tam-vua-cap-lai')
    const change = () => post('/auth/change-password', second.token, { currentPassword: TEMP, newPassword: NEW, confirmPassword: NEW })
    expect(await race(active.id, change, { passwordHash: reissued })).toBe(409)
    expect((await db.user.findUniqueOrThrow({ where: { id: active.id } })).passwordHash).toBe(reissued)
  })

  it('clears every temporary-password flag after a password change', async () => {
    const user = await createUser('flags', false)
    await db.user.update({ where: { id: user.id }, data: { isTemporaryPassword: true, temporaryPasswordExpiresAt: new Date(Date.now() + 3600_000) } })
    const { token } = await login(user.username, TEMP)
    expect((await post('/auth/change-password', token, { currentPassword: TEMP, newPassword: NEW, confirmPassword: NEW })).statusCode).toBe(204)
    const saved = await db.user.findUniqueOrThrow({ where: { id: user.id } })
    expect(saved).toMatchObject({ mustChangePassword: false, isTemporaryPassword: false, temporaryPasswordExpiresAt: null })
  })

  it('accepts a 128-character passphrase outside the BMP (emoji) at activation and at sign-in', async () => {
    const user = await createUser('emoji')
    const { token } = await login(user.username, TEMP)
    const emoji = Array.from({ length: 128 }, (_, i) => String.fromCodePoint(0x1f400 + i)).join('') // 128 ký tự, 256 đơn vị UTF-16
    expect((await post('/auth/activate', token, { newPassword: emoji, confirmPassword: emoji })).statusCode).toBe(200)
    expect((await login(user.username, emoji)).status).toBe(200)
  })
})

describe('POST /auth/change-password', () => {
  it('never overwrites a lock or a new temporary password saved meanwhile (409)', async () => {
    const body = { currentPassword: TEMP, newPassword: NEW, confirmPassword: NEW }
    const locked = await createUser('doi-khoa', false)
    const first = await login(locked.username, TEMP)
    expect(await changedMeanwhile(locked.id, { status: 'LOCKED' }, () => post('/auth/change-password', first.token, body))).toBe(409)
    expect(await db.user.findUniqueOrThrow({ where: { id: locked.id } })).toMatchObject({ status: 'LOCKED', passwordHash: tempHash })

    const reissued = await createUser('doi-cap-lai', false)
    const second = await login(reissued.username, TEMP)
    const other = await hashPassword('mat-khau-tam-vua-cap-lai')
    expect(await changedMeanwhile(reissued.id, { passwordHash: other }, () => post('/auth/change-password', second.token, body))).toBe(409)
    expect((await db.user.findUniqueOrThrow({ where: { id: reissued.id } })).passwordHash).toBe(other)
  })

  it('compares at most 5 current passwords when 8 arrive together, and logs each of them', async () => {
    const user = await createUser('doi-don', false)
    const { token } = await login(user.username, TEMP)
    const guess = (i: number) => post('/auth/change-password', token, { currentPassword: `sai-mat-khau-${i}`, newPassword: NEW, confirmPassword: NEW })
    const statuses = (await Promise.all(Array.from({ length: 8 }, (_, i) => guess(i)))).map((res) => res.statusCode).sort()
    expect(statuses).toEqual([...Array(5).fill(422), ...Array(3).fill(429)])
    expect(await db.auditLog.count({ where: { targetId: user.id, action: 'auth.password_change', result: 'FAILURE' } })).toBe(8)
  })

  it('still works for someone whose pending BOARD role ran out before two-factor was set up', async () => {
    const user = await createUser('vai-qua-han', false)
    const day = 24 * 3600 * 1000
    const role = await db.userRole.create({
      data: { userId: user.id, role: 'BOARD', status: 'PENDING', startsAt: new Date(Date.now() - 9 * day), expiresAt: new Date(Date.now() - day), reason: 'Nhiệm kỳ cũ' },
    })
    const { token } = await login(user.username, TEMP)
    expect((await me(token)).json()).toMatchObject({ twoFactor: null, twoFactorVerified: true, privilegedRole: null })
    expect((await post('/auth/change-password', token, { currentPassword: TEMP, newPassword: NEW, confirmPassword: NEW })).statusCode).toBe(204)
    await db.userRole.delete({ where: { id: role.id } })
  })

  it('signs out every other session but keeps the current one', async () => {
    const user = await createUser('change', false)
    const browserA = (await login(user.username, TEMP)).token
    const browserB = (await login(user.username, TEMP)).token

    const response = await post('/auth/change-password', browserA, {
      currentPassword: TEMP,
      newPassword: NEW,
      confirmPassword: NEW,
    })
    expect(response.statusCode).toBe(204)
    expect((await me(browserA)).statusCode).toBe(200)
    expect((await me(browserB)).statusCode).toBe(401)
    expect((await login(user.username, NEW)).status).toBe(200)
  })

  it('rejects a wrong current password (422) and keeps the old password working', async () => {
    const user = await createUser('wrong-current', false)
    const { token } = await login(user.username, TEMP)
    const response = await post('/auth/change-password', token, {
      currentPassword: 'khong-phai-mat-khau-hien-tai',
      newPassword: NEW,
      confirmPassword: NEW,
    })
    expect(response.statusCode).toBe(422)
    expect(issueMessages(response)).toContain('hiện tại không đúng')
    expect((await login(user.username, TEMP)).status).toBe(200)
    expect((await me(token)).statusCode).toBe(200)
  })

  it('rejects reusing the current password and requires a session', async () => {
    const user = await createUser('same', false)
    const { token } = await login(user.username, TEMP)
    const same = await post('/auth/change-password', token, { currentPassword: TEMP, newPassword: TEMP, confirmPassword: TEMP })
    expect(same.statusCode).toBe(422)
    expect((await post('/auth/change-password', '', { currentPassword: TEMP, newPassword: NEW, confirmPassword: NEW })).statusCode).toBe(401)
  })

  it('rejects a request without Origin (403) and keeps the old password', async () => {
    const user = await createUser('no-origin', false)
    const { token } = await login(user.username, TEMP)
    const response = await post('/auth/change-password', token, { currentPassword: TEMP, newPassword: NEW, confirmPassword: NEW }, false)
    expect(response.statusCode).toBe(403)
    expect((await login(user.username, TEMP)).status).toBe(200)
  })
})
