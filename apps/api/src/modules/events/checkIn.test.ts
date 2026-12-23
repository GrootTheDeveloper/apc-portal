import { randomInt, randomUUID } from 'node:crypto'

import type { FastifyInstance } from 'fastify'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { buildApp } from '../../app.js'
import { loadConfig } from '../../config.js'
import { db } from '../../db/client.js'
import type { Prisma } from '../../db/generated/client.js'
import type { AuthUser } from '../auth/rbac.js'

// Tự điểm danh bằng mã, báo bận, báo bị ghi vắng, trên database thật. Người dùng giả qua header x-test-user.
const config = loadConfig({ NODE_ENV: 'test' })
const tag = randomUUID().slice(0, 8)
const HOUR = 3_600_000
const fromNow = (hours: number) => new Date(Date.now() + hours * HOUR)

type UserKey = 'manager' | 'board' | 'member' | 'mate' | 'outsider' | 'guesser'
const users = {} as Record<UserKey, AuthUser>
const userIds: string[] = []
const departmentIds: string[] = []
const eventIds: string[] = []
const emails: string[] = []

const actAs = (target: FastifyInstance) =>
  target.addHook('onRequest', async (request) => {
    request.user = users[request.headers['x-test-user'] as UserKey] ?? null
  })
const app = buildApp(config)

async function call(user: UserKey | null, method: 'GET' | 'POST', url: string, payload?: Record<string, unknown>, target = app) {
  const response = await target.inject({
    method,
    url,
    ...(payload && { payload }),
    headers: { origin: 'http://localhost:5173', ...(user ? { 'x-test-user': user } : {}) },
  })
  return { status: response.statusCode, body: response.json() }
}

/** Mã chưa buổi nào dùng. */
async function freeCode(): Promise<string> {
  const code = String(randomInt(1_000_000)).padStart(6, '0')
  return (await db.event.count({ where: { checkInCode: code } })) > 0 ? freeCode() : code
}

/** Buổi mở cho sinh viên, có số chỗ, đang diễn ra, đã có mã. */
async function createEvent(data: Partial<Prisma.EventUncheckedCreateInput> = {}) {
  const code = await freeCode()
  const event = await db.event.create({
    data: {
      title: `Buổi quét mã ${tag}`,
      slug: `quet-ma-${randomUUID()}`,
      description: 'Buổi thử',
      eventType: 'Workshop',
      status: 'PUBLISHED',
      audience: 'PUBLIC',
      capacity: 40,
      allowGuestRegistration: true,
      departmentId: departmentIds[0]!,
      createdById: users.manager.id,
      startAt: fromNow(-1),
      endAt: fromNow(1),
      checkInCode: code,
      ...data,
    },
  })
  eventIds.push(event.id)
  return { id: event.id, code }
}
const upcoming = { startAt: fromNow(48), endAt: fromNow(50), checkInCode: null }
const finalized = () => ({ startAt: fromNow(-5), endAt: fromNow(-3), attendanceFinalizedAt: fromNow(-2), checkInCode: null })

const seat = (eventId: string, data: Partial<Prisma.EventRegistrationUncheckedCreateInput>) =>
  db.eventRegistration.create({ data: { eventId, registrationCode: randomUUID(), ...data } })
const mine = (eventId: string, user: UserKey) => db.eventRegistration.findUnique({ where: { eventId_userId: { eventId, userId: users[user].id } } })
const newEmail = () => {
  const email = `qm-${randomUUID()}@test.local`
  emails.push(email)
  return email
}
const umt = { kind: 'UMT', fullName: 'Lê Thu Hà', studentId: 'QM2400001', className: 'QTKD-K7', consent: true }

