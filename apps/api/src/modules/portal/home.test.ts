import { randomUUID } from 'node:crypto'

import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { buildApp } from '../../app.js'
import { loadConfig } from '../../config.js'
import { db } from '../../db/client.js'
import { endOfVnDay } from '../../lib/vnTime.js'
import type { AuthUser } from '../auth/rbac.js'
import { hasActiveConsent } from '../consent/service.js'

/** Các thẻ quanh Bảng tin, các bước của người mới, chấm cảm nhận và tự đánh dấu việc đang nhận. */
const ORIGIN = 'http://localhost:5173'
const tag = randomUUID().slice(0, 8)
const HOUR = 3_600_000
const DAY = 24 * HOUR

type Key = 'manager' | 'member' | 'newbie' | 'other'
const users = {} as Record<Key, AuthUser>
let userIds: string[] = []
let dept = ''
let app: ReturnType<typeof buildApp>

const call = (user: Key | null, method: 'GET' | 'POST' | 'PUT', url: string, payload?: unknown) =>
  app.inject({
    method,
    url,
    headers: { origin: ORIGIN, ...(user ? { 'x-test-user': user } : {}) },
    ...(payload === undefined ? {} : { payload: payload as object }),
  })
const home = async (user: Key) => (await call(user, 'GET', '/portal/me/home')).json()
const newEvent = (title: string, startAt: Date, data: { status?: 'PUBLISHED' | 'ENDED'; leadId?: string; audience?: 'PUBLIC' | 'DEPARTMENT'; capacity?: number } = {}) =>
  db.event.create({
    data: {
      title, slug: `${tag}-${randomUUID()}`, description: 'x', eventType: 'Workshop', audience: data.audience ?? 'PUBLIC', departmentId: dept, location: 'P.502',
      createdById: users.manager.id, startAt, endAt: new Date(startAt.getTime() + HOUR), status: data.status ?? 'PUBLISHED', capacity: data.capacity ?? null,
      ...(data.leadId ? { organizers: { create: { userId: data.leadId, label: 'Phụ trách', isLead: true } } } : {}),
    },
  })
const seat = (eventId: string, userId: string, data: { attendanceStatus?: 'PRESENT' | 'ABSENT'; noPhoto?: boolean } = {}) =>
  db.eventRegistration.create({ data: { eventId, userId, registrationCode: randomUUID(), ...data } })

beforeAll(async () => {
  app = buildApp(loadConfig({ NODE_ENV: 'test' }))
  app.addHook('onRequest', async (request) => {
    const key = request.headers['x-test-user'] as Key | undefined
    request.user = key && users[key] ? users[key] : null
  })
  await app.ready()
  dept = (await db.department.create({ data: { name: `Ban Nhà ${tag}`, code: `home-${tag}`, zaloGroupUrl: 'https://zalo.me/g/thu' } })).id
  for (const key of ['manager', 'member', 'newbie', 'other'] as const) {
    const departmentId = key === 'other' ? null : dept
    const user = await db.user.create({
      data: {
        username: `home-${key}-${tag}`, email: `home-${key}-${tag}@test.local`, passwordHash: 'khong-dung', fullName: `Người ${key}`, status: 'ACTIVE', departmentId,
        ...(key === 'newbie' ? { onboarding: { steps: [] }, joinedAt: new Date(Date.now() - DAY), mentorId: users.member.id } : {}),
      },
    })
    const managed: AuthUser['roles'] = key === 'manager' ? [{ role: 'DEPARTMENT_MANAGER', departmentId: dept }] : []
    users[key] = { id: user.id, departmentId, roles: [{ role: 'MEMBER', departmentId }, ...managed] }
  }
  await db.userRole.create({ data: { userId: users.manager.id, role: 'DEPARTMENT_MANAGER', departmentId: dept, status: 'ACTIVE', startsAt: new Date(), reason: 'test' } })
  userIds = Object.values(users).map((user) => user.id)
})

afterAll(async () => {
  await db.departmentTask.deleteMany({ where: { createdById: { in: userIds } } })
  await db.eventRegistration.deleteMany({ where: { userId: { in: userIds } } })
  await db.event.deleteMany({ where: { createdById: { in: userIds } } })
  await db.consentRecord.deleteMany({ where: { subjectId: { in: userIds } } })
  await db.userRole.deleteMany({ where: { userId: { in: userIds } } })
  await db.auditLog.deleteMany({ where: { actorId: { in: userIds } } })
  await db.user.deleteMany({ where: { id: { in: userIds } } })
  await db.department.delete({ where: { id: dept } })
  await app.close()
  await db.$disconnect()
})

