import { randomUUID } from 'node:crypto'

import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { buildApp } from '../../app.js'
import { loadConfig } from '../../config.js'
import { db } from '../../db/client.js'
import { schoolYearOf, schoolYearRange } from '../../lib/clubYear.js'
import { hashPassword } from '../../lib/password.js'
import { vnDay } from '../../lib/vnTime.js'
import { SESSION_COOKIE } from '../auth/session.js'
import { passTwoFactor } from '../../../test/twoFactor.js'

const config = loadConfig({ NODE_ENV: 'test' })
const app = buildApp(config)
const origin = { origin: config.WEB_URL }
const PASSWORD = 'mat-khau-test-hoi-tham'
const tag = randomUUID().slice(0, 8)
const DAY = 86_400_000
const tokens = { board: '', head: '', other: '', member: '' }
const departmentIds: string[] = []
let passwordHash = ''
let ip = 0
let boardId = ''
let headId = ''

async function createUser(name: string, departmentId: string | null, role?: 'BOARD' | 'DEPARTMENT_MANAGER') {
  return db.user.create({
    data: {
      username: `${name}-${tag}`, email: `${name}-${tag}@test.local`, passwordHash, fullName: `Bạn ${name} ${tag}`, phoneNumber: '0900000005', status: 'ACTIVE', mustChangePassword: false, departmentId,
      ...(role ? { roles: { create: { role, departmentId: role === 'BOARD' ? null : departmentId, status: 'ACTIVE', startsAt: new Date(Date.now() - 1000), reason: 'test' } } } : {}),
    },
  })
}

async function login(name: string) {
  const response = await app.inject({ method: 'POST', url: '/auth/login', payload: { username: `${name}-${tag}`, password: PASSWORD }, headers: origin, remoteAddress: `10.42.0.${++ip}` })
  return passTwoFactor(response.cookies.find((cookie) => cookie.name === SESSION_COOKIE)?.value ?? '')
}

const call = (method: 'GET' | 'PATCH', url: string, token: string, payload?: object) =>
  app.inject({ method, url, cookies: token ? { [SESSION_COOKIE]: token } : {}, headers: origin, ...(payload ? { payload } : {}) })
const list = async (token = tokens.board) => (await call('GET', '/admin/follow-ups', token)).json() as { open: any[]; done: any[] }
const waiting = async (id: string, token?: string) => (await list(token)).open.find((item) => item.id === id)
const record = (id: string, payload: object, token = tokens.board) => call('PATCH', `/admin/follow-ups/${id}`, token, payload)

/** Một bạn vắng ba buổi gần nhất. Khoảng cách co lại ở đầu tháng 9 để các buổi luôn nằm trong năm học hiện tại. */
async function quietMember(name: string, departmentId = departmentIds[0]!) {
  const user = await createUser(name, departmentId)
  const step = Math.min(DAY, (Date.now() - schoolYearRange(schoolYearOf(new Date())).from.getTime()) / 10)
  for (const n of [4, 3, 2, 1]) {
    const startAt = new Date(Date.now() - n * step)
    await db.event.create({
      data: {
        title: `Buổi ${tag}`, slug: randomUUID(), description: '', eventType: 'Workshop', status: 'ENDED', departmentId, createdById: boardId, startAt, endAt: startAt, attendanceFinalizedAt: startAt,
        registrations: { create: { userId: user.id, registrationCode: randomUUID(), attendanceStatus: n === 4 ? 'PRESENT' : 'ABSENT' } },
      },
    })
  }
  return user
}
const inDays = (days: number) => vnDay(new Date(Date.now() + days * DAY))