beforeAll(async () => {
  actAs(app)
  await app.ready()
  for (const code of ['a', 'b']) {
    departmentIds.push((await db.department.create({ data: { name: `Ban ${code} ${tag}`, code: `qm-${code}-${tag}` } })).id)
  }
  const [a, b] = departmentIds as [string, string]
  const make = async (key: UserKey, departmentId: string | null, role?: 'DEPARTMENT_MANAGER' | 'BOARD') => {
    const user = await db.user.create({
      data: {
        username: `qm-${key}-${tag}`,
        email: `qm-${key}-${tag}@test.local`,
        passwordHash: 'khong-dung',
        fullName: `Đặng ${key} ${tag}`,
        studentId: `QM${key}${tag}`.slice(0, 20),
        departmentId,
        status: 'ACTIVE',
        phoneNumber: '0900000190',
        mustChangePassword: false,
      },
    })
    userIds.push(user.id)
    const roles: AuthUser['roles'] = [{ role: 'MEMBER', departmentId }]
    if (role) {
      const scope = role === 'BOARD' ? null : departmentId
      roles.push({ role, departmentId: scope })
      await db.userRole.create({ data: { userId: user.id, role, departmentId: scope, status: 'ACTIVE', startsAt: fromNow(-24), reason: 'Dữ liệu thử' } })
    }
    users[key] = { id: user.id, departmentId, roles }
  }
  await make('manager', a, 'DEPARTMENT_MANAGER')
  await make('board', null, 'BOARD')
  await make('member', a)
  await make('mate', a)
  await make('outsider', b)
  await make('guesser', b)
})

afterAll(async () => {
  await app.close()
  const seatIds = (await db.eventRegistration.findMany({ where: { eventId: { in: eventIds } }, select: { id: true } })).map(({ id }) => id)
  await db.auditLog.deleteMany({ where: { OR: [{ actorId: { in: userIds } }, { targetId: { in: [...eventIds, ...seatIds] } }] } })
  await db.consentRecord.deleteMany({ where: { subjectType: 'EVENT_REGISTRATION', subjectId: { in: seatIds } } })
  await db.memberNotice.deleteMany({ where: { userId: { in: userIds } } })
  await db.notificationDelivery.deleteMany({ where: { recipient: { in: emails } } })
  await db.certificate.deleteMany({ where: { registrationId: { in: seatIds } } })
  await db.eventRegistration.deleteMany({ where: { id: { in: seatIds } } })
  await db.event.deleteMany({ where: { id: { in: eventIds } } })
  await db.userRole.deleteMany({ where: { userId: { in: userIds } } })
  await db.user.deleteMany({ where: { id: { in: userIds } } })
  await db.department.deleteMany({ where: { id: { in: departmentIds } } })
})

