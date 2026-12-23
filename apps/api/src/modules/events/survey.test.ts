import { randomUUID } from 'node:crypto'

import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { buildApp } from '../../app.js'
import { loadConfig } from '../../config.js'
import { db } from '../../db/client.js'
import type { Prisma } from '../../db/generated/client.js'
import type { AuthUser } from '../auth/rbac.js'

/** Khảo sát cuối buổi: mở mã để chiếu, trả lời không cần đăng nhập, góp ý một lần, không dò được ai chấm gì. */
const tag = randomUUID().slice(0, 8)
const HOUR = 3_600_000
const DAY = 24 * HOUR

type Key = 'manager' | 'outsider' | 'member'
const users = {} as Record<Key, AuthUser>
const departmentIds: string[] = []
const eventIds: string[] = []
let app: ReturnType<typeof buildApp>
const logs: string[] = []

async function call(user: Key | null, method: 'GET' | 'POST', url: string, payload?: Record<string, unknown>) {
  const response = await app.inject({
    method,
    url,
    headers: { origin: 'http://localhost:5173', ...(user ? { 'x-test-user': user } : {}) },
    ...(payload && { payload }),
  })
  return { status: response.statusCode, body: response.json() }
}
async function newEvent(data: Partial<Prisma.EventUncheckedCreateInput> = {}) {
  const event = await db.event.create({
    data: {
      title: `Buổi khảo sát ${tag}`, slug: `ks-${randomUUID()}`, description: 'x', eventType: 'Workshop', status: 'PUBLISHED', audience: 'PUBLIC', capacity: 40,
      departmentId: departmentIds[0]!, createdById: users.manager.id, startAt: new Date(Date.now() - 2 * HOUR), endAt: new Date(Date.now() - HOUR), ...data,
    },
  })
  eventIds.push(event.id)
  return event.id
}
/** Mở chiếu rồi lấy mã trong link. */
async function openToken(eventId: string) {
  expect((await call('manager', 'POST', `/admin/events/${eventId}/survey/open`)).status).toBe(200)
  return (await db.event.findUniqueOrThrow({ where: { id: eventId } })).surveyToken!
}

beforeAll(async () => {
  app = buildApp(loadConfig({ NODE_ENV: 'test' }), { logStream: { write: (line) => void logs.push(line) } })
  app.addHook('onRequest', async (request) => {
    request.user = users[request.headers['x-test-user'] as Key] ?? null
  })
  await app.ready()
  for (const code of ['a', 'b']) departmentIds.push((await db.department.create({ data: { name: `Ban ${code} ${tag}`, code: `ks-${code}-${tag}` } })).id)
  for (const key of ['manager', 'outsider', 'member'] as const) {
    const departmentId = departmentIds[key === 'outsider' ? 1 : 0]!
    const user = await db.user.create({
      data: { username: `ks-${key}-${tag}`, email: `ks-${key}-${tag}@test.local`, passwordHash: 'khong-dung', fullName: `Người ${key}`, status: 'ACTIVE', departmentId },
    })
    users[key] = { id: user.id, departmentId, roles: [{ role: 'MEMBER', departmentId }, ...(key === 'member' ? [] : [{ role: 'DEPARTMENT_MANAGER' as const, departmentId }])] }
  }
})

afterAll(async () => {
  const userIds = Object.values(users).map((user) => user.id)
  await db.auditLog.deleteMany({ where: { actorId: { in: userIds } } })
  await db.eventRegistration.deleteMany({ where: { eventId: { in: eventIds } } })
  await db.event.deleteMany({ where: { id: { in: eventIds } } })
  await db.user.deleteMany({ where: { id: { in: userIds } } })
  await db.department.deleteMany({ where: { id: { in: departmentIds } } })
  await app.close()
  await db.$disconnect()
})

describe('chiếu khảo sát', () => {
  it('mở lại vẫn mã cũ, đếm số bạn đã trả lời; thành viên 403, quản lý ban khác 404', async () => {
    const eventId = await newEvent()
    const token = await openToken(eventId)
    expect(await openToken(eventId)).toBe(token)
    await call(null, 'POST', '/public/surveys', { token, rating: 4 })
    expect((await call('manager', 'GET', `/admin/events/${eventId}/survey/screen`)).body).toEqual({ answered: 1 })
    expect((await call('member', 'POST', `/admin/events/${eventId}/survey/open`)).status).toBe(403)
    expect((await call('outsider', 'POST', `/admin/events/${eventId}/survey/open`)).status).toBe(404)
    expect((await call('outsider', 'GET', `/admin/events/${eventId}/survey/screen`)).status).toBe(404)
  })

  it('tắt khảo sát, buổi nội bộ hay chưa bắt đầu thì không mở được (409)', async () => {
    for (const data of [{ surveyEnabled: false }, { audience: 'DEPARTMENT' as const }, { startAt: new Date(Date.now() + HOUR), endAt: new Date(Date.now() + 2 * HOUR) }]) {
      expect((await call('manager', 'POST', `/admin/events/${await newEvent(data)}/survey/open`)).status).toBe(409)
    }
  })
})

