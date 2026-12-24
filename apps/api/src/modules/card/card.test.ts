import { randomUUID } from 'node:crypto'

import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { buildApp } from '../../app.js'
import { loadConfig } from '../../config.js'
import { db } from '../../db/client.js'
import { genOf } from '../../lib/clubYear.js'
import type { AuthUser } from '../auth/rbac.js'
import { recordConsent } from '../consent/service.js'
import { createMemoryStorage } from '../files/storage.js'

// Thẻ thành viên của chính mình. Đăng nhập giả bằng header `x-test-user`.
const tag = randomUUID().slice(0, 8)
const { storage } = createMemoryStorage()
const app = buildApp(loadConfig({ NODE_ENV: 'test' }), { storage })
const users = {} as Record<'me' | 'other', AuthUser>
app.addHook('onRequest', async (request) => {
  const key = request.headers['x-test-user'] as 'me' | 'other' | undefined
  request.user = key ? users[key] : null
})

let departmentId: string
const userIds: string[] = []

const call = (user: 'me' | 'other' | null, method: 'GET' | 'POST' | 'PUT', url: string, payload?: object) =>
  app.inject({
    method,
    url,
    ...(payload ? { payload } : {}),
    headers: { origin: 'http://localhost:5173', ...(user ? { 'x-test-user': user } : {}) },
  })

const consent = (userId: string, purpose: 'PUBLIC_NAME') =>
  db.$transaction((tx) => recordConsent(tx, { subjectType: 'USER', subjectId: userId, purpose }))

const lookup = (code: string) => call(null, 'POST', '/public/members/by-code', { code })

async function makeUser(key: 'me' | 'other') {
  const user = await db.user.create({
    data: {
      username: `the-${key}-${tag}`,
      email: `the-${key}-${tag}@test.local`,
      passwordHash: 'hash',
      fullName: `Người ${key} ${tag}`,
      studentId: `MSSV-${key}-${tag}`,
      phoneNumber: `0900-${key}-${tag}`,
      faculty: 'Khoa Công nghệ',
      cohort: 'K2026',
      skills: ['Thiết kế'],
      status: 'ACTIVE',
      mustChangePassword: false,
      departmentId,
    },
  })
  userIds.push(user.id)
  users[key] = { id: user.id, departmentId, roles: [{ role: 'MEMBER', departmentId }] }
  return user.id
}

async function openCard(user: 'me' | 'other') {
  const response = await call(user, 'GET', '/portal/me/card')
  expect(response.statusCode).toBe(200)
  return response.json<{ shareUrl: string | null; qrSvg: string | null }>()
}
const codeOf = (shareUrl: string | null) => shareUrl!.split('/m/')[1]!

beforeAll(async () => {
  await app.ready()
  departmentId = (await db.department.create({ data: { name: `Ban thẻ ${tag}`, code: `the-${tag}` } })).id
  await makeUser('me')
  await makeUser('other')
})

afterAll(async () => {
  await db.consentRecord.deleteMany({ where: { subjectId: { in: userIds } } })
  await db.faceCard.deleteMany({ where: { userId: { in: userIds } } })
  await db.auditLog.deleteMany({ where: { actorId: { in: userIds } } })
  await db.userRole.deleteMany({ where: { userId: { in: userIds } } })
  await db.user.deleteMany({ where: { id: { in: userIds } } })
  await db.department.delete({ where: { id: departmentId } })
  await app.close()
})

