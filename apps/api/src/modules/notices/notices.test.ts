import { randomUUID } from 'node:crypto'

import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { buildApp } from '../../app.js'
import { loadConfig } from '../../config.js'
import { db } from '../../db/client.js'
import type { AuthUser } from '../auth/rbac.js'
import { notify } from './notify.js'

/** Chuông: ai được báo, đếm chưa đọc, và thông báo biến mất khi thứ nó trỏ tới không còn xem được. */
const ORIGIN = 'http://localhost:5173'
const tag = randomUUID().slice(0, 8)
const DAY = 86_400_000

type Key = 'board' | 'manager' | 'member' | 'other'
type Notice = { id: string; type: string; read: boolean; actor: { name: string } | null; data: Record<string, unknown> }
const users = {} as Record<Key, AuthUser>
let userIds: string[] = []
let dept = ''
let app: ReturnType<typeof buildApp>

const call = (user: Key | null, method: 'GET' | 'POST' | 'PATCH', url: string, payload?: unknown) =>
  app.inject({
    method,
    url,
    headers: { origin: ORIGIN, ...(user ? { 'x-test-user': user } : {}) },
    ...(payload === undefined ? {} : { payload: payload as object }),
  })
const bell = async (user: Key) => (await call(user, 'GET', '/portal/notifications')).json() as { items: Notice[]; total: number; unreadCount: number }
const clear = () => db.memberNotice.deleteMany({ where: { userId: { in: userIds } } })
const post = async (user: Key, body: string) => (await call(user, 'POST', '/portal/feed', { audience: 'DEPARTMENT', departmentId: dept, body })).json().id as string
const newEvent = (data: { status?: 'DRAFT' | 'PUBLISHED' } = {}) => {
  const startAt = new Date(Date.now() + 3 * DAY)
  return db.event.create({
    data: {
      title: 'Seminar', slug: `seminar-${randomUUID()}`, description: 'x', eventType: 'Seminar', audience: 'PUBLIC', departmentId: dept, location: 'P.502',
      createdById: users.board.id, startAt, endAt: new Date(startAt.getTime() + 2 * 3_600_000), status: data.status ?? 'PUBLISHED',
      registrations: { create: { userId: users.member.id, registrationCode: randomUUID() } },
    },
  })
}

beforeAll(async () => {
  app = buildApp(loadConfig({ NODE_ENV: 'test' }))
  app.addHook('onRequest', async (request) => {
    const key = request.headers['x-test-user'] as Key | undefined
    request.user = key && users[key] ? users[key] : null
  })
  await app.ready()
  dept = (await db.department.create({ data: { name: `Ban Chuông ${tag}`, code: `bell-${tag}` } })).id
  const roles: Record<Key, AuthUser['roles']> = {
    board: [{ role: 'BOARD', departmentId: null }],
    manager: [{ role: 'DEPARTMENT_MANAGER', departmentId: dept }],
    member: [],
    other: [],
  }
  for (const key of Object.keys(roles) as Key[]) {
    const departmentId = key === 'manager' || key === 'member' ? dept : null
    const user = await db.user.create({
      data: { username: `bell-${key}-${tag}`, email: `bell-${key}-${tag}@test.local`, passwordHash: 'khong-dung', fullName: `Người ${key}`, status: 'ACTIVE', departmentId },
    })
    users[key] = { id: user.id, departmentId, roles: [{ role: 'MEMBER', departmentId }, ...roles[key]] }
  }
  userIds = Object.values(users).map((user) => user.id)
})

afterAll(async () => {
  await clear()
  await db.feedComment.deleteMany({ where: { authorId: { in: userIds }, parentId: { not: null } } })
  await db.feedComment.deleteMany({ where: { authorId: { in: userIds } } })
  await db.feedPost.deleteMany({ where: { authorId: { in: userIds } } })
  await db.eventRegistration.deleteMany({ where: { userId: { in: userIds } } })
  await db.event.deleteMany({ where: { createdById: { in: userIds } } })
  await db.dataRequest.deleteMany({ where: { requesterId: { in: userIds } } })
  await db.auditLog.deleteMany({ where: { actorId: { in: userIds } } })
  await db.user.deleteMany({ where: { id: { in: userIds } } })
  await db.department.delete({ where: { id: dept } })
  await app.close()
  await db.$disconnect()
})