beforeAll(async () => {
  passwordHash = await hashPassword(PASSWORD)
  await app.ready()
  for (const name of ['a', 'b']) departmentIds.push((await db.department.create({ data: { name: `Ban ${name} ${tag}`, code: `ht-${name}-${tag}` } })).id)
  boardId = (await createUser('board', null, 'BOARD')).id
  headId = (await createUser('head', departmentIds[0]!, 'DEPARTMENT_MANAGER')).id
  await createUser('other', departmentIds[1]!, 'DEPARTMENT_MANAGER')
  await createUser('member', departmentIds[0]!)
  for (const name of ['board', 'head', 'other', 'member'] as const) tokens[name] = await login(name)
})

afterAll(async () => {
  const users = (await db.user.findMany({ where: { username: { endsWith: `-${tag}` } }, select: { id: true } })).map(({ id }) => id)
  const mine = { in: users }
  await db.auditLog.deleteMany({ where: { OR: [{ actorId: mine }, { targetId: mine }] } })
  await db.memberFollowUp.deleteMany({ where: { userId: mine } })
  await db.memberStatusChange.deleteMany({ where: { userId: mine } })
  await db.eventRegistration.deleteMany({ where: { event: { createdById: boardId } } })
  await db.event.deleteMany({ where: { createdById: boardId } })
  await db.session.deleteMany({ where: { userId: mine } })
  await db.userRole.deleteMany({ where: { userId: mine } })
  await db.user.deleteMany({ where: { id: mine } })
  await db.department.deleteMany({ where: { id: { in: departmentIds } } })
  await app.close()
})