describe('GET /portal/me/card', () => {
  it('trang đang ẩn thì chưa có mã QR và xem thẻ không ghi gì', async () => {
    expect(await openCard('me')).toMatchObject({ shareCode: null, shareUrl: null, qrSvg: null })
    expect((await db.user.findUniqueOrThrow({ where: { id: users.me.id } })).shareCode).toBeNull()
  })

  it('bật trang thì có mã QR, giữ nguyên mã giữa hai lần mở, tắt rồi bật lại vẫn mã cũ', async () => {
    const setLevel = async (level: string) => expect((await call('me', 'PUT', '/portal/privacy/consents', { level })).statusCode).toBe(200)
    await setLevel('NAME_PHOTO')
    const first = await openCard('me')
    expect(first.shareUrl).toMatch(/^http:\/\/localhost:5173\/m\/[\w-]{10}$/)
    expect(first.qrSvg).toMatch(/^<svg/)
    expect((await openCard('me')).shareUrl).toBe(first.shareUrl)
    await setLevel('OFF')
    expect((await openCard('me')).qrSvg).toBeNull()
    await setLevel('NAME_PHOTO')
    expect((await openCard('me')).shareUrl).toBe(first.shareUrl)
    await setLevel('OFF')
  })

  it('không có MSSV, cho biết vai và khách đang thấy gì', async () => {
    const response = await call('me', 'GET', '/portal/me/card')
    expect(response.json()).toMatchObject({ title: `Ban thẻ ${tag}`, team: `the-${tag}`, avatarCutout: false, cohort: 'K2026', web: { name: false, photo: false, profile: false }, invited: false })
    expect(response.body).not.toContain(`MSSV-me-${tag}`)
  })

  it('gen tính theo đợt tuyển của CLB, bỏ năm không tuyển', () => {
    const gen = (day: string) => genOf(new Date(`${day}T05:00:00Z`))
    expect([gen('2023-10-19'), gen('2025-10-29'), gen('2026-11-01'), gen('2022-10-01'), genOf(null)]).toEqual([1, 2, 3, null, null])
  })

  it('màu thẻ: cố vấn và Ban Chủ nhiệm có màu riêng, không theo ban; người giữ chức có thẻ riêng', async () => {
    const team = async () => (await call('other', 'GET', '/portal/me/card')).json().team
    const lead = async () => (await call('other', 'GET', '/portal/me/card')).json().lead
    const term = { status: 'ACTIVE' as const, startsAt: new Date(0), expiresAt: new Date(Date.now() + 86_400_000), reason: 'test' }
    expect(await lead()).toBe(false)
    const head = await db.userRole.create({ data: { userId: users.other.id, role: 'DEPARTMENT_MANAGER', departmentId, ...term } })
    expect([await team(), await lead()]).toEqual([`the-${tag}`, true])
    await db.userRole.delete({ where: { id: head.id } })
    await db.faceCard.create({ data: { userId: users.other.id, label: 'Ban Cố vấn' } })
    expect([await team(), await lead()]).toEqual(['advisor', true])
    await db.userRole.create({ data: { userId: users.other.id, role: 'BOARD', ...term } })
    expect(await team()).toBe('board')
    await db.userRole.deleteMany({ where: { userId: users.other.id, role: 'BOARD' } })
    await db.faceCard.delete({ where: { userId: users.other.id } })
  })

  it('401 khi chưa đăng nhập', async () => {
    expect((await call(null, 'GET', '/portal/me/card')).statusCode).toBe(401)
  })
})

describe('POST /portal/me/card/rotate', () => {
  it('đổi mã, mã cũ hết hiệu lực, có audit', async () => {
    await consent(users.other.id, 'PUBLIC_NAME')
    const before = codeOf((await openCard('other')).shareUrl)
    expect((await lookup(before)).statusCode).toBe(200)

    const response = await call('other', 'POST', '/portal/me/card/rotate')
    expect(response.statusCode).toBe(200)
    const after = codeOf(response.json().shareUrl)
    expect(after).not.toBe(before)
    expect((await lookup(before)).statusCode).toBe(404)
    expect((await lookup(after)).statusCode).toBe(200)
    expect(await db.auditLog.count({ where: { actorId: users.other.id, action: 'member.card_rotate' } })).toBe(1)
  })

  it('401 khi chưa đăng nhập', async () => {
    expect((await call(null, 'POST', '/portal/me/card/rotate')).statusCode).toBe(401)
  })
})