describe('thành viên tự điểm danh', () => {
  it('chưa đăng nhập thì 401', async () => {
    const { code } = await createEvent()
    expect((await call(null, 'POST', '/portal/check-in/lookup', { code })).status).toBe(401)
    expect((await call(null, 'POST', '/portal/check-in', { code })).status).toBe(401)
  })

  it('xem đúng buổi, bấm một lần là có mặt, bấm lại giữ giờ vào lần đầu; mã không vào nhật ký', async () => {
    const { id, code } = await createEvent()
    const held = await seat(id, { userId: users.member.id })
    const before = await call('member', 'POST', '/portal/check-in/lookup', { code })
    expect(before).toMatchObject({ status: 200, body: { event: { id }, seat: 'held', present: false, checkedInAt: null } })

    const first = await call('member', 'POST', '/portal/check-in', { code })
    expect(first).toMatchObject({ status: 200, body: { first: true, event: { id } } })
    expect(first.body.presentCount).toBeGreaterThanOrEqual(1)
    const again = await call('member', 'POST', '/portal/check-in', { code })
    expect(again.body).toMatchObject({ first: false, checkedInAt: first.body.checkedInAt, presentCount: first.body.presentCount })
    expect((await call('member', 'POST', '/portal/check-in/lookup', { code })).body).toMatchObject({ present: true, checkedInAt: first.body.checkedInAt })

    const logs = await db.auditLog.findMany({ where: { targetId: held.id } })
    expect(logs).toHaveLength(1)
    expect(logs[0]).toMatchObject({ actorId: users.member.id, action: 'event.checkin' })
    expect(JSON.stringify(logs)).not.toContain(code)
  })

  it('hai lượt bấm cùng lúc chỉ ghi một lần', async () => {
    const { id, code } = await createEvent()
    const results = await Promise.all([1, 2, 3].map(async () => call('member', 'POST', '/portal/check-in', { code })))
    expect(results.map(({ status }) => status)).toEqual([200, 200, 200])
    expect(results.filter(({ body }) => body.first)).toHaveLength(1)
    expect(await db.eventRegistration.count({ where: { eventId: id } })).toBe(1)
  })

  it('chưa giữ chỗ vẫn ghi được khi buổi đủ chỗ; chỗ đã hủy thì mở lại với mã vé mới', async () => {
    const full = await createEvent({ capacity: 1 })
    await seat(full.id, { userId: users.mate.id })
    expect((await call('member', 'POST', '/portal/check-in/lookup', { code: full.code })).body.seat).toBe('none')
    expect((await call('member', 'POST', '/portal/check-in', { code: full.code })).body.first).toBe(true)

    const other = await createEvent()
    const cancelled = await seat(other.id, { userId: users.member.id, status: 'CANCELLED', cancelledAt: new Date() })
    await call('member', 'POST', '/portal/check-in', { code: other.code })
    const row = await mine(other.id, 'member')
    expect(row).toMatchObject({ id: cancelled.id, status: 'REGISTERED', cancelledAt: null, attendanceStatus: 'PRESENT' })
    expect(row?.registrationCode).not.toBe(cancelled.registrationCode)
  })

  it('buổi của ban khác trả cùng câu 404 với mã sai', async () => {
    const { code } = await createEvent({ audience: 'DEPARTMENT', capacity: null })
    const hidden = await call('outsider', 'POST', '/portal/check-in', { code })
    const wrong = await call('outsider', 'POST', '/portal/check-in', { code: await freeCode() })
    expect(hidden.status).toBe(404)
    expect(hidden.body.message).toBe(wrong.body.message)
    expect((await call('member', 'POST', '/portal/check-in/lookup', { code })).body.seat).toBe('free')
  })

  it('chưa tới giờ hoặc đang hoãn thì 409, đã chốt thì nói rõ lý do; mã sai dạng 422', async () => {
    const early = await createEvent({ startAt: fromNow(3), endAt: fromNow(5) })
    expect(await call('member', 'POST', '/portal/check-in', { code: early.code })).toMatchObject({ status: 409, body: { reason: 'unavailable' } })
    const postponed = await createEvent({ postponedAt: new Date() })
    expect((await call('member', 'POST', '/portal/check-in', { code: postponed.code })).status).toBe(409)

    const closed = await createEvent()
    await db.event.update({ where: { id: closed.id }, data: { attendanceFinalizedAt: new Date(), checkInCode: null } })
    const late = await call('member', 'POST', '/portal/check-in', { code: closed.code, eventId: closed.id })
    expect(late).toMatchObject({ status: 409, body: { reason: 'finalized', eventId: closed.id } })
    expect(await mine(closed.id, 'member')).toBeNull()
    // Quét lại sau khi chốt: máy còn nhớ id buổi nên vẫn được báo là đã chốt.
    expect(await call('member', 'POST', '/portal/check-in/lookup', { code: closed.code, eventId: closed.id })).toMatchObject({ status: 409, body: { reason: 'finalized' } })

    expect((await call('member', 'POST', '/portal/check-in', { code: '12 456' })).status).toBe(422)
  })
})

describe('quét mã sau khi buổi đã chốt', () => {
  it('thành viên và khách đều được báo là đã chốt, không phải mã sai; không mở lại mã được', async () => {
    const closed = await createEvent({ startAt: fromNow(-3), endAt: fromNow(-1), attendanceFinalizedAt: new Date() })
    for (const path of ['/portal/check-in/lookup', '/portal/check-in']) {
      expect(await call('member', 'POST', path, { code: closed.code }), path).toMatchObject({ status: 409, body: { reason: 'finalized', eventId: closed.id } })
    }
    expect(await call(null, 'POST', '/public/check-ins/lookup', { code: closed.code })).toMatchObject({ status: 409, body: { reason: 'finalized' } })
    expect(await db.eventRegistration.count({ where: { eventId: closed.id } })).toBe(0)
    expect((await call('manager', 'POST', `/admin/events/${closed.id}/check-in/open`)).status).toBe(409)
  })
})

