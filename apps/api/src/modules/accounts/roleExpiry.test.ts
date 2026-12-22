import { randomUUID } from 'node:crypto'

import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { buildApp } from '../../app.js'
import { loadConfig } from '../../config.js'
import { db } from '../../db/client.js'
import { hashPassword } from '../../lib/password.js'
import { SESSION_COOKIE } from '../auth/session.js'
import { loadAuthUser } from '../auth/service.js'
import { runRoleExpiry } from './roleExpiry.js'
import { passTwoFactor } from '../../../test/twoFactor.js'

// O6 — vai trò hết hạn và cảnh báo 30/7 ngày. Test chỉ đếm email/audit gắn với dòng vai trò do chính test tạo
// (refId/targetId), nên không phụ thuộc dữ liệu khác trong DB.
const config = loadConfig({ NODE_ENV: 'test' })
const app = buildApp(config)
const origin = { origin: config.WEB_URL }
const PASSWORD = 'mat-khau-test-vai-tro-o6'
const tag = randomUUID().slice(0, 8)
const DAY = 24 * 3600 * 1000
const userIds: string[] = []
const roleIds: string[] = []
let passwordHash: string
let ip = 0
let board: { id: string; username: string }
let tech: { id: string; username: string }
let member: { id: string; username: string }
const tokens = { board: '', tech: '', member: '' }

async function createUser(name: string, role?: 'BOARD' | 'TECH_ADMIN') {
  const user = await db.user.create({
    data: { username: `${name}-${tag}`, email: `${name}-${tag}@test.local`, passwordHash, fullName: name, status: 'ACTIVE', mustChangePassword: false },
  })
  userIds.push(user.id)
  if (role) await db.userRole.create({ data: { userId: user.id, role, status: 'ACTIVE', startsAt: new Date(Date.now() - 1000), reason: 'test' } })
  return user
}

/** Dòng TECH_ADMIN của một người giữ mới, hết hạn sau `days` ngày kể từ `base`. */
async function createExpiring(name: string, days: number, base = new Date()) {
  const holder = await createUser(name)
  const row = await db.userRole.create({
    data: { userId: holder.id, role: 'TECH_ADMIN', status: 'ACTIVE', startsAt: new Date(base.getTime() - DAY), expiresAt: new Date(base.getTime() + days * DAY), reason: 'test' },
  })
  roleIds.push(row.id)
  return { holder, row }
}

async function login(username: string) {
  const response = await app.inject({ method: 'POST', url: '/auth/login', payload: { username, password: PASSWORD }, headers: origin, remoteAddress: `10.7.0.${++ip % 250}` })
  return passTwoFactor(response.cookies.find((c) => c.name === SESSION_COOKIE)?.value ?? '')
}

const get = (url: string, token: string) => app.inject({ method: 'GET', url, cookies: token ? { [SESSION_COOKIE]: token } : {}, headers: origin })

const deliveries = (refId: string) => db.notificationDelivery.findMany({ where: { type: 'ROLE_EXPIRING', refType: 'USER_ROLE', refId }, select: { recipient: true } })


beforeAll(async () => {
  passwordHash = await hashPassword(PASSWORD)
  await app.ready()
  board = await createUser('board', 'BOARD')
  tech = await createUser('tech', 'TECH_ADMIN')
  member = await createUser('member')
  tokens.board = await login(board.username)
  tokens.tech = await login(tech.username)
  tokens.member = await login(member.username)
})

afterAll(async () => {
  await db.notificationDelivery.deleteMany({ where: { refType: 'USER_ROLE', refId: { in: roleIds } } })
  await db.auditLog.deleteMany({ where: { OR: [{ actorId: { in: userIds } }, { targetId: { in: [...userIds, ...roleIds] } }] } })
  await db.session.deleteMany({ where: { userId: { in: userIds } } })
  await db.userRole.deleteMany({ where: { userId: { in: userIds } } })
  await db.user.deleteMany({ where: { id: { in: userIds } } })
  await app.close()
  await db.$disconnect()
})

