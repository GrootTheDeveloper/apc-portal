import { randomUUID } from 'node:crypto'

import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { buildApp } from '../../app.js'
import { loadConfig } from '../../config.js'
import { db } from '../../db/client.js'
import { createSession, SESSION_COOKIE } from '../auth/session.js'

/** /portal/me/alumni: câu trả lời khi ra trường. */
const tag = randomUUID().slice(0, 8)
const config = loadConfig({ NODE_ENV: 'test' })
const app = buildApp(config)
const URL = '/portal/me/alumni'
const userIds: string[] = []
const tokens = { alumna: '', member: '' }
let userId = ''

const call = (method: 'GET' | 'POST', payload?: object, as?: keyof typeof tokens) =>
  app.inject({ method, url: URL, headers: { origin: config.WEB_URL }, ...(as ? { cookies: { [SESSION_COOKIE]: tokens[as] } } : {}), ...(payload ? { payload } : {}) })
const consents = async () =>
  (await db.consentRecord.findMany({ where: { subjectType: 'USER', subjectId: userId, revokedAt: null }, select: { purpose: true } })).map((row) => row.purpose).sort()

const YES = { keep: true, helpWith: ['TALK', 'MENTOR', 'TALK'], contactEmail: ` Rieng-${tag}@Test.local `, currentJob: 'Lập trình viên', currentCity: '', showOnWeb: true }

beforeAll(async () => {
  const make = async (key: string, memberStatus: 'ACTIVE' | 'ALUMNI') => {
    const { id } = await db.user.create({
      data: { username: `rt-${key}-${tag}`, email: `rt-${key}-${tag}@test.local`, passwordHash: 'khong-dung', fullName: `Bạn ${key}`, cohort: 'Khóa 1', status: 'ACTIVE', mustChangePassword: false, memberStatus },
    })
    userIds.push(id)
    return { id, token: (await createSession(id, { ipAddress: '127.0.0.1', userAgent: undefined })).token }
  }
  const alumna = await make('a', 'ALUMNI')
  userId = alumna.id
  tokens.alumna = alumna.token
  tokens.member = (await make('b', 'ACTIVE')).token
  await app.ready()
})
afterAll(async () => {
  await db.contact.deleteMany({ where: { userId: { in: userIds } } })
  await db.consentRecord.deleteMany({ where: { subjectId: { in: userIds } } })
  await db.auditLog.deleteMany({ where: { actorId: { in: userIds } } })
  await db.session.deleteMany({ where: { userId: { in: userIds } } })
  await db.user.deleteMany({ where: { id: { in: userIds } } })
  await app.close()
  await db.$disconnect()
})

describe('/portal/me/alumni', () => {
  it('chưa đăng nhập thì 401, còn đang sinh hoạt thì 403', async () => {
    expect((await call('GET')).statusCode).toBe(401)
    expect((await call('GET', undefined, 'member')).statusCode).toBe(403)
    expect((await call('POST', { keep: false }, 'member')).statusCode).toBe(403)
  })

  it('giữ liên lạc: lưu câu trả lời, ghi đồng ý, email chỉ nằm ở hồ sơ của mình', async () => {
    expect((await call('GET', undefined, 'alumna')).json()).toMatchObject({ answeredAt: null, keep: false, helpWith: [], showOnWeb: false })
    // Bấm hai lần cùng lúc vẫn chỉ có một liên hệ và một dòng đồng ý mỗi loại.
    const answers = await Promise.all([call('POST', YES, 'alumna'), call('POST', YES, 'alumna')])
    expect(answers.map((response) => response.statusCode)).toEqual([200, 200])
    expect(answers[0]!.json()).toMatchObject({ answeredAt: expect.any(String), keep: true, helpWith: ['TALK', 'MENTOR'], contactEmail: `rieng-${tag}@test.local`, currentJob: 'Lập trình viên', currentCity: null, showOnWeb: true })
    expect(await db.contact.findUniqueOrThrow({ where: { userId } })).toMatchObject({ fullName: 'Bạn a', cohort: 'Khóa 1', groups: ['ALUMNI'], email: null, doNotContactAt: null })
    expect(await consents()).toEqual(['CONTACT_KEEP', 'PUBLIC_NAME', 'PUBLIC_PHOTO'])
  })

  it('đang cho xem cả hồ sơ thì vẫn giữ cả hồ sơ, bỏ chọn thì ẩn hết', async () => {
    await db.consentRecord.create({ data: { subjectType: 'USER', subjectId: userId, purpose: 'PUBLIC_PROFILE', policyVersion: 'x' } })
    await call('POST', YES, 'alumna')
    expect(await consents()).toEqual(['CONTACT_KEEP', 'PUBLIC_NAME', 'PUBLIC_PHOTO', 'PUBLIC_PROFILE'])
    await call('POST', { ...YES, showOnWeb: false }, 'alumna')
    expect(await consents()).toEqual(['CONTACT_KEEP'])
  })

  it('thiếu email hoặc việc đang làm thì 422, gửi thừa trường cũng 422', async () => {
    const paths = async (payload: object) => {
      const response = await call('POST', payload, 'alumna')
      expect(response.statusCode).toBe(422)
      return response.json().issues.map((issue: { path: string[] }) => issue.path.join('.'))
    }
    expect(await paths({ ...YES, contactEmail: 'chua-dung', currentJob: ' ' })).toEqual(['contactEmail', 'currentJob'])
    await paths({ ...YES, memberStatus: 'ACTIVE' })
  })

  it('đổi ý không giữ liên lạc: rút đồng ý, bỏ những gì đã kể, không nhắn nữa', async () => {
    expect((await call('POST', { keep: false }, 'alumna')).json()).toMatchObject({ keep: false, helpWith: [], currentJob: null })
    expect(await db.contact.findUniqueOrThrow({ where: { userId } })).toMatchObject({ helpWith: [], currentJob: null, currentCity: null, doNotContactAt: expect.any(Date), answeredAt: expect.any(Date) })
    expect(await consents()).toEqual([])
  })
})