describe('khách tự điểm danh', () => {
  it('đã giữ chỗ: gõ email là có mặt, không bao giờ nhận lại mã vé', async () => {
    const { id, code } = await createEvent()
    const email = newEmail()
    const held = await seat(id, { guestEmail: email, guestFullName: 'Trần Bảo Ngọc', guestKind: 'WORKING' })
    expect((await call(null, 'POST', '/public/check-ins/lookup', { code })).body).toEqual({ event: expect.objectContaining({ id }) })

    const first = await call(null, 'POST', '/public/check-ins', { code, email: email.toUpperCase() })
    expect(first).toMatchObject({ status: 200, body: { status: 'PRESENT', name: 'Ngọc', registrationCode: null } })
    const again = await call(null, 'POST', '/public/check-ins', { code, email, guest: umt })
    expect(again.body).toMatchObject({ status: 'PRESENT', checkedInAt: first.body.checkedInAt, registrationCode: null })
    for (const { body } of [first, again]) {
      const text = JSON.stringify(body)
      expect(text).not.toContain(held.registrationCode)
      expect(text).not.toContain('Trần')
    }
  })

  it('chưa giữ chỗ: hỏi thêm thông tin rồi ghi chỗ, lượt có mặt, lời đồng ý và email xác nhận', async () => {
    const { id, code } = await createEvent()
    const email = newEmail()
    expect((await call(null, 'POST', '/public/check-ins', { code, email })).body).toEqual({ status: 'NEEDS_INFO' })
    expect(await db.eventRegistration.count({ where: { eventId: id } })).toBe(0)

    const done = await call(null, 'POST', '/public/check-ins', { code, email, guest: { ...umt, keepContact: true } })
    const row = await db.eventRegistration.findUniqueOrThrow({ where: { eventId_guestEmail: { eventId: id, guestEmail: email } } })
    expect(done).toMatchObject({ status: 200, body: { status: 'PRESENT', name: 'Hà', registrationCode: row.registrationCode } })
    expect(row).toMatchObject({ attendanceStatus: 'PRESENT', guestKind: 'UMT', guestStudentId: 'QM2400001', guestClass: 'QTKD-K7', guestSchool: null })
    const consents = await db.consentRecord.findMany({ where: { subjectId: row.id }, select: { purpose: true } })
    expect(consents.map(({ purpose }) => purpose).sort()).toEqual(['CONTACT_KEEP', 'EVENT_REGISTRATION'])
    expect(await db.notificationDelivery.count({ where: { recipient: email, type: 'EVENT_REGISTRATION_CONFIRMED' } })).toBe(1)
    const logs = await db.auditLog.findMany({ where: { targetId: row.id } })
    expect(logs).toHaveLength(1)
    expect(JSON.stringify(logs)).not.toContain(code)

    // Gửi lại (bấm hai lần, mất mạng giữa chừng) thì không lộ mã nữa.
    expect((await call(null, 'POST', '/public/check-ins', { code, email, guest: umt })).body.registrationCode).toBeNull()
  })

  it('chưa đồng ý hoặc thiếu ô thì 422 đúng tên ô; không xin giữ liên lạc thì không ghi', async () => {
    const { id, code } = await createEvent()
    const email = newEmail()
    const refused = await call(null, 'POST', '/public/check-ins', { code, email, guest: { ...umt, consent: false, className: '', studentId: '' } })
    expect(refused.status).toBe(422)
    // Mỗi ô một câu, ô để trống không báo hai lỗi.
    expect(refused.body.issues.map(({ path }: { path: string }) => String(path)).sort()).toEqual(['className', 'consent', 'studentId'])

    await call(null, 'POST', '/public/check-ins', { code, email, guest: { kind: 'OTHER_SCHOOL', fullName: 'Võ An', school: 'Đại học Thử', consent: true } })
    const row = await db.eventRegistration.findUniqueOrThrow({ where: { eventId_guestEmail: { eventId: id, guestEmail: email } } })
    expect(row).toMatchObject({ guestSchool: 'Đại học Thử', guestStudentId: null })
    expect(await db.consentRecord.count({ where: { subjectId: row.id, purpose: 'CONTACT_KEEP' } })).toBe(0)
  })

  it('buổi đủ chỗ hoặc chỉ nhận thành viên: người mới 409, người đã có chỗ vẫn vào được', async () => {
    const full = await createEvent({ capacity: 1 })
    const email = newEmail()
    await seat(full.id, { guestEmail: email, guestFullName: 'Khách' })
    expect(await call(null, 'POST', '/public/check-ins', { code: full.code, email: newEmail(), guest: umt })).toMatchObject({ status: 409, body: { reason: 'full' } })
    expect((await call(null, 'POST', '/public/check-ins', { code: full.code, email })).body.status).toBe('PRESENT')

    const membersOnly = await createEvent({ allowGuestRegistration: false })
    expect(await call(null, 'POST', '/public/check-ins', { code: membersOnly.code, email: newEmail() })).toMatchObject({ status: 409, body: { reason: 'members_only' } })
  })

  it('buổi nội bộ và mã sai trả cùng một câu 404; đã chốt thì 409', async () => {
    const internal = await createEvent({ audience: 'CLUB', capacity: null })
    const hidden = await call(null, 'POST', '/public/check-ins/lookup', { code: internal.code })
    const wrong = await call(null, 'POST', '/public/check-ins/lookup', { code: await freeCode() })
    expect([hidden.status, wrong.status]).toEqual([404, 404])
    expect(hidden.body.message).toBe(wrong.body.message)
    expect((await call(null, 'POST', '/public/check-ins', { code: internal.code, email: newEmail(), guest: umt })).status).toBe(404)

    const closed = await createEvent(finalized())
    const late = await call(null, 'POST', '/public/check-ins', { code: await freeCode(), eventId: closed.id, email: newEmail(), guest: umt })
    expect(late).toMatchObject({ status: 409, body: { reason: 'finalized' } })
  })
})