describe('role-expiry job', () => {
  // Mỗi test dùng một ghế riêng của Ban Chủ nhiệm để người giữ vai do tệp test khác tạo không bị tính là người nhận.
  type Seat = 'CHAIR' | 'VICE_STANDING' | 'VICE_ACADEMIC'
  const holdSeat = async (name: string, position: Seat, hours: number, status: 'ACTIVE' | 'PENDING' = 'ACTIVE') => {
    const holder = await createUser(name)
    const row = await db.userRole.create({
      data: { userId: holder.id, role: 'BOARD', position, status, startsAt: new Date(Date.now() - DAY), expiresAt: new Date(Date.now() + hours * 3600 * 1000), reason: 'test' },
    })
    roleIds.push(row.id)
    return { holder, row }
  }
  const statusOf = async (id: string) => (await db.userRole.findUniqueOrThrow({ where: { id } })).status
  const isBoard = async (userId: string) => (await loadAuthUser(userId, { twoFactorVerified: true }))!.roles.some((grant) => grant.role === 'BOARD')

  it('trưởng ban quá hạn thì tắt đúng hạn: hết quyền ngay, tác vụ chuyển EXPIRED và ghi nhật ký một lần', async () => {
    const department = await db.department.create({ data: { name: 'Ban O6', code: `o6-${tag}` } })
    const holder = await createUser('head')
    const row = await db.userRole.create({
      data: { userId: holder.id, role: 'DEPARTMENT_MANAGER', departmentId: department.id, status: 'ACTIVE', startsAt: new Date(Date.now() - DAY), expiresAt: new Date(Date.now() - 3600 * 1000), reason: 'test' },
    })
    roleIds.push(row.id)
    expect((await loadAuthUser(holder.id, { twoFactorVerified: true }))!.roles.map((grant) => grant.role)).toEqual(['MEMBER'])
    await runRoleExpiry(undefined, [row.id])
    await runRoleExpiry(undefined, [row.id])
    expect(await statusOf(row.id)).toBe('EXPIRED')
    expect(await db.auditLog.count({ where: { targetId: row.id, action: 'role.expire' } })).toBe(1)
    await db.userRole.delete({ where: { id: row.id } })
    await db.department.delete({ where: { id: department.id } })
  })

  it('Ban Chủ nhiệm quá hạn mà chưa ai nhận thì vẫn còn quyền, danh sách báo quá hạn', async () => {
    const { holder, row } = await holdSeat('stay', 'CHAIR', -1)
    // Đã giao nhưng người mới chưa bật 2 bước thì chưa tính là đã nhận; người nhận ghế khác cũng không tính.
    await holdSeat('waiting', 'CHAIR', 24 * 200, 'PENDING')
    await holdSeat('other-seat', 'VICE_STANDING', 24 * 200)
    await runRoleExpiry(undefined, [row.id])
    expect(await statusOf(row.id)).toBe('ACTIVE')
    expect(await isBoard(holder.id)).toBe(true)
    const listed = (await get('/admin/accounts/expiring-roles', tokens.board)).json().items
    expect(listed).toContainEqual(expect.objectContaining({ id: row.id, overdue: true }))
  })

  it('có người nhận cùng ghế rồi thì mới tắt, và một người nhận chỉ thay một người', async () => {
    const first = await holdSeat('two-a', 'VICE_ACADEMIC', -2)
    const second = await holdSeat('two-b', 'VICE_ACADEMIC', -1)
    const both = [first.row.id, second.row.id]
    await holdSeat('two-next', 'VICE_ACADEMIC', 24 * 200)
    await runRoleExpiry(undefined, both)
    await runRoleExpiry(undefined, both)
    expect([await statusOf(first.row.id), await statusOf(second.row.id)]).toEqual(['EXPIRED', 'ACTIVE'])
    expect([await isBoard(first.holder.id), await isBoard(second.holder.id)]).toEqual([false, true])

    await holdSeat('two-last', 'VICE_ACADEMIC', 24 * 200)
    await runRoleExpiry(undefined, both)
    expect(await statusOf(second.row.id)).toBe('EXPIRED')
    const row = first.row
    const logs = await db.auditLog.findMany({ where: { targetId: row.id, action: 'role.expire' } })
    expect(logs).toHaveLength(1)
    expect(logs[0]).toMatchObject({ actorType: 'SERVICE', serviceName: 'role-expiry', actorId: null })
  })

  it('vai còn chờ bật 2 bước mà quá hạn thì tắt luôn, và không bị tính là đã có người được thay', async () => {
    const holder = await holdSeat('con-giu', 'VICE_STANDING', -2)
    const waiting = await holdSeat('chua-bat', 'VICE_STANDING', -1, 'PENDING')
    await runRoleExpiry(undefined, [waiting.row.id])
    await runRoleExpiry(undefined, [waiting.row.id])
    expect(await statusOf(waiting.row.id)).toBe('EXPIRED')
    expect(await db.auditLog.count({ where: { targetId: waiting.row.id, action: 'role.expire' } })).toBe(1)

    const before = await holdSeat('chua-bat-nua', 'VICE_STANDING', -1, 'PENDING')
    await holdSeat('nguoi-nhan', 'VICE_STANDING', 24 * 300)
    await runRoleExpiry(undefined, [before.row.id])
    await runRoleExpiry(undefined, [holder.row.id])
    expect(await statusOf(holder.row.id)).toBe('EXPIRED')
  })

  it('warns once at 29 days: holder plus every active BOARD, none on the second run', async () => {
    const now = new Date()
    const { holder, row } = await createExpiring('warn30', 29, now)
    await runRoleExpiry(now, [row.id])
    // Các file test khác có thể tạo/xóa BOARD cùng lúc, nên không so cả tập người nhận mà kiểm:
    // không trùng, có người giữ, có BOARD của file này, và lượt chạy thứ hai không tạo thêm.
    const first = (await deliveries(row.id)).map((d) => d.recipient)
    expect(new Set(first).size).toBe(first.length)
    expect(first).toContain(holder.email)
    expect(first).toContain(`board-${tag}@test.local`)
    await runRoleExpiry(now, [row.id])
    expect(await deliveries(row.id)).toHaveLength(first.length)
  })

  it('sends the 7-day round after the 30-day one, once', async () => {
    const now = new Date()
    const { holder, row } = await createExpiring('warn7', 29, now)
    // Chỉ đếm email gửi người giữ vai trò (lý do như test gia hạn bên dưới).
    const toHolder = async () => (await deliveries(row.id)).filter((d) => d.recipient === holder.email)
    await runRoleExpiry(now, [row.id])
    expect(await toHolder()).toHaveLength(1)
    const later = new Date(now.getTime() + 23 * DAY) // còn 6 ngày
    await runRoleExpiry(later, [row.id])
    expect(await toHolder()).toHaveLength(2)
    await runRoleExpiry(later, [row.id])
    expect(await toHolder()).toHaveLength(2)
    expect(await db.userRole.findUniqueOrThrow({ where: { id: row.id }, select: { warnedLevel: true } })).toEqual({ warnedLevel: 7 })
  })

  it('a row first seen at 6 days gets only the 7-day round, once', async () => {
    const now = new Date()
    const { holder, row } = await createExpiring('first7', 6, now)
    await runRoleExpiry(now, [row.id])
    const first = (await deliveries(row.id)).map((d) => d.recipient)
    expect(first).toContain(holder.email)
    await runRoleExpiry(now, [row.id])
    expect(await deliveries(row.id)).toHaveLength(first.length)
    expect(await db.userRole.findUniqueOrThrow({ where: { id: row.id }, select: { warnedLevel: true } })).toEqual({ warnedLevel: 7 })
  })

  it('warns again at the 30-day mark of a renewed expiry date', async () => {
    const now = new Date()
    const { holder, row } = await createExpiring('renew', 29, now)
    // Chỉ đếm email gửi người giữ vai trò: danh sách BOARD nhận kèm có thể đổi khi file test khác chạy song song.
    const toHolder = async () => (await deliveries(row.id)).filter((d) => d.recipient === holder.email)
    await runRoleExpiry(now, [row.id])
    const size = (await deliveries(row.id)).length
    expect(await toHolder()).toHaveLength(1)
    await db.userRole.update({ where: { id: row.id }, data: { expiresAt: new Date(now.getTime() + 100 * DAY) } })
    await runRoleExpiry(new Date(now.getTime() + 50 * DAY), [row.id]) // còn 50 ngày: chưa tới mốc
    expect(await deliveries(row.id)).toHaveLength(size)
    await runRoleExpiry(new Date(now.getTime() + 75 * DAY), [row.id]) // còn 25 ngày: báo lại mốc 30
    expect(await toHolder()).toHaveLength(2)
  })
})

