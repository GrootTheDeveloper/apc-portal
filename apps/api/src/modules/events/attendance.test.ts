import { randomUUID } from 'node:crypto'

import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { buildApp } from '../../app.js'
import { loadConfig } from '../../config.js'
import { db } from '../../db/client.js'
import type { Prisma } from '../../db/generated/client.js'
import type { AuthUser } from '../auth/rbac.js'
import { createMemoryStorage } from '../files/storage.js'

// Điểm danh theo lô, thêm nhanh, chiếu mã, chốt và lời báo bị ghi vắng, trên database thật. Người dùng giả qua header x-test-user.
const config = loadConfig({ NODE_ENV: 'test' })
const tag = randomUUID().slice(0, 8)
const HOUR = 3_600_000

type UserKey = 'manager' | 'otherManager' | 'board' | 'member' | 'friend'
const users = {} as Record<UserKey, AuthUser>
const userIds: string[] = []
const departmentIds: string[] = []
const eventIds: string[] = []

const app = buildApp(config, { storage: createMemoryStorage().storage })

async function call(user: UserKey | null, method: 'GET' | 'POST' | 'PATCH', url: string, payload?: Record<string, unknown>) {
  const response = await app.inject({
    method,
    url,
    ...(payload && { payload }),
    headers: { origin: 'http://localhost:5173', ...(user ? { 'x-test-user': user } : {}) },
  })
  return { status: response.statusCode, body: response.json() }
}

/** Buổi mở cho sinh viên, có số chỗ, vừa bắt đầu một tiếng trước. */
async function createEvent(data: Partial<Prisma.EventUncheckedCreateInput> = {}) {
  const event = await db.event.create({
    data: {
      title: `Buổi điểm danh ${tag}`,
      slug: `diem-danh-${randomUUID()}`,
      description: 'Buổi thử',
      eventType: 'Workshop',
      status: 'PUBLISHED',
      audience: 'PUBLIC',
      capacity: 40,
      departmentId: departmentIds[0]!,
      createdById: users.manager.id,
      startAt: new Date(Date.now() - HOUR),
      endAt: new Date(Date.now() + HOUR),
      ...data,
    },
  })
  eventIds.push(event.id)
  return event.id
}

const seat = (eventId: string, data: Partial<Prisma.EventRegistrationUncheckedCreateInput>) =>
  db.eventRegistration.create({ data: { eventId, registrationCode: randomUUID(), ...data } })
const guestSeat = (eventId: string, name: string, data: Partial<Prisma.EventRegistrationUncheckedCreateInput> = {}) =>
  seat(eventId, { guestFullName: name, guestEmail: `${randomUUID()}@test.local`, ...data })
const finalize = (eventId: string, who: UserKey = 'manager') => call(who, 'POST', `/admin/events/${eventId}/attendance/finalize`)
const row = (id: string) => db.eventRegistration.findUniqueOrThrow({ where: { id } })

beforeAll(async () => {
  app.addHook('onRequest', async (request) => {
    request.user = users[request.headers['x-test-user'] as UserKey] ?? null
  })
  await app.ready()

  for (const code of ['a', 'b']) {
    departmentIds.push((await db.department.create({ data: { name: `Ban ${code} ${tag}`, code: `dd-${code}-${tag}` } })).id)
  }
  const [a, b] = departmentIds as [string, string]
  const make = async (key: UserKey, departmentId: string | null, role?: 'DEPARTMENT_MANAGER' | 'BOARD') => {
    const user = await db.user.create({
      data: {
        username: `dd-${key}-${tag}`,
        email: `dd-${key}-${tag}@test.local`,
        passwordHash: 'khong-dung',
        fullName: `Đặng ${key} ${tag}`,
        studentId: `DD${key}${tag}`.slice(0, 20),
        departmentId,
        status: 'ACTIVE',
        phoneNumber: '0900000180',
        mustChangePassword: false,
      },
    })
    userIds.push(user.id)
    const roles: AuthUser['roles'] = [{ role: 'MEMBER', departmentId }]
    if (role) roles.push({ role, departmentId: role === 'BOARD' ? null : departmentId })
    users[key] = { id: user.id, departmentId, roles }
  }
  await make('manager', a, 'DEPARTMENT_MANAGER')
  await make('otherManager', b, 'DEPARTMENT_MANAGER')
  await make('board', null, 'BOARD')
  await make('member', a)
  await make('friend', b)
})