describe('giới hạn lượt', () => {
  it('sai nhiều lần thì 429, kể cả khi xen một mã đúng, và mã đúng cũng phải chờ', async () => {
    const limited = buildApp({ ...config, LOOKUP_MAX_ATTEMPTS: 2 })
    actAs(limited)
    await limited.ready()
    try {
      const { code } = await createEvent()
      const attempt = async (user: UserKey | null, value: string) =>
        (await call(user, 'POST', user ? '/portal/check-in/lookup' : '/public/check-ins/lookup', { code: value }, limited)).status
      const wrong = await freeCode()
      expect([await attempt('guesser', wrong), await attempt('guesser', code), await attempt('guesser', wrong), await attempt('guesser', code)]).toEqual([404, 200, 404, 429])
      expect(await attempt('member', code)).toBe(200)

      // Khách đếm chung theo địa chỉ mạng, trần rộng hơn mười lần.
      const guests = []
      for (let index = 0; index < 20; index += 1) guests.push(await attempt(null, wrong))
      expect(new Set(guests)).toEqual(new Set([404]))
      expect(await attempt(null, code)).toBe(429)
    } finally {
      await limited.close()
    }
  })
})

describe('giới hạn lượt theo tài khoản', () => {
  it('đổi địa chỉ mạng liên tục hay gửi cùng lúc cũng không dò mã được', async () => {
    const limited = buildApp(config)
    actAs(limited)
    await limited.ready()
    try {
      const code = await freeCode()
      const guesses = await Promise.all(
        Array.from({ length: 40 }, (_, index) =>
          limited.inject({
            method: 'POST',
            url: '/portal/check-in',
            payload: { code },
            headers: { origin: 'http://localhost:5173', 'x-test-user': 'guesser' },
            remoteAddress: `10.9.0.${index + 1}`,
          }),
        ),
      )
      const count = (status: number) => guesses.filter(({ statusCode }) => statusCode === status).length
      expect([count(404), count(429)]).toEqual([30, 10])
      expect((await call('member', 'POST', '/portal/check-in/lookup', { code }, limited)).status).toBe(404)
    } finally {
      await limited.close()
    }
  })
})