describe('GET /portal/me/home', () => {
  it('thẻ phụ trách và thẻ của người đã giữ chỗ cho sự kiện hôm nay, chỉ người quản lý có nút điểm danh', async () => {
    const event = await newEvent('Buổi tối nay', new Date(Math.min(Date.now() + 60_000, endOfVnDay(new Date()).getTime())), { leadId: users.member.id })
    await seat(event.id, users.other.id)
    expect((await home('member')).hosting).toMatchObject({ id: event.id, registeredCount: 1, canManage: false })
    // Đã có người phụ trách thì trưởng ban không thấy thẻ này.
    expect((await home('manager')).hosting).toBeNull()
    await db.eventOrganizer.deleteMany({ where: { eventId: event.id } })
    expect((await home('manager')).hosting).toMatchObject({ id: event.id, canManage: true })
    const mine = await home('other')
    expect(mine.next).toMatchObject({ id: event.id })
    expect(mine.upcoming.some((row: { id: string }) => row.id === event.id)).toBe(false)
    await db.event.update({ where: { id: event.id }, data: { attendanceFinalizedAt: new Date() } })
    expect((await home('manager')).hosting).toBeNull()
  })

  it('việc chụp ảnh kèm tên bạn không lên ảnh cho trưởng ban, thành viên được giao thì không thấy tên', async () => {
    const event = await newEvent('Workshop', new Date(Date.now() + 2 * DAY))
    await seat(event.id, users.other.id)
    await seat(event.id, users.newbie.id, { noPhoto: true })
    await db.consentRecord.create({ data: { subjectType: 'USER', subjectId: users.other.id, purpose: 'EVENT_MEDIA', policyVersion: 'test' } })
    for (const key of ['manager', 'member'] as const) {
      await db.departmentTask.create({ data: { eventId: event.id, assigneeId: users[key].id, title: 'Chụp ảnh', phase: 'DURING', createdById: users.manager.id } })
    }
    expect((await home('manager')).tasks).toMatchObject([{ title: 'Chụp ảnh', context: 'Workshop', noPhoto: ['Người newbie'] }])
    expect((await home('member')).tasks).toMatchObject([{ title: 'Chụp ảnh', noPhoto: [] }])

    // Việc khác của cùng sự kiện không liên quan tới ảnh thì không kèm tên.
    await db.departmentTask.create({ data: { eventId: event.id, assigneeId: users.manager.id, title: 'Đón khách', phase: 'DURING', createdById: users.manager.id } })
    expect((await home('manager')).tasks.find((task: { title: string }) => task.title === 'Đón khách')).toMatchObject({ noPhoto: [] })
  })

  it('báo bận: khỏi giữ chỗ thì không đếm là đã giữ chỗ, thẻ mở buổi thôi hiện, không nằm trong danh sách không lên ảnh', async () => {
    const event = await newEvent('Họp ban tối nay', new Date(Math.min(Date.now() + 60_000, endOfVnDay(new Date()).getTime())), { audience: 'DEPARTMENT', leadId: users.manager.id })
    const row = await seat(event.id, users.member.id)
    await db.departmentTask.create({ data: { eventId: event.id, assigneeId: users.manager.id, title: 'Quay clip', phase: 'DURING', createdById: users.manager.id } })
    const noPhoto = async () => (await home('manager')).tasks.find((task: { title: string }) => task.title === 'Quay clip').noPhoto
    expect((await home('manager')).hosting).toMatchObject({ id: event.id, registeredCount: null })
    expect((await home('member')).next).toMatchObject({ id: event.id })
    expect(await noPhoto()).toEqual(['Người member'])

    await db.eventRegistration.update({ where: { id: row.id }, data: { busyReason: 'EXAM', busyAt: new Date() } })
    expect((await home('member')).next).toBeNull()
    expect(await noPhoto()).toEqual([])
    // Báo bận mà rốt cuộc vẫn tới.
    await db.eventRegistration.update({ where: { id: row.id }, data: { attendanceStatus: 'PRESENT' } })
    expect((await home('member')).next).toMatchObject({ id: event.id })
    expect(await noPhoto()).toEqual(['Người member'])

    await db.event.update({ where: { id: event.id }, data: { capacity: 5 } })
    expect((await home('manager')).hosting).toMatchObject({ registeredCount: 1 })
    await db.event.update({ where: { id: event.id }, data: { attendanceFinalizedAt: new Date(), status: 'ARCHIVED' } })
  })

  it('việc tự đánh dấu hiện tới khi sự kiện có dữ liệu đó, không đánh dấu tay được; chữ "cảnh" không tính là ảnh', async () => {
    const event = await newEvent('Buổi có tin', new Date(Date.now() + 2 * DAY))
    await seat(event.id, users.other.id, { noPhoto: true })
    const task = (title: string, auto?: 'SHOW_CODE' | 'RECAP_POST') =>
      db.departmentTask.create({ data: { eventId: event.id, assigneeId: users.manager.id, title, phase: 'AFTER', auto: auto ?? null, dueAt: new Date(Date.now() - DAY), createdById: users.manager.id } })
    const recap = await task('Viết tin tổng kết', 'RECAP_POST')
    const code = await task('Chiếu mã điểm danh', 'SHOW_CODE')
    const scene = await task('Dựng phông cảnh')
    const mine = async () => (await home('manager')).tasks as { id: string; auto: boolean; noPhoto: string[] }[]
    const find = async (id: string) => (await mine()).find((row) => row.id === id)
    expect(await find(recap.id)).toMatchObject({ auto: true, noPhoto: ['Người other'] })
    expect(await find(scene.id)).toMatchObject({ auto: false, noPhoto: [] })
    expect(await find(code.id)).toBeDefined()
    await db.event.update({ where: { id: event.id }, data: { checkInOpenedAt: new Date() } })
    expect(await find(code.id)).toBeUndefined()
    expect((await call('manager', 'POST', `/portal/department/tasks/${recap.id}/done`, { done: true })).statusCode).toBe(404)
  })

  it('sự kiện nội bộ của ban không lộ cho người ngoài ban', async () => {
    // Trang chỉ hiện ba buổi gần nhất, nên cho buổi này sắp bắt đầu để không bị buổi của tệp khác chen lên.
    const event = await newEvent('Họp ban', new Date(Date.now() + 20_000), { audience: 'DEPARTMENT' })
    const has = async (key: Key) => (await home(key)).upcoming.some((row: { id: string }) => row.id === event.id)
    expect(await has('newbie')).toBe(true)
    expect(await has('other')).toBe(false)
  })

  it('chưa đăng nhập 401', async () => {
    expect((await call(null, 'GET', '/portal/me/home')).statusCode).toBe(401)
  })
})