afterAll(async () => {
  await app.close()
  const seats = await db.eventRegistration.findMany({ where: { eventId: { in: eventIds } }, select: { id: true } })
  const seatIds = seats.map(({ id }) => id)
  await db.auditLog.deleteMany({ where: { OR: [{ actorId: { in: userIds } }, { targetId: { in: [...eventIds, ...seatIds] } }] } })
  await db.consentRecord.deleteMany({ where: { subjectType: 'EVENT_REGISTRATION', subjectId: { in: seatIds } } })
  await db.certificate.deleteMany({ where: { registrationId: { in: seatIds } } })
  await db.eventRegistration.deleteMany({ where: { id: { in: seatIds } } })
  await db.event.deleteMany({ where: { id: { in: eventIds } } })
  await db.user.deleteMany({ where: { id: { in: userIds } } })
  await db.department.deleteMany({ where: { id: { in: departmentIds } } })
})

describe('quyền trên các route điểm danh', () => {
  it('chưa đăng nhập 401, thành viên 403, quản lý ban khác 404', async () => {
    const eventId = await createEvent()
    const { id } = await guestSeat(eventId, 'Khách')
    const routes = [
      ['GET', 'attendance'],
      ['PATCH', 'attendance'],
      ['POST', 'attendance/finalize'],
      ['POST', `claims/${id}`],
      ['PATCH', `registrations/${id}/attendance`],
      ['POST', 'people/search'],
      ['POST', 'registrations'],
      ['POST', 'registrations/emails'],
      ['POST', 'check-in/open'],
      ['GET', 'screen'],
    ] as const
    for (const [method, path] of routes) {
      const url = `/admin/events/${eventId}/${path}`
      const statuses = [await call(null, method, url), await call('member', method, url), await call('otherManager', method, url)]
      expect(statuses.map(({ status }) => status), `${method} ${path}`).toEqual([401, 403, 404])
    }
  })
})