describe('báo bận', () => {
  it('báo, đổi lý do, rút lại; chỗ và kết quả giữ nguyên; người giữ chỗ không thấy trong danh sách bạn bè đi cùng', async () => {
    const { id } = await createEvent(upcoming)
    await seat(id, { userId: users.member.id })
    const url = `/portal/events/${id}/busy`
    const sent = await call('member', 'POST', url, { reason: 'EXAM', note: '  Thi Vi mô ' })
    expect(sent).toMatchObject({ status: 200, body: { busy: { reason: 'EXAM', note: 'Thi Vi mô' }, canChangeBusy: true, canCheckIn: false, attendanceStatus: 'NOT_MARKED' } })
    expect(sent.body.host.fullName).toContain('manager')
    expect((await call('member', 'POST', url, { reason: 'OTHER' })).body.busy).toEqual({ reason: 'OTHER', note: null })
    expect(await mine(id, 'member')).toMatchObject({ status: 'REGISTERED', attendanceStatus: 'NOT_MARKED', busyReason: 'OTHER' })

    expect((await call('member', 'POST', `${url}/cancel`)).body.busy).toBeNull()
    expect((await call('member', 'POST', `${url}/cancel`)).status).toBe(409)
  })

  it('buổi khỏi giữ chỗ cũng báo được', async () => {
    const { id } = await createEvent({ ...upcoming, audience: 'CLUB', capacity: null })
    expect((await call('member', 'GET', `/portal/events/${id}/my-attendance`)).body).toMatchObject({ canChangeBusy: true, busy: null })
    expect((await call('member', 'POST', `/portal/events/${id}/busy`, { reason: 'HOMETOWN' })).body.busy.reason).toBe('HOMETOWN')
    // Lời báo bận không phải một lượt giữ chỗ, và khi buổi đã chốt cũng không thành một lượt vắng.
    const detail = async () => (await call('member', 'GET', `/portal/events/${id}`)).body
    expect(await detail()).toMatchObject({ registeredCount: 0, state: 'free', myAttendance: 'NONE' })
    await db.event.update({ where: { id }, data: { startAt: fromNow(-5), endAt: fromNow(-3), attendanceFinalizedAt: fromNow(-2) } })
    expect(await detail()).toMatchObject({ registeredCount: 0, myAttendance: 'NONE' })
    const past = await call('member', 'GET', '/portal/events?when=past&pageSize=100')
    expect(past.body.items.find((item: { id: string }) => item.id === id)).toMatchObject({ registeredCount: 0, myAttendance: 'NONE' })
    await db.event.update({ where: { id }, data: { startAt: fromNow(48), endAt: fromNow(50), attendanceFinalizedAt: null } })
    // Rút lại thì không để lại một lượt giữ chỗ, và vẫn báo lại được.
    expect((await call('member', 'POST', `/portal/events/${id}/busy/cancel`)).body).toMatchObject({ busy: null, canChangeBusy: true })
    expect(await mine(id, 'member')).toMatchObject({ status: 'CANCELLED', busyReason: null })
    expect((await call('member', 'POST', `/portal/events/${id}/busy`, { reason: 'WORK' })).body.busy.reason).toBe('WORK')
  })

  it('từ chối: chưa đăng nhập, ban khác, chưa giữ chỗ, buổi đã bắt đầu, lý do không có trong danh sách', async () => {
    const { id } = await createEvent({ ...upcoming, audience: 'DEPARTMENT', capacity: null })
    for (const [method, path] of [['GET', 'my-attendance'], ['POST', 'busy'], ['POST', 'busy/cancel'], ['POST', 'appeal'], ['POST', 'appeal/cancel']] as const) {
      const payload = path === 'busy' ? { reason: 'WORK' } : path === 'appeal' ? { note: 'Mình có đến' } : undefined
      const url = `/portal/events/${id}/${path}`
      expect([(await call(null, method, url, payload)).status, (await call('outsider', method, url, payload)).status], path).toEqual([401, 404])
    }
    expect((await call('member', 'POST', `/portal/events/${id}/busy`, { reason: 'SICK' })).status).toBe(422)

    const seated = await createEvent(upcoming)
    expect((await call('member', 'POST', `/portal/events/${seated.id}/busy`, { reason: 'WORK' })).status).toBe(409)
    const started = await createEvent()
    await seat(started.id, { userId: users.member.id })
    expect((await call('member', 'GET', `/portal/events/${started.id}/my-attendance`)).body).toMatchObject({ canCheckIn: true, canChangeBusy: false, canAppeal: false })
    expect((await call('member', 'POST', `/portal/events/${started.id}/busy`, { reason: 'WORK' })).status).toBe(409)
  })
})