describe('GET /admin/accounts/expiring-roles', () => {
  it('lets BOARD see expiring privileged roles and hides one once an ACTIVE successor exists', async () => {
    const { holder, row } = await createExpiring('listed', 20)
    const ids = async () => ((await get('/admin/accounts/expiring-roles', tokens.board)).json().items as { id: string }[]).map((item) => item.id)
    const response = await get('/admin/accounts/expiring-roles', tokens.board)
    expect(response.statusCode).toBe(200)
    expect(response.json().items).toContainEqual(expect.objectContaining({ id: row.id, userId: holder.id, role: 'TECH_ADMIN' }))

    const successor = await createUser('successor')
    await db.userRole.create({ data: { userId: successor.id, role: 'TECH_ADMIN', status: 'ACTIVE', startsAt: new Date(), expiresAt: new Date(Date.now() + 200 * DAY), reason: 'kế nhiệm' } })
    expect(await ids()).not.toContain(row.id)
  })

  it('rejects anonymous, member and TECH_ADMIN callers', async () => {
    expect((await get('/admin/accounts/expiring-roles', '')).statusCode).toBe(401)
    expect((await get('/admin/accounts/expiring-roles', tokens.member)).statusCode).toBe(403)
    expect((await get('/admin/accounts/expiring-roles', tokens.tech)).statusCode).toBe(403)
  })
})