describe('điểm danh theo lô', () => {
  it('lưu nhiều lượt một lần, giữ giờ đã bấm, gửi lại không đổi gì, bỏ có mặt thì xóa giờ vào', async () => {
    const eventId = await createEvent()
    const member = await seat(eventId, { userId: users.member.id })
    const guest = await guestSeat(eventId, 'Phạm Hữu Phước', { guestKind: 'OTHER_SCHOOL', guestSchool: 'Đại học Sài Gòn' })
    const at = new Date(Date.now() - 5 * 60_000).toISOString()
    const marks = [
      { userId: users.member.id, from: 'NOT_MARKED', to: 'PRESENT', at },
      { registrationId: guest.id, from: 'NOT_MARKED', to: 'EXCUSED', noPhoto: true },
    ]
    const saved = await call('manager', 'PATCH', `/admin/events/${eventId}/attendance`, { marks })
    expect(saved.status).toBe(200)
    expect(saved.body.rejected).toEqual([])
    expect((await row(member.id)).checkedInAt?.toISOString()).toBe(at)

    expect((await call('manager', 'PATCH', `/admin/events/${eventId}/attendance`, { marks })).status).toBe(200)
    expect((await row(member.id)).checkedInAt?.toISOString()).toBe(at)
    expect(await db.auditLog.count({ where: { action: 'event.checkin', targetId: member.id } })).toBe(1)

    const list = await call('manager', 'GET', `/admin/events/${eventId}/attendance`)
    expect(list.body.items).toHaveLength(2)
    expect(list.body.items[1]).toMatchObject({ kind: 'OTHER_SCHOOL', school: 'Đại học Sài Gòn', attendanceStatus: 'EXCUSED', noPhoto: true })
    expect(JSON.stringify(list.body)).not.toContain('@test.local')

    await call('manager', 'PATCH', `/admin/events/${eventId}/attendance`, { marks: [{ userId: users.member.id, from: 'PRESENT', to: 'NOT_MARKED' }] })
    expect(await row(member.id)).toMatchObject({ attendanceStatus: 'NOT_MARKED', checkedInAt: null })
  })

  it('không ghi đè kết quả người khác vừa ghi; các lượt khác vẫn lưu', async () => {
    const eventId = await createEvent()
    const [first, second] = [await guestSeat(eventId, 'Một'), await guestSeat(eventId, 'Hai')]
    await call('board', 'PATCH', `/admin/events/${eventId}/attendance`, { marks: [{ registrationId: first.id, from: 'NOT_MARKED', to: 'EXCUSED' }] })
    const late = await call('manager', 'PATCH', `/admin/events/${eventId}/attendance`, {
      marks: [
        { registrationId: first.id, from: 'NOT_MARKED', to: 'PRESENT' },
        { registrationId: second.id, from: 'NOT_MARKED', to: 'PRESENT' },
      ],
    })
    expect(late.status).toBe(200)
    expect(late.body.rejected).toEqual([{ key: first.id, reason: 'changed' }])
    expect((await row(first.id)).attendanceStatus).toBe('EXCUSED')
    expect((await row(second.id)).attendanceStatus).toBe('PRESENT')
  })

  it('chạm một bạn hai lần trong một lần gửi: lượt sau tính tiếp từ lượt trước, mỗi lượt một dòng nhật ký', async () => {
    const eventId = await createEvent()
    const [twice, once, away] = await Promise.all([guestSeat(eventId, 'Hai Lần'), guestSeat(eventId, 'Một Lần'), guestSeat(eventId, 'Bạn Vắng')])
    const at = new Date(Date.now() - 60_000).toISOString()
    const { status, body } = await call('manager', 'PATCH', `/admin/events/${eventId}/attendance`, {
      marks: [
        { registrationId: twice.id, from: 'NOT_MARKED', to: 'PRESENT', at },
        { registrationId: once.id, from: 'NOT_MARKED', to: 'PRESENT', at },
        { registrationId: away.id, to: 'ABSENT', noPhoto: true },
        { registrationId: twice.id, from: 'PRESENT', to: 'ABSENT' },
        { registrationId: twice.id, noPhoto: true },
      ],
    })
    expect(status).toBe(200)
    expect(body.rejected).toEqual([])
    expect(await row(twice.id)).toMatchObject({ attendanceStatus: 'ABSENT', checkedInAt: null, noPhoto: true })
    expect(await row(once.id)).toMatchObject({ attendanceStatus: 'PRESENT', checkedInAt: new Date(at), noPhoto: false })
    expect(await row(away.id)).toMatchObject({ attendanceStatus: 'ABSENT', noPhoto: true })
    const logs = await db.auditLog.groupBy({ by: ['targetId'], where: { action: 'event.checkin', targetId: { in: [twice.id, once.id, away.id] } }, _count: true })
    expect(new Map(logs.map((log) => [log.targetId, log._count]))).toEqual(new Map([[twice.id, 2], [once.id, 1], [away.id, 1]]))
  })

  it('chỗ của buổi khác hoặc đã hủy thì không ghi; buổi nháp, đã hủy, đang hoãn trả 409; lượt rỗng trả 422', async () => {
    const eventId = await createEvent()
    const elsewhere = await guestSeat(await createEvent(), 'Buổi khác')
    const cancelled = await guestSeat(eventId, 'Đã hủy', { status: 'CANCELLED' })
    const marks = [elsewhere, cancelled].map(({ id }) => ({ registrationId: id, to: 'PRESENT' }))
    const result = await call('manager', 'PATCH', `/admin/events/${eventId}/attendance`, { marks })
    expect(result.body.rejected.map(({ reason }: { reason: string }) => reason)).toEqual(['gone', 'gone'])
    expect((await row(elsewhere.id)).attendanceStatus).toBe('NOT_MARKED')

    for (const data of [{ status: 'DRAFT' }, { status: 'CANCELLED' }, { postponedAt: new Date() }] as const) {
      const closed = await createEvent(data)
      const guest = await guestSeat(closed, 'Khách')
      expect((await call('manager', 'PATCH', `/admin/events/${closed}/attendance`, { marks: [{ registrationId: guest.id, to: 'PRESENT' }] })).status).toBe(409)
      expect((await finalize(closed)).status).toBe(409)
      expect((await row(guest.id)).attendanceStatus).toBe('NOT_MARKED')
    }
    expect((await call('manager', 'PATCH', `/admin/events/${eventId}/attendance`, { marks: [{ registrationId: cancelled.id }] })).status).toBe(422)
  })

  it('trường gửi thừa bị bỏ; giờ bấm ở tương lai hoặc quá cũ thì lấy giờ máy chủ', async () => {
    const eventId = await createEvent()
    const seats = [await guestSeat(eventId, 'Một'), await guestSeat(eventId, 'Hai')]
    const times = [HOUR, -13 * HOUR].map((shift) => new Date(Date.now() + shift).toISOString())
    const before = Date.now()
    const marks = seats.map(({ id }, index) => ({ registrationId: id, to: 'PRESENT', at: times[index], status: 'CANCELLED', checkedInAt: times[index], guestFullName: 'Tên khác' }))
    expect((await call('manager', 'PATCH', `/admin/events/${eventId}/attendance`, { marks, attendanceFinalizedAt: times[0] })).status).toBe(200)
    for (const { id, guestFullName } of seats) {
      const saved = await row(id)
      expect(saved).toMatchObject({ status: 'REGISTERED', attendanceStatus: 'PRESENT', guestFullName })
      expect(saved.checkedInAt!.getTime()).toBeGreaterThanOrEqual(before)
      expect(saved.checkedInAt!.getTime()).toBeLessThanOrEqual(Date.now())
    }
    expect((await db.event.findUniqueOrThrow({ where: { id: eventId } })).attendanceFinalizedAt).toBeNull()
  })

  it('hai người ghi khác nhau cho cùng một bạn cùng lúc: một lượt thắng, lượt kia được báo', async () => {
    const eventId = await createEvent()
    const { id } = await guestSeat(eventId, 'Khách')
    const tap = (who: UserKey, to: string) => call(who, 'PATCH', `/admin/events/${eventId}/attendance`, { marks: [{ registrationId: id, from: 'NOT_MARKED', to }] })
    const results = await Promise.all([tap('manager', 'PRESENT'), tap('board', 'EXCUSED')])
    const winner = results.findIndex(({ body }) => body.rejected.length === 0)
    expect(results[1 - winner]!.body.rejected).toEqual([{ key: id, reason: 'changed' }])
    expect((await row(id)).attendanceStatus).toBe(['PRESENT', 'EXCUSED'][winner])
  })

  it('buổi khỏi giữ chỗ: hiện cả ban, hai người chạm cùng lúc chỉ ra một dòng, chốt không ghi vắng cho ai', async () => {
    const eventId = await createEvent({ audience: 'DEPARTMENT', capacity: null })
    const before = await call('manager', 'GET', `/admin/events/${eventId}/attendance`)
    expect(before.body.event.noSeat).toBe(true)
    expect(before.body.items.map((item: { userId: string }) => item.userId).sort()).toEqual([users.manager.id, users.member.id].sort())

    const tap = { marks: [{ userId: users.member.id, from: 'NOT_MARKED', to: 'PRESENT' }] }
    const taps = await Promise.all((['manager', 'board'] as const).map((who) => call(who, 'PATCH', `/admin/events/${eventId}/attendance`, tap)))
    expect(taps.map(({ status, body }) => [status, body.rejected])).toEqual([
      [200, []],
      [200, []],
    ])
    expect(await db.eventRegistration.count({ where: { eventId } })).toBe(1)

    await call('manager', 'PATCH', `/admin/events/${eventId}/attendance`, { marks: [{ userId: users.manager.id, to: 'PRESENT' }] })
    await call('manager', 'PATCH', `/admin/events/${eventId}/attendance`, { marks: [{ userId: users.manager.id, to: 'NOT_MARKED' }] })
    expect((await finalize(eventId)).status).toBe(200)
    expect(await db.eventRegistration.count({ where: { eventId, attendanceStatus: 'ABSENT' } })).toBe(0)
    const after = await call('manager', 'GET', `/admin/events/${eventId}/attendance`)
    expect(after.body.items.map((item: { userId: string }) => item.userId)).toEqual([users.member.id])
  })
})