describe('báo bị ghi vắng', () => {
  it('gửi kèm bạn nhớ mình có mặt, gửi hai lần 409, rút lại được khi chưa ai xem', async () => {
    const { id } = await createEvent(finalized())
    await seat(id, { userId: users.member.id, attendanceStatus: 'ABSENT', registeredAt: fromNow(-48) })
    const before = await call('member', 'GET', `/portal/events/${id}/my-attendance`)
    expect(before.body).toMatchObject({ attendanceStatus: 'ABSENT', canAppeal: true, appeal: null })
    expect(before.body.witnesses.map((person: { id: string }) => person.id)).toContain(users.mate.id)
    expect(Object.keys(before.body.witnesses[0]).sort()).toEqual(['fullName', 'id'])

    const url = `/portal/events/${id}/appeal`
    expect((await call('member', 'POST', url, { note: 'Mình ngồi bàn 3', witnessId: users.outsider.id })).status).toBe(404)
    const sent = await call('member', 'POST', url, { note: 'Mình ngồi bàn 3', witnessId: users.mate.id })
    expect(sent).toMatchObject({ status: 201, body: { canAppeal: false, attendanceStatus: 'ABSENT', appeal: { state: 'pending', note: 'Mình ngồi bàn 3' } } })
    expect((await call('member', 'POST', url, { note: 'Lần hai' })).status).toBe(409)
    expect((await call('member', 'POST', `${url}/cancel`)).body).toMatchObject({ canAppeal: true, appeal: null, attendanceStatus: 'ABSENT' })
    expect((await call('member', 'POST', `${url}/cancel`)).status).toBe(409)
  })

  it('không có tên trong danh sách mà lời báo không được nhận thì không để lại một lượt vắng', async () => {
    const { id } = await createEvent(finalized())
    await call('member', 'POST', `/portal/events/${id}/appeal`, { note: 'Mình có đến' })
    const row = await mine(id, 'member')
    expect((await call('board', 'POST', `/admin/events/${id}/claims/${row!.id}`, { accept: false })).status).toBe(200)
    expect(await mine(id, 'member')).toMatchObject({ status: 'CANCELLED', attendanceStatus: 'NOT_MARKED' })
    expect((await call('member', 'GET', `/portal/events/${id}/my-attendance`)).body).toMatchObject({ canAppeal: false, appeal: { state: 'declined' } })
  })

  it('được nhận thì thành có mặt, báo cho người gửi và không rút lại được nữa', async () => {
    const { id } = await createEvent(finalized())
    const row = await seat(id, { userId: users.member.id, attendanceStatus: 'ABSENT', registeredAt: fromNow(-48) })
    await call('member', 'POST', `/portal/events/${id}/appeal`, { note: 'Mình có đến' })
    expect((await call('board', 'POST', `/admin/events/${id}/claims/${row.id}`, { accept: true })).status).toBe(200)
    expect((await call('member', 'GET', `/portal/events/${id}/my-attendance`)).body).toMatchObject({ attendanceStatus: 'PRESENT', canAppeal: false, appeal: { state: 'accepted' } })
    expect((await call('member', 'POST', `/portal/events/${id}/appeal/cancel`)).status).toBe(409)
    const notices = await call('member', 'GET', '/portal/notifications?pageSize=100')
    expect(notices.body.items.find((item: { type: string; data: { eventId?: string } }) => item.type === 'APPEAL_ANSWERED' && item.data.eventId === id)?.data).toMatchObject({
      accepted: true,
    })
  })

  it('không có tên trong danh sách vẫn báo được, Ban Chủ nhiệm thấy; rút lại thì không để lại lượt vắng', async () => {
    const seated = await createEvent(finalized())
    await call('member', 'POST', `/portal/events/${seated.id}/appeal`, { note: 'Mình có đến' })
    expect(await mine(seated.id, 'member')).toMatchObject({ status: 'REGISTERED', attendanceStatus: 'ABSENT' })
    await call('member', 'POST', `/portal/events/${seated.id}/appeal/cancel`)
    expect(await mine(seated.id, 'member')).toMatchObject({ status: 'CANCELLED', attendanceStatus: 'NOT_MARKED', appealAt: null })

    const free = await createEvent({ ...finalized(), audience: 'CLUB', capacity: null })
    await call('member', 'POST', `/portal/events/${free.id}/appeal`, { note: 'Mình có đến' })
    const list = await call('board', 'GET', `/admin/events/${free.id}/attendance`)
    expect(JSON.stringify(list.body)).toContain(`Đặng member ${tag}`)
  })

  it('chưa chốt hoặc đã được ghi có mặt thì 409', async () => {
    const open = await createEvent()
    expect((await call('member', 'POST', `/portal/events/${open.id}/appeal`, { note: 'Mình có đến' })).status).toBe(409)
    const present = await createEvent(finalized())
    await seat(present.id, { userId: users.member.id, attendanceStatus: 'PRESENT', checkedInAt: fromNow(-4) })
    expect((await call('member', 'POST', `/portal/events/${present.id}/appeal`, { note: 'Mình có đến' })).status).toBe(409)
  })
})