describe('POST /portal/me/onboarding', () => {
  it('ghi bước, trả lời đăng ảnh thành đồng ý, đổi ý thì thu hồi; đủ bước thì thôi hiện thẻ', async () => {
    const consent = () => hasActiveConsent({ subjectType: 'USER', subjectId: users.newbie.id, purpose: 'EVENT_MEDIA' })
    expect((await home('newbie')).onboarding).toMatchObject({
      groupUrl: 'https://zalo.me/g/thu',
      mediaAnswered: false,
      webAnswered: false,
      manager: { name: 'Người manager' },
      mentor: { name: 'Người member' },
      steps: [{ key: 'group', done: false }, { key: 'photo', done: false }, { key: 'profile', done: false }, { key: 'calendar', done: false }],
    })
    expect(await consent()).toBe(false)
    const save = (body: unknown) => call('newbie', 'POST', '/portal/me/onboarding', body)
    const codes = (await Promise.all([save({ step: 'group' }), save({ step: 'calendar' }), save({ eventMedia: true })])).map((response) => response.statusCode)
    expect(codes).toEqual([200, 200, 200])
    expect(await consent()).toBe(true)
    expect((await home('newbie')).onboarding).toMatchObject({ mediaAnswered: true, steps: [{ done: true }, { done: false }, { done: false }, { done: true }] })
    await save({ eventMedia: false })
    expect(await consent()).toBe(false)
    await db.user.update({ where: { id: users.newbie.id }, data: { avatarUrl: '/a.png', phoneNumber: '0900000000', skills: ['Git'] } })
    // Đủ bước mà chưa trả lời chuyện hiện tên trên web thì thẻ vẫn còn.
    expect((await home('newbie')).onboarding).toMatchObject({ webAnswered: false })
    const shown = (purpose: 'PUBLIC_NAME' | 'PUBLIC_PHOTO' | 'PUBLIC_PROFILE') => hasActiveConsent({ subjectType: 'USER', subjectId: users.newbie.id, purpose })
    await save({ showOnWeb: true })
    expect([await shown('PUBLIC_NAME'), await shown('PUBLIC_PHOTO'), await shown('PUBLIC_PROFILE')]).toEqual([true, true, false])
    await save({ showOnWeb: false })
    expect(await shown('PUBLIC_NAME')).toBe(false)
    expect((await home('newbie')).onboarding).toBeNull()
  })

  it('vào CLB từ lâu mà mới có tài khoản thì vẫn thấy thẻ, tài khoản quá 30 ngày thì thôi', async () => {
    const id = users.newbie.id
    const before = await db.user.findUniqueOrThrow({ where: { id }, select: { joinedAt: true, createdAt: true } })
    await db.user.update({ where: { id }, data: { onboarding: { steps: [] }, joinedAt: new Date(Date.now() - 400 * DAY) } })
    expect((await home('newbie')).onboarding).toMatchObject({ attended: true })
    await db.user.update({ where: { id }, data: { createdAt: new Date(Date.now() - 31 * DAY) } })
    expect((await home('newbie')).onboarding).toBeNull()
    await db.user.update({ where: { id }, data: before })
  })

  it('đã bật đăng ảnh ở trang Quyền riêng tư thì thẻ thôi hỏi lại', async () => {
    await db.user.update({ where: { id: users.newbie.id }, data: { onboarding: { steps: [] }, avatarUrl: null } })
    await db.consentRecord.deleteMany({ where: { subjectId: users.newbie.id } })
    expect((await home('newbie')).onboarding).toMatchObject({ mediaAnswered: false })
    expect((await call('newbie', 'PUT', '/portal/privacy/consents', { purpose: 'EVENT_MEDIA', granted: true })).statusCode).toBe(200)
    expect((await home('newbie')).onboarding).toMatchObject({ mediaAnswered: true })
  })

  it('từ chối: 401, bước lạ 422, người không có thẻ 409', async () => {
    expect((await call(null, 'POST', '/portal/me/onboarding', { step: 'group' })).statusCode).toBe(401)
    expect((await call('newbie', 'POST', '/portal/me/onboarding', { step: 'photo' })).statusCode).toBe(422)
    expect((await call('other', 'POST', '/portal/me/onboarding', { step: 'group' })).statusCode).toBe(409)
  })
})

