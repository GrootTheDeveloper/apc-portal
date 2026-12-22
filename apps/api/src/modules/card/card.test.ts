import { randomUUID } from 'node:crypto'

import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { buildApp } from '../../app.js'
import { loadConfig } from '../../config.js'
import { db } from '../../db/client.js'
import type { AuthUser } from '../auth/rbac.js'
import { recordConsent, revokeConsent } from '../consent/service.js'
import { createMemoryStorage } from '../files/storage.js'

// Thẻ thành viên và hồ sơ công khai theo mã. Đăng nhập giả bằng header `x-test-user`.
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
const fileIds: string[] = []

const call = (user: 'me' | 'other' | null, method: 'GET' | 'POST', url: string, payload?: object) =>
  app.inject({
    method,
    url,
    ...(payload ? { payload } : {}),
    headers: { origin: 'http://localhost:5173', ...(user ? { 'x-test-user': user } : {}) },
  })

const consent = (userId: string, purpose: 'PUBLIC_NAME' | 'PUBLIC_PHOTO' | 'PUBLIC_PROFILE') =>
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
  return response.json<{ shareUrl: string; qrSvg: string }>()
}
const codeOf = (shareUrl: string) => shareUrl.split('/m/')[1]!

beforeAll(async () => {
  await app.ready()
  departmentId = (await db.department.create({ data: { name: `Ban thẻ ${tag}`, code: `the-${tag}` } })).id
  await makeUser('me')
  await makeUser('other')
})

afterAll(async () => {
  await db.consentRecord.deleteMany({ where: { subjectId: { in: userIds } } })
  await db.auditLog.deleteMany({ where: { actorId: { in: userIds } } })
  await db.storedFile.deleteMany({ where: { id: { in: fileIds } } })
  await db.userRole.deleteMany({ where: { userId: { in: userIds } } })
  await db.user.deleteMany({ where: { id: { in: userIds } } })
  await db.department.delete({ where: { id: departmentId } })
  await app.close()
})