describe('buổi nháp', () => {
  it('chưa ai được mời nên không trả danh sách: quản lý ban không mượn bản nháp cả CLB để đọc MSSV ban khác', async () => {
    const draft = await call('manager', 'POST', '/admin/events', {
      title: `Nháp cả CLB ${tag}`, description: 'Nháp', eventType: 'Workshop', audience: 'CLUB',
      startAt: new Date(Date.now() + 48 * HOUR).toISOString(), endAt: new Date(Date.now() + 50 * HOUR).toISOString(),
    })
    expect(draft.status).toBe(201)
    eventIds.push(draft.body.id)
    const list = await call('manager', 'GET', `/admin/events/${draft.body.id}/attendance`)
    expect(list.status).toBe(200)
    expect(list.body.items).toEqual([])
  })
})

describe('thêm nhanh', () => {
  const add = (user: UserKey, eventId: string, body: Record<string, unknown>) => call(user, 'POST', `/admin/events/${eventId}/registrations`, body)

  it('khách cần đồng ý; ghi người thêm, lưu đồng ý, bấm hai lần chỉ ra một dòng', async () => {
    const eventId = await createEvent()
    const refused = await add('manager', eventId, { fullName: 'Trần Văn A', markPresent: true })
    expect(refused.status).toBe(422)
    expect(await db.eventRegistration.count({ where: { eventId } })).toBe(0)

    const body = { fullName: 'Trần Văn A', consent: true, markPresent: true }
    const results = await Promise.all([add('manager', eventId, body), add('manager', eventId, body)])
    expect(results.map(({ status }) => status).sort()).toEqual([200, 201])
    const saved = await db.eventRegistration.findMany({ where: { eventId } })
    expect(saved).toHaveLength(1)
    expect(saved[0]).toMatchObject({ addedById: users.manager.id, attendanceStatus: 'PRESENT', checkedInAt: expect.any(Date), guestStudentId: null, guestKind: null })
    expect(await db.consentRecord.findFirst({ where: { subjectId: saved[0]!.id } })).toMatchObject({ purpose: 'EVENT_REGISTRATION', askedById: users.manager.id, askedAt: expect.any(Date) })
  })

  it('MSSV trùng thành viên thì gắn vào thành viên; đã có trong danh sách thì ghi có mặt vào dòng cũ', async () => {
    const eventId = await createEvent()
    const { studentId } = await db.user.findUniqueOrThrow({ where: { id: users.friend.id } })
    const added = await add('manager', eventId, { fullName: 'Gõ sai tên', studentId: studentId!.toLowerCase(), consent: true })
    expect(added.status).toBe(201)
    expect(added.body.item).toMatchObject({ kind: 'MEMBER', userId: users.friend.id, attendanceStatus: 'NOT_MARKED' })
    const again = await add('manager', eventId, { userId: users.friend.id, markPresent: true })
    expect([again.status, again.body.added, again.body.item.attendanceStatus]).toEqual([200, false, 'PRESENT'])
    expect(await db.eventRegistration.count({ where: { eventId } })).toBe(1)
  })

  it('khách cùng MSSV do hai người thêm một lúc chỉ ra một dòng; buổi nháp, đã hủy, đang hoãn trả 409', async () => {
    const eventId = await createEvent()
    const body = { fullName: 'Trần Văn B', studentId: `K${tag}`, consent: true, markPresent: true }
    const results = await Promise.all([add('manager', eventId, body), add('board', eventId, { ...body, studentId: body.studentId.toUpperCase() })])
    expect(results.map(({ status }) => status).sort()).toEqual([200, 201])
    expect(await db.eventRegistration.count({ where: { eventId } })).toBe(1)

    for (const data of [{ status: 'DRAFT' }, { status: 'CANCELLED' }, { postponedAt: new Date() }] as const) {
      const closed = await createEvent(data)
      expect((await add('manager', closed, body)).status).toBe(409)
      expect(await db.eventRegistration.count({ where: { eventId: closed } })).toBe(0)
    }
  })

  it('hết chỗ thì không giữ thêm được, nhưng người đã tới vẫn ghi được; bạn không còn ở CLB trả 404', async () => {
    const eventId = await createEvent({ capacity: 1 })
    await guestSeat(eventId, 'Người đầu')
    expect((await add('manager', eventId, { userId: users.member.id })).status).toBe(409)
    expect((await add('manager', eventId, { userId: users.member.id, markPresent: true })).status).toBe(201)
    expect((await add('manager', eventId, { userId: 'khong-co', markPresent: true })).status).toBe(404)
  })

  it('sau khi chốt: quản lý ban 403, Ban Chủ nhiệm cần lý do và luôn ghi có mặt', async () => {
    const eventId = await createEvent({ attendanceFinalizedAt: new Date() })
    expect((await add('manager', eventId, { userId: users.member.id, reason: 'Có tới' })).status).toBe(403)
    expect((await add('board', eventId, { userId: users.member.id })).status).toBe(422)
    const added = await add('board', eventId, { userId: users.member.id, reason: 'Có tới mà quên quét' })
    expect([added.status, added.body.item.attendanceStatus, added.body.item.checkedInAt]).toEqual([201, 'PRESENT', null])
    expect(await db.auditLog.findFirst({ where: { action: 'event.edit_checkin', targetId: added.body.item.id } })).toMatchObject({ reason: 'Có tới mà quên quét' })
  })

  it('tìm không dấu trong CLB và trong danh sách, không trả email hay MSSV', async () => {
    const eventId = await createEvent()
    await seat(eventId, { userId: users.member.id })
    await guestSeat(eventId, `Đặng Khách ${tag}`)
    const found = await call('manager', 'POST', `/admin/events/${eventId}/people/search`, { q: `dang member ${tag}` })
    expect(found.body.items).toEqual([{ key: users.member.id, userId: users.member.id, fullName: `Đặng member ${tag}`, department: `Ban a ${tag}`, avatarUrl: null, listed: true, attendanceStatus: 'NOT_MARKED' }])
    const guest = await call('manager', 'POST', `/admin/events/${eventId}/people/search`, { q: `dang khach ${tag}` })
    expect(guest.body.items).toEqual([expect.objectContaining({ userId: null, listed: true })])
  })
})

