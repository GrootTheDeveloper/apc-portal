import { randomUUID } from 'node:crypto'

import * as OTPAuth from 'otpauth'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'

import { passTwoFactor } from '../../../test/twoFactor.js'
import { buildApp } from '../../app.js'
import { loadConfig } from '../../config.js'
import { db } from '../../db/client.js'
import { hashPassword } from '../../lib/password.js'
import { encryptTotpSecret, hashRecoveryCode } from '../../lib/totpCrypto.js'
import { SESSION_COOKIE } from '../auth/session.js'
import { deactivateAccount } from './service.js'

// B6 — khôi phục 2 lớp bằng hai người (RP-14, FLOW-27, AC-10), test với Postgres thật.
const config = loadConfig({ NODE_ENV: 'test' })
const app = buildApp(config)
const PASSWORD = 'mat-khau-test-khoi-phuc-b6'
const CHECK = 'Gặp trực tiếp, đối chiếu thẻ sinh viên'
const OLD_SECRET = 'JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP'
const tag = randomUUID().slice(0, 8)
const userIds: string[] = []
const tokens: Record<string, string> = {}
const ids: Record<string, string> = {}
let passwordHash: string
let target: string
let ip = 0

type RoleName = 'BOARD' | 'TECH_ADMIN' | 'DEPARTMENT_MANAGER'

async function createUser(name: string, role?: RoleName) {
  const user = await db.user.create({
    data: { username: `${name}-${tag}`, email: `${name}-${tag}@test.local`, passwordHash, fullName: name, status: 'ACTIVE', mustChangePassword: false },
  })
  userIds.push(user.id)
  if (role) await db.userRole.create({ data: { userId: user.id, role, status: 'ACTIVE', startsAt: new Date(Date.now() - 1000), reason: 'test' } })
  return user.id
}

/** Bật 2 lớp sẵn cho tài khoản: secret cũ + một mã khôi phục. */
async function enroll(userId: string) {
  await db.user.update({
    where: { id: userId },
    data: { totpSecret: encryptTotpSecret(OLD_SECRET, config.TOTP_ENCRYPTION_KEY), totpEnabledAt: new Date(), totpLastTimeStep: 1n },
  })
  await db.twoFactorRecoveryCode.create({ data: { userId, codeHash: hashRecoveryCode(randomUUID(), config.TOTP_ENCRYPTION_KEY) } })
}

async function call(method: 'GET' | 'POST', url: string, token?: string, body?: object) {
  return app.inject({
    method,
    url,
    headers: { origin: config.WEB_URL },
    remoteAddress: `10.6.0.${++ip % 250}`,
    ...(token ? { cookies: { [SESSION_COOKIE]: token } } : {}),
    ...(body ? { payload: body } : {}),
  })
}

async function login(name: string) {
  const response = await call('POST', '/auth/login', undefined, { username: `${name}-${tag}`, password: PASSWORD })
  expect(response.statusCode).toBe(200)
  return { token: response.cookies.find((cookie) => cookie.name === SESSION_COOKIE)?.value ?? '', me: response.json() }
}

const updatedAt = async (userId: string) => (await db.user.findUniqueOrThrow({ where: { id: userId } })).updatedAt.toISOString()
const request = async (userId: string, token = tokens.board, reason = CHECK) =>
  call('POST', `/admin/accounts/${userId}/two-factor-reset`, token, { reason, updatedAt: await updatedAt(userId) })
const execute = (userId: string, token = tokens.tech) => call('POST', `/admin/accounts/${userId}/two-factor-reset/execute`, token)
const cancel = (userId: string, token = tokens.board, body: object = { reason: 'Đã tìm lại được điện thoại' }) =>
  call('POST', `/admin/accounts/${userId}/two-factor-reset/cancel`, token, body)
const audits = (userId: string, result: 'SUCCESS' | 'FAILURE') =>
  db.auditLog.findMany({ where: { targetId: userId, action: 'auth.two_factor_reset', result }, orderBy: { createdAt: 'asc' } })
const totpEnabled = async (userId: string) => (await db.user.findUniqueOrThrow({ where: { id: userId } })).totpEnabledAt !== null

beforeAll(async () => {
  passwordHash = await hashPassword(PASSWORD)
  for (const [name, role] of [
    ['board', 'BOARD'],
    ['board2', 'BOARD'],
    ['tech', 'TECH_ADMIN'],
    ['tech2', 'TECH_ADMIN'],
    ['manager', 'DEPARTMENT_MANAGER'],
    ['member', undefined],
  ] as const) {
    ids[name] = await createUser(name, role)
    tokens[name] = await passTwoFactor((await login(name)).token)
  }
})

let count = 0
beforeEach(async () => {
  target = await createUser(`target${++count}`, 'BOARD')
  await enroll(target)
})

afterAll(async () => {
  const where = { userId: { in: userIds } }
  await db.twoFactorReset.deleteMany({ where })
  await db.twoFactorRecoveryCode.deleteMany({ where })
  await db.session.deleteMany({ where })
  await db.userRole.deleteMany({ where })
  await db.auditLog.deleteMany({ where: { OR: [{ actorId: { in: userIds } }, { targetId: { in: userIds } }] } })
  await db.user.deleteMany({ where: { id: { in: userIds } } })
  await app.close()
})