describe('trả lời từ mã', () => {
  it('khách chấm rồi góp ý một lần; góp ý lần hai 409, mã lạ 404, điểm sai 422', async () => {
    const eventId = await newEvent()
    const token = await openToken(eventId)
    expect((await call(null, 'POST', '/public/surveys/lookup', { token })).body).toEqual({ title: `Buổi khảo sát ${tag}`, answered: false })
    const answer = await call(null, 'POST', '/public/surveys', { token, rating: 5 })
    expect(answer.status).toBe(201)
    const comment = { responseId: answer.body.responseId, comment: 'Thêm giờ thực hành' }
    expect((await call(null, 'POST', '/public/surveys/comment', comment)).status).toBe(200)
    expect((await call(null, 'POST', '/public/surveys/comment', comment)).status).toBe(409)
    expect((await call(null, 'POST', '/public/surveys/comment', { ...comment, responseId: randomUUID() })).status).toBe(404)
    expect(await db.surveyResponse.findMany({ where: { eventId }, select: { rating: true, comment: true } })).toEqual([{ rating: 5, comment: 'Thêm giờ thực hành' }])
    expect((await call(null, 'POST', '/public/surveys', { token: 'KHONGCO', rating: 5 })).status).toBe(404)
    expect((await call(null, 'POST', '/public/surveys', { token, rating: 6 })).status).toBe(422)
  })

  it('thành viên đang đăng nhập chỉ một câu dù bấm hai lần cùng lúc hay chấm lại trong portal', async () => {
    const eventId = await newEvent()
    const token = await openToken(eventId)
    await db.eventRegistration.create({ data: { eventId, userId: users.member.id, registrationCode: randomUUID(), attendanceStatus: 'PRESENT' } })
    const both = await Promise.all([3, 4].map((rating) => call('member', 'POST', '/public/surveys', { token, rating })))
    expect(both.map((response) => response.status).sort()).toEqual([201, 409])
    expect((await call('member', 'POST', `/portal/events/${eventId}/survey`, { rating: 1 })).status).toBe(409)
    expect((await call('member', 'POST', '/public/surveys/lookup', { token })).body.answered).toBe(true)
    // Phiên chưa nhập mã 2 lớp thì coi như khách, không đọc gì của tài khoản.
    users.member.pendingTwoFactor = true
    expect((await call('member', 'POST', '/public/surveys/lookup', { token })).body.answered).toBe(false)
    delete users.member.pendingTwoFactor
    expect(await db.surveyResponse.count({ where: { eventId } })).toBe(1)
  })

  it('quá 7 ngày sau buổi thì khép lại (409)', async () => {
    const eventId = await newEvent({ startAt: new Date(Date.now() - 9 * DAY), endAt: new Date(Date.now() - 8 * DAY), surveyToken: `cu-${tag}` })
    expect((await call(null, 'POST', '/public/surveys/lookup', { token: `cu-${tag}` })).status).toBe(409)
    expect((await call(null, 'POST', '/public/surveys', { token: `cu-${tag}`, rating: 5 })).status).toBe(409)
    expect(await db.surveyResponse.count({ where: { eventId } })).toBe(0)
  })
})

describe('không nối được câu trả lời về người', () => {
  it('thứ tự dòng trong bảng theo mã ngẫu nhiên, không theo thứ tự gửi; mã không vào log hay audit', async () => {
    const eventId = await newEvent()
    const token = await openToken(eventId)
    for (const rating of [1, 2, 3, 4, 5, 1, 2, 3]) await call(null, 'POST', '/public/surveys', { token, rating })
    // Đọc theo vị trí lưu và số giao dịch: nếu còn thứ tự gửi thì hai cột này sẽ để lộ.
    const rows = await db.$queryRaw<{ id: string; tx: string }[]>`SELECT id, xmin::text AS tx FROM survey_responses WHERE "eventId" = ${eventId} ORDER BY ctid`
    expect(rows).toHaveLength(8)
    expect(rows.map((row) => row.id)).toEqual(rows.map((row) => row.id).sort())
    expect(new Set(rows.map((row) => row.tx)).size).toBe(1)
    expect(logs.join('')).not.toContain(token)
    expect(JSON.stringify(await db.auditLog.findMany({ where: { targetId: eventId } }))).not.toContain(token)
  })
})