describe('chiếu mã', () => {
  const open = (eventId: string) => call('manager', 'POST', `/admin/events/${eventId}/check-in/open`)

  it('mở lại vẫn mã cũ, màn chiếu chỉ hiện tên gọi của khách, mã không vào nhật ký', async () => {
    const eventId = await createEvent()
    const first = await open(eventId)
    expect(first.status).toBe(200)
    expect(first.body.code).toMatch(/^\d{6}$/)
    expect(first.body.qrSvg).toContain('<svg')
    expect((await open(eventId)).body.code).toBe(first.body.code)

    const guest = await guestSeat(eventId, 'Phạm Hữu Phước')
    await call('manager', 'PATCH', `/admin/events/${eventId}/attendance`, { marks: [{ registrationId: guest.id, to: 'PRESENT' }] })
    const screen = await call('manager', 'GET', `/admin/events/${eventId}/screen`)
    expect(screen.body).toEqual({ open: true, present: 1, latest: { name: 'Phước', avatarUrl: null } })
    const logs = await db.auditLog.findMany({ where: { targetId: { in: [eventId, guest.id] } } })
    expect(JSON.stringify(logs)).not.toContain(first.body.code)

    await finalize(eventId)
    expect((await db.event.findUniqueOrThrow({ where: { id: eventId } })).checkInCode).toBeNull()
    expect((await call('manager', 'GET', `/admin/events/${eventId}/screen`)).body.open).toBe(false)
    expect((await open(eventId)).status).toBe(409)
  })

  it('chỉ mở từ 60 phút trước giờ bắt đầu tới 12 giờ sau giờ kết thúc', async () => {
    const at = (start: number, end: number) => createEvent({ startAt: new Date(Date.now() + start * HOUR), endAt: new Date(Date.now() + end * HOUR) })
    expect((await open(await at(1.1, 3))).status).toBe(409)
    expect((await open(await at(0.9, 3))).status).toBe(200)
    expect((await open(await at(-14, -11.9))).status).toBe(200)
    expect((await open(await at(-14, -12.1))).status).toBe(409)
  })
})