describe('khôi phục 2 lớp bằng hai người', () => {
  it('BOARD yêu cầu, TECH_ADMIN thực hiện: mất 2 lớp cũ, phiên cũ 401, vai trò giữ nguyên; thiết lập lại xong dùng lại được quyền', async () => {
    const name = `target${count}`
    const old = await passTwoFactor((await login(name)).token)
    expect((await call('GET', '/admin/accounts', old)).statusCode).toBe(200)

    expect((await request(target)).statusCode).toBe(201)
    // Mới yêu cầu thì chưa có gì thay đổi.
    expect(await totpEnabled(target)).toBe(true)
    expect((await call('GET', '/auth/me', old)).statusCode).toBe(200)

    const list = await call('GET', '/admin/access-control/two-factor-resets', tokens.tech)
    const item = list.json().items.find((row: { user: { id: string } }) => row.user.id === target)
    expect(item).toMatchObject({ identityCheck: CHECK, requestedBy: { id: ids.board } })

    const done = await execute(target)
    expect(done.statusCode).toBe(200)
    expect(done.json()).toEqual({ status: 'DONE', revokedSessions: 1 })

    const user = await db.user.findUniqueOrThrow({ where: { id: target }, include: { roles: true, recoveryCodes: true } })
    expect(user).toMatchObject({ totpSecret: null, totpEnabledAt: null, totpLastTimeStep: null, recoveryCodes: [] })
    expect(user.roles).toHaveLength(1)
    expect(user.roles[0]?.status).toBe('ACTIVE')
    expect(await db.twoFactorReset.findFirst({ where: { userId: target } })).toMatchObject({
      status: 'DONE',
      requestedById: ids.board,
      executedById: ids.tech,
      executedAt: expect.any(Date),
    })
    expect((await call('GET', '/auth/me', old)).statusCode).toBe(401)

    // Đăng nhập lại: bị đưa tới trang thiết lập, chưa gọi được API đặc quyền.
    const again = await login(name)
    expect(again.me.twoFactor).toBe('setup')
    expect((await call('GET', '/admin/accounts', again.token)).statusCode).toBe(403)

    const setup = await call('POST', '/auth/two-factor/setup', again.token, { password: PASSWORD })
    expect(setup.statusCode).toBe(200)
    const { manualKey } = setup.json()
    expect(manualKey).not.toBe(OLD_SECRET)
    const code = new OTPAuth.TOTP({ secret: OTPAuth.Secret.fromBase32(manualKey) }).generate()
    const confirmed = await call('POST', '/auth/two-factor/confirm', again.token, { code })
    expect(confirmed.statusCode).toBe(200)
    expect(confirmed.json().recoveryCodes).toHaveLength(10)
    expect((await call('GET', '/admin/accounts', again.token)).statusCode).toBe(200)
    expect((await call('GET', '/auth/me', again.token)).json().twoFactor).toBeNull()

    // Nhật ký SECURITY cho cả hai bước, có người xác nhận và người thực hiện, không chứa secret.
    const logs = await audits(target, 'SUCCESS')
    expect(logs).toMatchObject([
      { category: 'SECURITY', actorId: ids.board, reason: CHECK, metadata: { stage: 'requested', requestedById: ids.board } },
      { category: 'SECURITY', actorId: ids.tech, metadata: { stage: 'executed', requestedById: ids.board, executedById: ids.tech, revokedSessions: 1 } },
    ])
    const exposed = JSON.stringify(logs) + list.body + done.body
    expect(exposed).not.toContain(OLD_SECRET)
    expect(exposed).not.toMatch(/totpSecret|codeHash/)
  })

  it('tự yêu cầu hoặc tự thực hiện cho chính mình: 403, có nhật ký FAILURE', async () => {
    await enroll(ids.board!)
    await enroll(ids.tech!)
    expect((await request(ids.board!)).statusCode).toBe(403)

    expect((await request(ids.tech!)).statusCode).toBe(201)
    expect((await execute(ids.tech!)).statusCode).toBe(403)
    expect(await totpEnabled(ids.tech!)).toBe(true)
    expect(await audits(ids.board!, 'FAILURE')).toMatchObject([{ category: 'SECURITY', actorId: ids.board, metadata: { stage: 'requested', status: 403 } }])
    expect(await audits(ids.tech!, 'FAILURE')).toMatchObject([{ category: 'SECURITY', actorId: ids.tech, metadata: { stage: 'executed', status: 403 } }])
    // Người khác thực hiện thì được.
    expect((await execute(ids.tech!, tokens.tech2)).statusCode).toBe(200)
    tokens.tech = await passTwoFactor((await login('tech')).token)
  })

  it('người đã xác nhận rồi chuyển sang TECH_ADMIN không tự thực hiện được: 403', async () => {
    await db.twoFactorReset.create({ data: { userId: target, requestedById: ids.tech!, identityCheck: CHECK } })
    expect((await execute(target)).statusCode).toBe(403)
    expect(await totpEnabled(target)).toBe(true)
  })

  it('người xác nhận không còn là BOARD lúc thực hiện: 409', async () => {
    await db.twoFactorReset.create({ data: { userId: target, requestedById: ids.member!, identityCheck: CHECK } })
    expect((await execute(target)).statusCode).toBe(409)
    expect(await totpEnabled(target)).toBe(true)
  })

  it('TECH_ADMIN thực hiện khi chưa có yêu cầu: 409, có nhật ký', async () => {
    expect((await execute(target)).statusCode).toBe(409)
    expect(await totpEnabled(target)).toBe(true)
    expect(await audits(target, 'FAILURE')).toMatchObject([{ category: 'SECURITY', metadata: { stage: 'executed', status: 409 } }])
  })

  it('sai vai trò: 403; chưa đăng nhập: 401', async () => {
    expect((await request(target)).statusCode).toBe(201)
    for (const name of ['manager', 'member', 'tech']) expect((await request(target, tokens[name])).statusCode).toBe(403)
    for (const name of ['manager', 'member', 'board', 'board2']) expect((await execute(target, tokens[name])).statusCode).toBe(403)
    for (const name of ['manager', 'member', 'tech']) expect((await cancel(target, tokens[name])).statusCode).toBe(403)
    for (const name of ['manager', 'member']) {
      expect((await call('GET', '/admin/access-control/two-factor-resets', tokens[name])).statusCode).toBe(403)
    }
    expect((await call('POST', `/admin/accounts/${target}/two-factor-reset/execute`)).statusCode).toBe(401)
    expect(await totpEnabled(target)).toBe(true)
  })

  it('thiếu cách xác minh danh tính: 422; tài khoản chưa bật 2 lớp, không hoạt động hoặc bản cũ: 409; không tồn tại: 404', async () => {
    expect((await request(target, tokens.board, ' ')).statusCode).toBe(422)
    expect((await request(ids.member!)).statusCode).toBe(409)
    const stale = await call('POST', `/admin/accounts/${target}/two-factor-reset`, tokens.board, { reason: CHECK, updatedAt: new Date(0).toISOString() })
    expect(stale.statusCode).toBe(409)
    await db.user.update({ where: { id: target }, data: { status: 'LOCKED' } })
    expect((await request(target)).statusCode).toBe(409)
    const missing = await call('POST', '/admin/accounts/khong-co/two-factor-reset', tokens.board, { reason: CHECK, updatedAt: new Date().toISOString() })
    expect(missing.statusCode).toBe(404)
    expect(await db.twoFactorReset.count({ where: { userId: target } })).toBe(0)
  })

  it('hai BOARD yêu cầu cùng lúc: chỉ một yêu cầu PENDING', async () => {
    const codes = (await Promise.all([request(target), request(target, tokens.board2)])).map((response) => response.statusCode)
    expect(codes.sort()).toEqual([201, 409])
    expect(await db.twoFactorReset.count({ where: { userId: target, status: 'PENDING' } })).toBe(1)
    expect(await audits(target, 'SUCCESS')).toHaveLength(1)
  })

  it('hai TECH_ADMIN thực hiện cùng lúc: chỉ một lần thành công', async () => {
    await request(target)
    const codes = (await Promise.all([execute(target), execute(target, tokens.tech2)])).map((response) => response.statusCode)
    expect(codes.sort()).toEqual([200, 409])
    expect((await audits(target, 'SUCCESS')).filter((row) => (row.metadata as { stage: string }).stage === 'executed')).toHaveLength(1)
  })

  it('BOARD hủy kèm lý do: không thực hiện được nữa, hủy lần hai 409, yêu cầu lại được', async () => {
    await request(target)
    expect((await cancel(target, tokens.board2, {})).statusCode).toBe(422)
    expect((await cancel(target, tokens.board2)).statusCode).toBe(204)
    expect(await db.twoFactorReset.findFirst({ where: { userId: target } })).toMatchObject({ status: 'CANCELLED', cancelledById: ids.board2, cancelReason: 'Đã tìm lại được điện thoại' })
    expect((await execute(target)).statusCode).toBe(409)
    expect((await cancel(target)).statusCode).toBe(409)
    expect(await totpEnabled(target)).toBe(true)
    expect((await request(target)).statusCode).toBe(201)
  })

  it('tài khoản bị khóa sau khi yêu cầu: 409, không xóa gì; ngừng hoạt động thì yêu cầu tự hủy', async () => {
    await request(target)
    await db.user.update({ where: { id: target }, data: { status: 'LOCKED' } })
    expect((await execute(target)).statusCode).toBe(409)
    expect(await totpEnabled(target)).toBe(true)
    expect(await db.twoFactorReset.count({ where: { userId: target, status: 'PENDING' } })).toBe(1)
    await db.$transaction((tx) => deactivateAccount(tx, { service: 'test' }, target, { reason: 'Rời CLB', enforcePrivilegedMinimum: false }))
    expect(await db.twoFactorReset.findFirst({ where: { userId: target } })).toMatchObject({ status: 'CANCELLED', cancelReason: 'Rời CLB' })
  })
})
