import { randomUUID } from 'node:crypto'

import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { buildApp } from '../../app.js'
import { loadConfig } from '../../config.js'
import { db } from '../../db/client.js'
import type { Prisma } from '../../db/generated/client.js'
import { schoolYearOf } from '../../lib/clubYear.js'

/** GET /portal/me/journey: các buổi của chính mình và kết quả từng buổi. */
const tag = randomUUID().slice(0, 8)
const DAY = 24 * 3_600_000
const joinedAt = new Date(Date.now() - 300 * DAY)
let userId = ''
let otherId = ''
let app: ReturnType<typeof buildApp>

async function attend(title: string, daysFromNow: number, seat: Partial<Prisma.EventRegistrationUncheckedCreateInput> = {}, event: Partial<Prisma.EventUncheckedCreateInput> = {}) {
  const startAt = new Date(Date.now() + daysFromNow * DAY)
  const { id } = await db.event.create({
    data: {
      title, slug: `${tag}-${randomUUID()}`, description: 'x', eventType: 'Workshop', audience: 'PUBLIC', location: 'P.502', createdById: otherId, startAt,
      endAt: new Date(startAt.getTime() + 3_600_000), status: daysFromNow < 0 ? 'ENDED' : 'PUBLISHED', ...event,
    },
  })
  return db.eventRegistration.create({ data: { eventId: id, userId, registrationCode: randomUUID(), ...seat } })
}

beforeAll(async () => {
  const make = (key: string) =>
    db.user.create({ data: { username: `ht-${key}-${tag}`, email: `ht-${key}-${tag}@test.local`, passwordHash: 'khong-dung', fullName: `Người ${key}`, status: 'ACTIVE', joinedAt } })
  userId = (await make('a')).id
  otherId = (await make('b')).id
  app = buildApp(loadConfig({ NODE_ENV: 'test' }))
  app.addHook('onRequest', async (request) => {
    const id = request.headers['x-test-user'] as string | undefined
    request.user = id ? { id, departmentId: null, roles: [{ role: 'MEMBER', departmentId: null }] } : null
  })
  await app.ready()
})

afterAll(async () => {
  await db.certificate.deleteMany({ where: { userId } })
  await db.eventRegistration.deleteMany({ where: { userId } })
  await db.event.deleteMany({ where: { createdById: otherId } })
  await db.auditLog.deleteMany({ where: { actorId: { in: [userId, otherId] } } })
  await db.user.deleteMany({ where: { id: { in: [userId, otherId] } } })
  await app.close()
  await db.$disconnect()
})

const get = (id?: string) => app.inject({ method: 'GET', url: '/portal/me/journey', headers: id ? { 'x-test-user': id } : {} })

describe('GET /portal/me/journey', () => {
  it('mới nhất trước, đúng kết quả từng buổi, giấy đã thu hồi thì không kể', async () => {
    const done = { attendanceFinalizedAt: new Date() }
    await attend('Sắp tới', 3)
    await attend('Đang hoãn', -1, {}, { status: 'PUBLISHED', postponedAt: new Date() })
    await attend('Chờ chốt', -2)
    const present = await attend('Có mặt', -3, { attendanceStatus: 'PRESENT' }, done)
    await attend('Vắng', -4, { attendanceStatus: 'ABSENT', appealAt: new Date() }, done)
    const old = await attend('Đã lưu trữ', -5, { attendanceStatus: 'PRESENT' }, { ...done, status: 'ARCHIVED' })
    // Năm buổi không kể: đã hủy chỗ, buổi bị hủy, buổi hủy rồi lưu trữ, buổi khỏi giữ chỗ mà không tới hoặc đã báo bận.
    await attend('Hủy chỗ', -6, { status: 'CANCELLED' })
    await attend('Buổi hủy', -7, {}, { status: 'CANCELLED', cancelReason: 'x' })
    await attend('Hủy rồi lưu', -8, {}, { status: 'ARCHIVED', cancelReason: 'x' })
    await attend('Họp ban', -9, {}, { ...done, audience: 'DEPARTMENT' })
    await attend('Họp ban tới, báo bận', 2, { busyReason: 'STUDY' }, { audience: 'DEPARTMENT' })
    const paper = { kind: 'ATTENDANCE' as const, userId, recipientName: 'x', content: {} }
    const { id: certificateId } = await db.certificate.create({ data: { ...paper, registrationId: present.id, code: randomUUID() } })
    await db.certificate.create({ data: { ...paper, registrationId: old.id, code: randomUUID(), revokedAt: new Date() } })

    const body = (await get(userId)).json()
    expect(body.joinedAt).toBe(joinedAt.toISOString())
    expect(body.items.map((item: { title: string; state: string }) => [item.title, item.state])).toEqual([
      ['Sắp tới', 'HELD'], ['Đang hoãn', 'HELD'], ['Chờ chốt', 'WAITING'], ['Có mặt', 'PRESENT'], ['Vắng', 'ABSENT'], ['Đã lưu trữ', 'PRESENT'],
    ])
    expect(body.items[3]).toMatchObject({ certificateId, finalized: true, year: schoolYearOf(new Date(Date.now() - 3 * DAY)) })
    expect(body.items[4]).toMatchObject({ appealed: true, certificateId: null })
    expect(body.items[5].certificateId).toBeNull()
  })

  it('chỉ thấy của chính mình; chưa đăng nhập 401', async () => {
    expect((await get(otherId)).json().items).toEqual([])
    expect((await get()).statusCode).toBe(401)
  })
})