describe('chốt và lời báo bị ghi vắng', () => {
  it('người chưa điểm danh thành vắng; chốt song song chỉ một lượt thắng; sau chốt không lưu theo lô được nữa', async () => {
    const eventId = await createEvent()
    const [came, missing] = [await guestSeat(eventId, 'Có tới'), await guestSeat(eventId, 'Chưa tới')]
    await call('manager', 'PATCH', `/admin/events/${eventId}/attendance`, { marks: [{ registrationId: came.id, to: 'PRESENT' }] })
    const results = await Promise.all((['manager', 'board'] as const).map((who) => finalize(eventId, who)))
    expect(results.map(({ status }) => status).sort()).toEqual([200, 409])
    expect((await row(came.id)).attendanceStatus).toBe('PRESENT')
    expect((await row(missing.id)).attendanceStatus).toBe('ABSENT')
    expect((await call('board', 'PATCH', `/admin/events/${eventId}/attendance`, { marks: [{ registrationId: missing.id, to: 'PRESENT' }] })).status).toBe(409)
    expect((await row(missing.id)).attendanceStatus).toBe('ABSENT')
  })

  it('chốt cùng lúc với quét mã, thêm nhanh và điểm danh: không ai còn lơ lửng, có mặt thì có giấy', async () => {
    const eventId = await createEvent()
    const held = await seat(eventId, { userId: users.member.id })
    const guest = await guestSeat(eventId, 'Khách')
    const { code } = (await call('manager', 'POST', `/admin/events/${eventId}/check-in/open`)).body
    const [closed, scanned, added, marked] = await Promise.all([
      finalize(eventId),
      call('member', 'POST', '/portal/check-in', { code }),
      call('manager', 'POST', `/admin/events/${eventId}/registrations`, { userId: users.friend.id, markPresent: true }),
      call('manager', 'PATCH', `/admin/events/${eventId}/attendance`, { marks: [{ registrationId: guest.id, to: 'PRESENT' }] }),
    ])
    expect(closed!.status).toBe(200)
    // Lượt nào tới sau lúc chốt thì bị từ chối và không để lại gì.
    expect([200, 404, 409]).toContain(scanned!.status)
    expect([201, 403]).toContain(added!.status)
    expect([200, 409]).toContain(marked!.status)
    expect((await row(held.id)).attendanceStatus).toBe(scanned!.status === 200 ? 'PRESENT' : 'ABSENT')
    expect((await row(guest.id)).attendanceStatus).toBe(marked!.status === 200 ? 'PRESENT' : 'ABSENT')
    expect(await db.eventRegistration.count({ where: { eventId, userId: users.friend.id } })).toBe(added!.status === 201 ? 1 : 0)
    const members = { eventId, userId: { not: null }, attendanceStatus: 'PRESENT' } as const
    expect(await db.certificate.count({ where: { registration: { eventId }, revokedAt: null } })).toBe(await db.eventRegistration.count({ where: members }))
  })

  it('hai người trong Ban Chủ nhiệm sửa cùng một bạn: người sau được báo; đã chốt thì không về lại chưa điểm danh', async () => {
    const eventId = await createEvent()
    const { id } = await guestSeat(eventId, 'Khách')
    await finalize(eventId)
    const correct = (attendanceStatus: string, from: string) =>
      call('board', 'PATCH', `/admin/events/${eventId}/registrations/${id}/attendance`, { attendanceStatus, from, reason: 'Tới trễ' })
    expect((await correct('PRESENT', 'ABSENT')).status).toBe(200)
    expect((await correct('EXCUSED', 'ABSENT')).status).toBe(409)
    expect((await correct('NOT_MARKED', 'PRESENT')).status).toBe(422)
    expect((await row(id)).attendanceStatus).toBe('PRESENT')
  })

  it('chỉ Ban Chủ nhiệm trả lời lời báo, mỗi lời báo một lần', async () => {
    const eventId = await createEvent({ attendanceFinalizedAt: new Date() })
    const appeal = { attendanceStatus: 'ABSENT', appealAt: new Date(), appealNote: 'Mình ngồi cuối phòng.', appealWitnessId: users.friend.id } as const
    const yes = await seat(eventId, { userId: users.member.id, ...appeal })
    const no = await guestSeat(eventId, 'Khách', { ...appeal, registeredAt: new Date(Date.now() - 86_400_000) })
    const none = await guestSeat(eventId, 'Không báo', { attendanceStatus: 'ABSENT' })
    const answer = (who: UserKey, id: string, accept: boolean) => call(who, 'POST', `/admin/events/${eventId}/claims/${id}`, { accept })

    const list = await call('manager', 'GET', `/admin/events/${eventId}/attendance`)
    expect(list.body.items[0].appeal).toMatchObject({ note: 'Mình ngồi cuối phòng.', witness: `Đặng friend ${tag}` })
    expect((await answer('manager', yes.id, true)).status).toBe(403)
    expect((await answer('board', none.id, true)).status).toBe(404)
    const elsewhere = await createEvent({ attendanceFinalizedAt: new Date() })
    expect((await call('board', 'POST', `/admin/events/${elsewhere}/claims/${yes.id}`, { accept: true })).status).toBe(404)

    expect((await answer('board', yes.id, true)).body).toMatchObject({ attendanceStatus: 'PRESENT', appeal: null })
    expect((await answer('board', yes.id, false)).status).toBe(409)
    expect((await answer('board', no.id, false)).body).toMatchObject({ attendanceStatus: 'ABSENT', appeal: null })
    expect((await row(yes.id)).attendanceStatus).toBe('PRESENT')
  })
})