describe('GET /portal/me/card', () => {
  it('trả thẻ kèm QR, giữ nguyên mã giữa hai lần mở', async () => {
    const first = await openCard('me')
    expect(first.shareUrl).toMatch(/^http:\/\/localhost:5173\/m\/[\w-]{10}$/)
    expect(first.qrSvg.startsWith('<svg')).toBe(true)
    expect((await openCard('me')).shareUrl).toBe(first.shareUrl)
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

describe('POST /public/members/by-code', () => {
  it('chỉ trả phần đã đồng ý, không lộ email, MSSV, SĐT', async () => {
    const code = codeOf((await openCard('me')).shareUrl)
    await consent(users.me.id, 'PUBLIC_NAME')

    let body = (await lookup(code)).json()
    expect(body).toMatchObject({ fullName: `Người me ${tag}`, faculty: null, cohort: null, skills: [], avatarUrl: null })

    await consent(users.me.id, 'PUBLIC_PROFILE')
    const response = await lookup(code)
    body = response.json()
    expect(body).toMatchObject({ faculty: 'Khoa Công nghệ', cohort: 'K2026', skills: ['Thiết kế'] })
    expect(response.body).not.toContain(`MSSV-me-${tag}`)
    expect(response.body).not.toContain(`the-me-${tag}@test.local`)
    expect(response.body).not.toContain(`0900-me-${tag}`)
  })

  it('mã sai, chưa đồng ý tên và đã INACTIVE đều 404 giống nhau', async () => {
    const wrong = await lookup('khong-co-ma')
    expect(wrong.statusCode).toBe(404)

    const stranger = await db.user.create({
      data: { username: `the-x-${tag}`, email: `the-x-${tag}@test.local`, passwordHash: 'h', fullName: 'Chưa đồng ý', shareCode: `x${tag}`, departmentId },
    })
    userIds.push(stranger.id)
    const noConsent = await lookup(`x${tag}`)
    expect(noConsent.statusCode).toBe(404)
    expect(noConsent.json()).toEqual(wrong.json())

    await consent(stranger.id, 'PUBLIC_NAME')
    expect((await lookup(`x${tag}`)).statusCode).toBe(200)
    await db.user.update({ where: { id: stranger.id }, data: { status: 'INACTIVE' } })
    expect((await lookup(`x${tag}`)).json()).toEqual(wrong.json())
  })

  it('422 khi thiếu code', async () => {
    expect((await call(null, 'POST', '/public/members/by-code', {})).statusCode).toBe(422)
  })
})

describe('ảnh và gương mặt APC', () => {
  type Face = { fullName: string; title: string | null; isBoard: boolean; cohort: string | null; quote: string | null; shareCode: string; avatarUrl: string | null }
  const featured = async () => (await call(null, 'GET', '/public/members/featured')).json<{ items: Face[] }>().items
  // Đứng đầu danh sách để không bị người của bộ test khác đẩy ra ngoài.
  const makeChair = (userId: string) =>
    db.userRole.create({
      data: { userId, role: 'BOARD', position: 'CHAIR', status: 'ACTIVE', startsAt: new Date(0), expiresAt: new Date(Date.now() + 86_400_000), reason: 'test' },
    })

  it('chỉ cần đồng ý tên là có mặt; ảnh và hồ sơ theo đồng ý riêng; rút tên là mất ngay', async () => {
    const id = users.me.id
    const code = codeOf((await openCard('me')).shareUrl)
    const mine = async () => (await featured()).find((face) => face.shareCode === code)
    await db.$transaction((tx) => revokeConsent(tx, { subjectType: 'USER', subjectId: id, purpose: 'PUBLIC_PROFILE' }))
    await db.user.update({ where: { id }, data: { tagline: 'Câu nói thử' } })
    await makeChair(id)

    expect(await mine()).toMatchObject({ title: 'Chủ nhiệm', isBoard: true, cohort: null, quote: null, avatarUrl: null })
    expect((await call(null, 'GET', `/public/members/${code}/avatar`)).statusCode).toBe(404)

    const storageKey = `files/${randomUUID()}`
    await storage.put(storageKey, Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), 'image/png')
    const file = await db.storedFile.create({
      data: { storageKey, originalName: 'a.png', mimeType: 'image/png', size: 8, purpose: 'AVATAR', visibility: 'INTERNAL', scanStatus: 'CLEAN', uploadedById: id },
    })
    fileIds.push(file.id)
    await db.user.update({ where: { id }, data: { avatarUrl: `/api/portal/files/${file.id}` } })
    // Đã có ảnh nhưng chưa đồng ý ảnh.
    expect((await mine())?.avatarUrl).toBeNull()
    await consent(id, 'PUBLIC_PHOTO')
    await consent(id, 'PUBLIC_PROFILE')

    const shown = await mine()
    expect(shown).toMatchObject({ cohort: 'K2026', quote: 'Câu nói thử', avatarUrl: `/api/public/members/${code}/avatar` })
    expect(JSON.stringify(shown)).not.toContain('MSSV')
    const avatar = await call(null, 'GET', `/public/members/${code}/avatar`)
    expect(avatar.statusCode).toBe(200)
    expect(avatar.headers['content-type']).toContain('image/png')
    expect((await lookup(code)).json().avatarUrl).toBe(`/api/public/members/${code}/avatar`)

    await db.$transaction((tx) => revokeConsent(tx, { subjectType: 'USER', subjectId: id, purpose: 'PUBLIC_NAME' }))
    expect(await mine()).toBeUndefined()
    await consent(id, 'PUBLIC_NAME')
  })

  it('tối đa 5 người, Ban Chủ nhiệm đứng trước, vai trên thẻ thay chức danh, người chưa mở thẻ cũng có mã', async () => {
    const user = await db.user.create({
      data: { username: `the-f-${tag}`, email: `the-f-${tag}@test.local`, passwordHash: 'h', fullName: `Mới lên ${tag}`, status: 'ACTIVE', departmentId },
    })
    userIds.push(user.id)
    await consent(user.id, 'PUBLIC_NAME')
    await makeChair(user.id)
    await db.faceCard.create({ data: { userId: user.id, order: -1, label: 'Giữ lửa' } })

    const items = await featured()
    expect(items.length).toBeLessThanOrEqual(5)
    const board = items.map((face) => face.isBoard)
    expect(board.lastIndexOf(true)).toBe(board.filter(Boolean).length - 1)
    const face = items.find((item) => item.fullName === `Mới lên ${tag}`)
    expect(face).toMatchObject({ title: 'Giữ lửa', avatarUrl: null })
    expect(face?.shareCode).toMatch(/^[\w-]{10}$/)
  })
})