describe('GET /portal/notifications', () => {
  it('bài mới của ban báo cho cả ban trừ người viết; bài bị ẩn thì thông báo cũng thôi hiện, thôi đếm', async () => {
    await clear()
    const id = await post('manager', 'Tuần này ban mình họp nhé')
    expect(await bell('member')).toMatchObject({
      total: 1,
      unreadCount: 1,
      items: [{ type: 'DEPARTMENT_POST', read: false, actor: { name: 'Người manager' }, data: { postId: id, body: 'Tuần này ban mình họp nhé' } }],
    })
    expect((await bell('manager')).total).toBe(0)
    expect((await bell('other')).total).toBe(0)
    await call('manager', 'POST', `/portal/feed/${id}/hide`)
    expect(await bell('member')).toMatchObject({ total: 0, unreadCount: 0 })
  })

  it('trả lời báo cho người được trả lời, bình luận gốc báo cho người viết bài, tự trả lời mình thì không báo', async () => {
    const id = await post('manager', 'Bài')
    await clear()
    const root = (await call('member', 'POST', `/portal/feed/${id}/comments`, { body: 'Mấy giờ ạ?' })).json().id as string
    expect((await bell('manager')).items).toMatchObject([{ type: 'COMMENT_REPLY', data: { postId: id, body: 'Mấy giờ ạ?' } }])
    await call('manager', 'POST', `/portal/feed/${id}/comments`, { body: '19:00 nha', parentId: root })
    await call('member', 'POST', `/portal/feed/${id}/comments`, { body: 'Dạ', parentId: root })
    expect((await bell('member')).items).toMatchObject([{ type: 'COMMENT_REPLY', data: { body: '19:00 nha' } }])
  })

  it('đổi giờ rồi hủy sự kiện báo cho người đã giữ chỗ; hủy rồi thì chỉ còn thông báo hủy', async () => {
    const event = await newEvent()
    await clear()
    // Sửa mà không đổi giờ thì không báo.
    expect((await call('board', 'PATCH', `/admin/events/${event.id}`, { location: 'P.501', startAt: event.startAt, updatedAt: event.updatedAt })).statusCode).toBe(200)
    expect((await bell('member')).total).toBe(0)
    const startAt = new Date(event.startAt.getTime() + 1_800_000).toISOString()
    const { updatedAt } = await db.event.findUniqueOrThrow({ where: { id: event.id } })
    expect((await call('board', 'PATCH', `/admin/events/${event.id}`, { startAt, updatedAt })).statusCode).toBe(200)
    expect((await bell('member')).items).toMatchObject([{ type: 'EVENT_TIME_CHANGED', data: { eventId: event.id, startAt, previousStartAt: event.startAt.toISOString(), postponed: false } }])
    expect((await call('board', 'POST', `/admin/events/${event.id}/postpone`, {})).statusCode).toBe(200)
    expect((await bell('member')).items).toMatchObject([{ type: 'EVENT_TIME_CHANGED', data: { postponed: true } }])
    // Mở lại đúng giờ cũ thì không nói là đổi giờ.
    const reopen = async (body: object) => call('board', 'PATCH', `/admin/events/${event.id}`, { ...body, updatedAt: (await db.event.findUniqueOrThrow({ where: { id: event.id } })).updatedAt })
    expect((await reopen({ reopen: true })).statusCode).toBe(200)
    expect((await bell('member')).items).toMatchObject([{ data: { postponed: false, moved: false } }])
    expect((await reopen({ startAt: event.startAt })).statusCode).toBe(200)
    expect((await reopen({ location: 'P.502' })).statusCode).toBe(200)
    expect((await bell('member')).items).toMatchObject([{ data: { postponed: false, moved: true } }])
    expect((await call('board', 'POST', `/admin/events/${event.id}/cancel`, { reason: 'Mưa lớn' })).statusCode).toBe(200)
    const { items, unreadCount } = await bell('member')
    expect(items).toMatchObject([{ type: 'EVENT_CANCELLED', data: { reason: 'Mưa lớn' } }])
    expect(unreadCount).toBe(1)
    expect((await bell('other')).total).toBe(0)
  })

  it('yêu cầu dữ liệu xử lý xong báo cho đúng người gửi', async () => {
    await clear()
    const row = await db.dataRequest.create({ data: { requesterId: users.member.id, type: 'CORRECTION', reason: 'Sai lớp', scopes: ['PROFILE'], status: 'PROCESSING' } })
    const done = await call('board', 'PATCH', `/admin/data-requests/${row.id}`, { status: 'COMPLETED', result: 'Đã sửa lớp', updatedAt: row.updatedAt })
    expect(done.statusCode).toBe(200)
    expect((await bell('member')).items).toMatchObject([{ type: 'DATA_REQUEST_DONE', data: { status: 'COMPLETED', note: 'Đã sửa lớp' } }])
  })

  it('chưa đăng nhập 401', async () => {
    expect((await call(null, 'GET', '/portal/notifications')).statusCode).toBe(401)
  })
})

describe('notify', () => {
  it('báo lại cùng một đối tượng thì dòng cũ thành chưa đọc, không thêm dòng', async () => {
    const event = await newEvent()
    await clear()
    const input = { type: 'EVENT_TIME_CHANGED', refId: event.id, userIds: [users.member.id, users.member.id, null] } as const
    await db.$transaction((tx) => notify(tx, input))
    await call('member', 'POST', '/portal/notifications/read', { all: true })
    expect((await bell('member')).unreadCount).toBe(0)
    await db.$transaction((tx) => notify(tx, input))
    expect(await bell('member')).toMatchObject({ total: 1, unreadCount: 1 })
  })
})

describe('POST /portal/notifications/read', () => {
  it('đánh dấu một cái rồi tất cả', async () => {
    await clear()
    await post('manager', 'Một')
    await post('manager', 'Hai')
    const [first] = (await bell('member')).items
    expect((await call('member', 'POST', '/portal/notifications/read', { ids: [first!.id] })).statusCode).toBe(200)
    expect((await bell('member')).unreadCount).toBe(1)
    expect((await call('member', 'POST', '/portal/notifications/read', { all: true })).statusCode).toBe(200)
    expect((await bell('member')).unreadCount).toBe(0)
  })

  it('từ chối: 401, thông báo của người khác 404 và giữ nguyên, thiếu dữ liệu 422', async () => {
    await clear()
    await post('manager', 'Ba')
    const [mine] = (await bell('member')).items
    expect((await call(null, 'POST', '/portal/notifications/read', { all: true })).statusCode).toBe(401)
    expect((await call('other', 'POST', '/portal/notifications/read', { ids: [mine!.id] })).statusCode).toBe(404)
    expect((await call('member', 'POST', '/portal/notifications/read', {})).statusCode).toBe(422)
    expect((await bell('member')).unreadCount).toBe(1)
  })
})