describe('danh sách giữ chỗ', () => {
  it('ai mới giữ chỗ nằm trên, lọc theo loại người, số Zalo theo đúng quyền', async () => {
    const eventId = await createEvent()
    await seat(eventId, { userId: users.member.id, registeredAt: new Date(Date.now() - 3 * HOUR) })
    await seat(eventId, { userId: users.friend.id, registeredAt: new Date(Date.now() - 2 * HOUR) })
    await guestSeat(eventId, 'Khách UMT', { guestStudentId: 'K1234', guestClass: 'KT25A', guestPhone: '0900000181', registeredAt: new Date(Date.now() - HOUR) })
    await guestSeat(eventId, 'Khách trường khác', { guestKind: 'OTHER_SCHOOL', guestSchool: 'Đại học Sài Gòn' })
    await guestSeat(eventId, 'Đã hủy', { status: 'CANCELLED' })
    const search = (who: UserKey, body = {}) => call(who, 'POST', `/admin/events/${eventId}/registrations/search`, { status: 'REGISTERED', ...body })

    const all = await search('manager')
    expect(all.body.items.map((item: { kind: string; phone: string | null }) => [item.kind, item.phone])).toEqual([
      ['OTHER_SCHOOL', null],
      ['UMT', '0900000181'],
      ['MEMBER', null], // thành viên ban khác chưa bật cho hiện số
      ['MEMBER', '0900000180'],
    ])
    expect([all.body.kindCounts, all.body.cancelledCount]).toEqual([{ MEMBER: 2, UMT: 1, OTHER_SCHOOL: 1, GUEST: 0 }, 1])
    expect((await search('board')).body.items[2].phone).toBe('0900000180')
    expect((await search('manager', { who: 'UMT' })).body.items).toEqual([expect.objectContaining({ fullName: 'Khách UMT', className: 'KT25A' })])
    expect((await search('manager', { search: 'k1234' })).body.total).toBe(1)
  })

  it('tệp tải về không có mã vé, số điện thoại hay lý do báo bận, và chặn công thức trong tên', async () => {
    const eventId = await createEvent()
    const guest = await guestSeat(eventId, '=HYPERLINK("x")', { guestPhone: '0900000182', busyReason: 'EXAM', busyNote: 'Trùng lịch thi' })
    const file = await call('manager', 'POST', `/admin/events/${eventId}/registrations/export`, { status: 'REGISTERED' })
    const csv = (await app.inject({ url: `/portal/exports/${file.body.id}/download`, headers: { 'x-test-user': 'manager' } })).body
    await db.exportFile.delete({ where: { id: file.body.id } })
    expect(csv).toContain("'=HYPERLINK")
    for (const secret of [guest.registrationCode, '0900000182', 'Trùng lịch thi']) expect(csv).not.toContain(secret)
  })

  it('chép email theo bộ lọc, có ghi nhật ký', async () => {
    const eventId = await createEvent()
    await seat(eventId, { userId: users.member.id })
    await guestSeat(eventId, 'Đã hủy', { status: 'CANCELLED' })
    const result = await call('manager', 'POST', `/admin/events/${eventId}/registrations/emails`, { status: 'REGISTERED' })
    expect(result.body).toEqual({ emails: [`dd-member-${tag}@test.local`] })
    expect(await db.auditLog.count({ where: { action: 'event.export', targetId: eventId } })).toBe(1)
  })
})