describe('hỏi thăm', () => {
  it('chưa đăng nhập 401, thành viên 403; trưởng ban xem ban mình nhưng không ghi được (403)', async () => {
    const quiet = await quietMember('quyen')
    expect((await call('GET', '/admin/follow-ups', '')).statusCode).toBe(401)
    expect((await call('GET', '/admin/follow-ups', tokens.member)).statusCode).toBe(403)
    expect(await waiting(quiet.id, tokens.head)).toBeTruthy()
    expect(await waiting(quiet.id, tokens.other)).toBeUndefined()
    expect((await record(quiet.id, { updatedAt: null, messaged: true }, tokens.head)).statusCode).toBe(403)
    expect((await record('khong-co', { updatedAt: null, messaged: true })).statusCode).toBe(404)
  })

  it('vắng 3 buổi: hiện các buổi gần nhất, mặc định trưởng ban hỏi thăm; nhắn rồi ghi kết quả có hẹn thì còn trong danh sách', async () => {
    const quiet = await quietMember('ba-buoi')
    const before = await waiting(quiet.id)
    expect(before).toMatchObject({ source: 'ABSENCE', updatedAt: null, messagedAt: null, assignee: { id: headId }, phoneNumber: '0900000005' })
    expect(before.recent.map((item: any) => item.present)).toEqual([true, false, false, false])
    expect(before).not.toHaveProperty('email')

    const messaged = await record(quiet.id, { updatedAt: null, messaged: true })
    expect(messaged.statusCode).toBe(200)
    // Bản đang xem đã cũ, kể cả khi bấm hai lần liền.
    expect((await record(quiet.id, { updatedAt: null, messaged: true })).statusCode).toBe(409)
    expect(await waiting(quiet.id)).toMatchObject({ messagedAt: expect.any(String), assignee: { id: boardId } })

    const { updatedAt } = messaged.json()
    expect((await record(quiet.id, { updatedAt, outcome: 'BUSY_EXAM', note: 'Thi tới giữa tháng', reviewOn: inDays(0) })).json().issues[0].path).toEqual(['reviewOn'])
    expect((await record(quiet.id, { updatedAt })).statusCode).toBe(422)
    expect((await record(quiet.id, { updatedAt, outcome: 'BUSY_EXAM', note: 'Thi tới giữa tháng', reviewOn: inDays(7) })).json()).toMatchObject({ closed: false })
    expect(await waiting(quiet.id)).toMatchObject({ outcome: 'BUSY_EXAM', outcomeNote: 'Thi tới giữa tháng', reviewAt: expect.any(String) })
    // Lời kể của bạn ấy chỉ Ban Chủ nhiệm đọc.
    expect(await waiting(quiet.id, tokens.head)).toMatchObject({ outcome: 'BUSY_EXAM', outcomeNote: null })
    const logs = await db.auditLog.findMany({ where: { targetId: quiet.id, action: 'follow_up.update' } })
    expect(logs).toHaveLength(2)
    expect(JSON.stringify(logs)).not.toContain('giữa tháng')
  })

  it('bạn ấy đã nhờ đừng liên hệ thì không trả số Zalo', async () => {
    const quiet = await quietMember('dung-nhan')
    const contact = await db.contact.create({ data: { userId: quiet.id, fullName: quiet.fullName, groups: [], doNotContactAt: new Date() } })
    expect(await waiting(quiet.id)).toMatchObject({ phoneNumber: null, doNotContact: true })
    expect((await record(quiet.id, { updatedAt: null, messaged: true })).statusCode).toBe(409)
    expect(await db.memberFollowUp.count({ where: { userId: quiet.id } })).toBe(0)
    await db.contact.delete({ where: { id: contact.id } })
  })

  it('không hẹn xem lại thì xong; ghi lại lần nữa thì 409; có mặt lại thì hiện ngày quay lại', async () => {
    const quiet = await quietMember('xong')
    expect((await record(quiet.id, { updatedAt: null, outcome: 'OTHER' })).json()).toMatchObject({ closed: true })
    expect(await waiting(quiet.id)).toBeUndefined()
    const done = async () => (await list(tokens.head)).done.find((item) => item.id === quiet.id)
    expect(await done()).toMatchObject({ outcome: 'OTHER', returnedAt: null, assignee: { id: boardId } })
    expect(await done()).not.toHaveProperty('phoneNumber')
    expect((await list(tokens.other)).done.some((item) => item.id === quiet.id)).toBe(false)
    expect((await record(quiet.id, { updatedAt: null, outcome: 'OTHER' })).statusCode).toBe(409)

    const startAt = new Date()
    await db.event.create({
      data: {
        title: 'Buổi mới', slug: randomUUID(), description: '', eventType: 'Workshop', status: 'ENDED', departmentId: departmentIds[0]!, createdById: boardId, startAt, endAt: startAt, attendanceFinalizedAt: startAt,
        registrations: { create: { userId: quiet.id, registrationCode: randomUUID(), attendanceStatus: 'PRESENT' } },
      },
    })
    expect((await done()).returnedAt).toBe(startAt.toISOString())
  })

  it('muốn nghỉ một kỳ: chuyển tạm nghỉ, có lịch sử và nhật ký, trong cùng một lần lưu', async () => {
    const quiet = await quietMember('nghi')
    const reviewOn = inDays(14)
    expect((await record(quiet.id, { updatedAt: null, outcome: 'WANTS_PAUSE', note: 'Đi thực tập', reviewOn })).json()).toMatchObject({ closed: true })
    expect((await db.user.findUniqueOrThrow({ where: { id: quiet.id } })).memberStatus).toBe('PAUSED')
    const change = await db.memberStatusChange.findFirstOrThrow({ where: { userId: quiet.id } })
    expect(change).toMatchObject({ action: 'PAUSE', note: 'Đi thực tập', appliedAt: expect.any(Date) })
    expect(vnDay(change.returnAt!)).toBe(reviewOn)
    expect((await db.auditLog.findMany({ where: { targetId: quiet.id } })).map((row) => row.action).sort()).toEqual(['follow_up.update', 'member.change_status'])
    expect((await list()).done.find((item) => item.id === quiet.id)).toMatchObject({ outcome: 'WANTS_PAUSE' })
  })

  it('hỏi thăm chính mình thì để người khác ghi (403)', async () => {
    expect((await record(boardId, { updatedAt: null, messaged: true })).statusCode).toBe(403)
  })
})