describe('POST /portal/events/:id/survey', () => {
  it('người có mặt trả lời một lần; câu trả lời không nối về người chấm', async () => {
    const event = await newEvent('Buổi đã xong', new Date(Date.now() - DAY), { status: 'ENDED' })
    await seat(event.id, users.other.id, { attendanceStatus: 'PRESENT' })
    expect((await home('other')).survey).toMatchObject({ id: event.id })
    const results = await Promise.all([4, 5].map((rating) => call('other', 'POST', `/portal/events/${event.id}/survey`, { rating })))
    expect(results.map((response) => response.statusCode).sort()).toEqual([201, 409])
    expect(await db.surveyResponse.count({ where: { eventId: event.id } })).toBe(1)
    expect(await db.auditLog.count({ where: { targetId: event.id } })).toBe(0)
    expect((await home('other')).survey).toBeNull()
  })

  it('từ chối: 401, mức ngoài 1 tới 5 422, người vắng 404', async () => {
    const event = await newEvent('Buổi vắng', new Date(Date.now() - DAY), { status: 'ENDED' })
    await seat(event.id, users.member.id, { attendanceStatus: 'ABSENT' })
    const url = `/portal/events/${event.id}/survey`
    expect((await call(null, 'POST', url, { rating: 3 })).statusCode).toBe(401)
    expect((await call('member', 'POST', url, { rating: 6 })).statusCode).toBe(422)
    expect((await call('member', 'POST', url, { rating: 3 })).statusCode).toBe(404)
  })
})

describe('POST /portal/department/tasks/:id/done', () => {
  it('người được giao tự đánh dấu việc của sự kiện; người khác 404', async () => {
    const event = await newEvent('Buổi có việc', new Date(Date.now() + DAY))
    const task = await db.departmentTask.create({ data: { eventId: event.id, assigneeId: users.other.id, title: 'Dẫn chương trình', phase: 'DURING', createdById: users.manager.id } })
    const url = `/portal/department/tasks/${task.id}/done`
    expect((await call('member', 'POST', url, { done: true })).statusCode).toBe(404)
    expect((await call('other', 'POST', url, { done: true })).statusCode).toBe(200)
    expect((await home('other')).tasks).toEqual([])
  })
})
