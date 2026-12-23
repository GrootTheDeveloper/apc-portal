import { randomUUID } from 'node:crypto'

import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'

import { buildApp } from '../../app.js'
import { loadConfig } from '../../config.js'
import { db } from '../../db/client.js'
import type { Prisma } from '../../db/generated/client.js'
import { schoolYearOf, schoolYearRange } from '../../lib/clubYear.js'
import type { AuthUser } from '../auth/rbac.js'
import { buildTenure, tenurePeriods } from './tenure.js'

/** Giấy xác nhận: tự có lúc chốt điểm danh, thu hồi khi sửa kết quả, giấy thời gian và vai trò, trang kiểm. */
const tag = randomUUID().slice(0, 8)
const HOUR = 3_600_000
const DAY = 24 * HOUR

type Key = 'manager' | 'board' | 'member' | 'other'
const users = {} as Record<Key, AuthUser>
const eventIds: string[] = []
let dept = ''
let app: ReturnType<typeof buildApp>

async function call(user: Key | null, method: 'GET' | 'POST' | 'PATCH', url: string, payload?: Record<string, unknown>) {
  const response = await app.inject({
    method,
    url,
    headers: { origin: 'http://localhost:5173', ...(user ? { 'x-test-user': user } : {}) },
    ...(payload && { payload }),
  })
  return { status: response.statusCode, body: response.json(), text: response.body }
}

async function newEvent(data: Partial<Prisma.EventUncheckedCreateInput> = {}) {
  const event = await db.event.create({
    data: {
      title: `Buổi có giấy ${tag}`, slug: `giay-${randomUUID()}`, description: 'x', eventType: 'Workshop', status: 'PUBLISHED', audience: 'PUBLIC', capacity: 40,
      location: 'Phòng 502', departmentId: dept, createdById: users.manager.id, startAt: new Date(Date.now() - HOUR), endAt: new Date(Date.now() + HOUR), ...data,
    },
  })
  eventIds.push(event.id)
  return event.id
}
const seat = (eventId: string, data: Partial<Prisma.EventRegistrationUncheckedCreateInput>) =>
  db.eventRegistration.create({ data: { eventId, registrationCode: randomUUID().replaceAll('-', '').slice(0, 12).toUpperCase(), attendanceStatus: 'PRESENT', ...data } })
const finalize = (eventId: string) => call('manager', 'POST', `/admin/events/${eventId}/attendance/finalize`)
const paperOf = (registrationId: string) => db.certificate.findFirst({ where: { registrationId } })
const verify = (code: string) => call(null, 'POST', '/public/certificates/verify', { code })

beforeAll(async () => {
  app = buildApp(loadConfig({ NODE_ENV: 'test' }))
  app.addHook('onRequest', async (request) => {
    request.user = users[request.headers['x-test-user'] as Key] ?? null
  })
  await app.ready()
  dept = (await db.department.create({ data: { name: `Giấy ${tag}`, code: `giay-${tag}` } })).id
  for (const key of ['manager', 'board', 'member', 'other'] as const) {
    const user = await db.user.create({
      data: {
        username: `giay-${key}-${tag}`, email: `giay-${key}-${tag}@test.local`, passwordHash: 'khong-dung', fullName: `Người ${key}`, status: 'ACTIVE',
        departmentId: dept, studentId: `G${key}${tag}`.slice(0, 20), className: 'SE99A',
      },
    })
    const extra: AuthUser['roles'] = key === 'manager' ? [{ role: 'DEPARTMENT_MANAGER', departmentId: dept }] : key === 'board' ? [{ role: 'BOARD', departmentId: null }] : []
    users[key] = { id: user.id, departmentId: dept, roles: [{ role: 'MEMBER', departmentId: dept }, ...extra] }
  }
})

afterAll(async () => {
  const userIds = Object.values(users).map((user) => user.id)
  await db.certificate.deleteMany({ where: { OR: [{ userId: { in: userIds } }, { registration: { eventId: { in: eventIds } } }] } })
  await db.auditLog.deleteMany({ where: { actorId: { in: userIds } } })
  await db.eventRegistration.deleteMany({ where: { eventId: { in: eventIds } } })
  await db.event.deleteMany({ where: { id: { in: eventIds } } })
  await db.userRole.deleteMany({ where: { userId: { in: userIds } } })
  await db.user.deleteMany({ where: { id: { in: userIds } } })
  await db.department.delete({ where: { id: dept } })
  await app.close()
  await db.$disconnect()
})

describe('giấy tự có lúc chốt điểm danh', () => {
  it('chỉ bạn có mặt có giấy, ban tổ chức ghi đúng vai, được báo ở chuông; khách thì chưa', async () => {
    const eventId = await newEvent({ organizers: { create: { userId: users.other.id, label: 'Chụp ảnh' } } })
    const mine = await seat(eventId, { userId: users.member.id })
    const helper = await seat(eventId, { userId: users.other.id })
    const away = await seat(eventId, { userId: users.board.id, attendanceStatus: 'NOT_MARKED' })
    const guest = await seat(eventId, { guestFullName: 'Khách A', guestEmail: `a-${tag}@test.local` })
    expect((await finalize(eventId)).status).toBe(200)

    const paper = await paperOf(mine.id)
    expect(paper).toMatchObject({ kind: 'ATTENDANCE', userId: users.member.id, recipientName: 'Người member', roleLabel: 'Tham dự', revokedAt: null })
    expect(paper!.code).toMatch(/^[2-9A-HJKMNP-Z]{12}$/)
    expect((await paperOf(helper.id))!.roleLabel).toBe('Ban tổ chức')
    expect(await paperOf(away.id)).toBeNull()
    expect(await paperOf(guest.id)).toBeNull()
    expect(await db.memberNotice.count({ where: { userId: users.member.id, type: 'CERTIFICATE_READY', refId: paper!.id } })).toBe(1)
  })

  it('sửa thành vắng thì thu hồi, sửa lại có mặt thì giấy cũ dùng lại được với cùng mã', async () => {
    const eventId = await newEvent()
    const mine = await seat(eventId, { userId: users.member.id })
    await finalize(eventId)
    const { code, id } = (await paperOf(mine.id))!
    const correct = (attendanceStatus: string) => call('board', 'PATCH', `/admin/events/${eventId}/registrations/${mine.id}/attendance`, { attendanceStatus, reason: 'Ghi nhầm' })

    expect((await correct('ABSENT')).status).toBe(200)
    const revoked = await verify(code)
    expect(revoked.body).toEqual({ valid: false, code, revokedAt: expect.any(String) })
    expect((await call('member', 'GET', `/portal/certificates/${id}`)).status).toBe(404)

    expect((await correct('PRESENT')).status).toBe(200)
    expect((await verify(code)).body).toMatchObject({ valid: true, recipientName: 'Người member' })
    expect(await db.certificate.count({ where: { registrationId: mine.id } })).toBe(1)
  })

  it('bật giấy cho khách thì khách có giấy; cuộc thi không tự cấp giấy tham gia', async () => {
    const eventId = await newEvent({ guestCertificate: true })
    const guest = await seat(eventId, { guestFullName: 'Khách B', guestEmail: `b-${tag}@test.local`, guestStudentId: '2612345', guestClass: 'KT26A' })
    await finalize(eventId)
    const url = '/public/event-registrations/certificate'
    const good = await call(null, 'POST', url, { email: `B-${tag}@test.local`, code: guest.registrationCode })
    expect(good.body).toMatchObject({ recipientName: 'Khách B', studentId: '2612345', className: 'KT26A' })
    expect((await call(null, 'POST', url, { email: `khac-${tag}@test.local`, code: guest.registrationCode })).status).toBe(404)

    const contest = await newEvent({ eventType: 'Cuộc thi' })
    const player = await seat(contest, { userId: users.member.id })
    await finalize(contest)
    expect(await paperOf(player.id)).toBeNull()
  })

  it('tắt giấy cho khách sau khi chốt thì thu hồi giấy của khách, giấy thành viên giữ nguyên', async () => {
    const eventId = await newEvent({ guestCertificate: true })
    const guest = await seat(eventId, { guestFullName: 'Khách C', guestEmail: `c-${tag}@test.local` })
    const mine = await seat(eventId, { userId: users.member.id })
    await finalize(eventId)
    const { updatedAt } = await db.event.findUniqueOrThrow({ where: { id: eventId } })
    expect((await call('manager', 'PATCH', `/admin/events/${eventId}`, { guestCertificate: false, updatedAt: updatedAt.toISOString() })).status).toBe(200)
    expect((await paperOf(guest.id))!.revokedAt).not.toBeNull()
    expect((await paperOf(mine.id))!.revokedAt).toBeNull()
  })
})

describe('xem và kiểm giấy', () => {
  it('chính mình xem đủ để in, người khác 404, chưa đăng nhập 401', async () => {
    const eventId = await newEvent()
    const mine = await seat(eventId, { userId: users.member.id })
    await finalize(eventId)
    const { id, code } = (await paperOf(mine.id))!
    const paper = await call('member', 'GET', `/portal/certificates/${id}`)
    expect(paper.body).toMatchObject({ code, className: 'SE99A', event: { eventTitle: `Buổi có giấy ${tag}`, location: 'Phòng 502' }, tenure: null })
    expect(paper.body.qrSvg).toContain('<svg')
    expect((await call('other', 'GET', `/portal/certificates/${id}`)).status).toBe(404)
    expect((await call(null, 'GET', `/portal/certificates/${id}`)).status).toBe(401)
  })

  it('trang kiểm nhận mã gõ có dấu cách, chữ thường; không trả MSSV, lớp hay email; mã lạ 404, mã trống 422', async () => {
    const eventId = await newEvent()
    const mine = await seat(eventId, { userId: users.member.id })
    await finalize(eventId)
    const { code } = (await paperOf(mine.id))!
    const typed = `${code.slice(0, 4)} ${code.slice(4, 8)}-${code.slice(8)}`.toLowerCase()
    const found = await verify(typed)
    expect(found.body).toMatchObject({ valid: true, code, recipientName: 'Người member' })
    expect(found.text).not.toMatch(/SE99A|Gmember|test\.local/)
    expect((await verify('AAAA BBBB CCCC')).status).toBe(404)
    expect((await verify('  ')).status).toBe(422)
  })
})

describe('giấy thời gian và vai trò', () => {
  it('chưa có ngày vào CLB thì 409, chưa đăng nhập 401', async () => {
    expect((await call('other', 'POST', '/portal/certificates', { kind: 'TENURE' })).status).toBe(409)
    expect((await call(null, 'POST', '/portal/certificates', { kind: 'TENURE' })).status).toBe(401)
    expect((await call('member', 'POST', '/portal/certificates', { kind: 'ATTENDANCE' })).status).toBe(422)
  })

  it('mỗi người một tờ: bấm nhiều lần cùng lúc vẫn một giấy, có gì mới thì cấp lại với cùng mã', async () => {
    const joinedAt = new Date(Date.now() - 10 * DAY)
    await db.user.update({ where: { id: users.manager.id }, data: { joinedAt } })
    const issue = () => call('manager', 'POST', '/portal/certificates', { kind: 'TENURE' })
    const ids = (await Promise.all([issue(), issue(), issue()])).map((response) => response.body.id)
    expect(new Set(ids).size).toBe(1)
    const first = await db.certificate.findUniqueOrThrow({ where: { id: ids[0] } })
    expect(first.content).toMatchObject({ joinedAt: joinedAt.toISOString(), leftAt: null })
    expect((await issue()).body.id).toBe(first.id)
    expect((await db.certificate.findUniqueOrThrow({ where: { id: first.id } })).issuedAt).toEqual(first.issuedAt)

    await db.userRole.create({ data: { userId: users.manager.id, role: 'DEPARTMENT_MANAGER', departmentId: dept, status: 'ACTIVE', startsAt: new Date(Date.now() - 5 * DAY), reason: 'test' } })
    await issue()
    const paper = await call('manager', 'GET', `/portal/certificates/${first.id}`)
    expect(paper.body).toMatchObject({ code: first.code, event: null })
    expect(paper.body.tenure.periods.at(-1)).toMatchObject({ role: `Trưởng ban Giấy ${tag}`, to: null })
    // Trang kiểm không kể số buổi.
    const checked = await verify(first.code)
    expect(Object.keys(checked.body.tenure.periods[0])).toEqual(['from', 'role'])
  })
})

it('qua 01/09 mà chưa sang năm, giấy vẫn ghi ban của năm đang khép; bạn vừa ra trường cũng vậy', async () => {
  const { startYear } = await db.clubYear.findFirstOrThrow({ where: { status: 'RUNNING' } })
  await db.user.update({ where: { id: users.other.id }, data: { joinedAt: new Date(`${startYear}-10-10T00:00:00Z`) } })
  const roles = () => db.$transaction(async (tx) => (await buildTenure(tx, users.other.id)).periods.map((period) => period.role))
  vi.useFakeTimers({ now: new Date(`${startYear + 1}-09-15T00:00:00Z`), toFake: ['Date'] })
  try {
    expect(await roles()).toEqual([`Thành viên, Ban Giấy ${tag}`])
    const effectiveAt = new Date(`${startYear + 1}-06-30T00:00:00Z`)
    await db.user.update({ where: { id: users.other.id }, data: { memberStatus: 'ALUMNI', statusChanges: { create: { action: 'GRADUATE', effectiveAt, appliedAt: effectiveAt, createdById: users.board.id } } } })
    expect(await roles()).toEqual([`Thành viên, Ban Giấy ${tag}`])
  } finally {
    vi.useRealTimers()
    await db.memberStatusChange.deleteMany({ where: { userId: users.other.id } })
    await db.user.update({ where: { id: users.other.id }, data: { memberStatus: 'ACTIVE', joinedAt: null } })
  }
})

describe('tenurePeriods', () => {
  const year = schoolYearOf(new Date()) - 2
  const joinedAt = new Date(schoolYearRange(year).from.getTime() + 40 * DAY)
  const now = new Date(schoolYearRange(year + 1).from.getTime() + 200 * DAY)
  const base = { joinedAt, leftAt: null, now, held: [], attended: [] }

  it('cùng vai qua nhiều năm học thì gộp một dòng, đổi ban thì tách', () => {
    expect(tenurePeriods({ ...base, departmentOf: () => 'Chuyên môn' })).toMatchObject([{ role: 'Thành viên, Ban Chuyên môn', to: null }])
    const moved = tenurePeriods({ ...base, departmentOf: (value) => (value === year ? 'Chuyên môn' : 'Ban Sự kiện') })
    expect(moved.map((period) => period.role)).toEqual(['Thành viên, Ban Chuyên môn', 'Thành viên, Ban Sự kiện'])
    expect(moved[0]!.to).toBe(schoolYearRange(year + 1).from.toISOString())
  })

  it('đang giữ vai thì ghi vai cao nhất, hết vai thì trở lại thành viên; năm chưa ghi ban thì chỉ ghi Thành viên', () => {
    const from = new Date(joinedAt.getTime() + 30 * DAY)
    const to = new Date(joinedAt.getTime() + 60 * DAY)
    const held = [{ from, to, role: 'Trưởng ban Sự kiện', rank: 1 }, { from, to, role: 'Chủ nhiệm', rank: 2 }]
    const periods = tenurePeriods({ ...base, held, departmentOf: () => undefined, attended: [new Date(from.getTime() + DAY), new Date(to.getTime() + DAY)] })
    expect(periods.map(({ role, events }) => [role, events])).toEqual([['Thành viên', 0], ['Chủ nhiệm', 1], ['Thành viên', 1]])
  })

  it('đã rời CLB thì giai đoạn cuối có ngày kết thúc', () => {
    const leftAt = new Date(joinedAt.getTime() + 100 * DAY)
    expect(tenurePeriods({ ...base, leftAt, departmentOf: () => null }).at(-1)!.to).toBe(leftAt.toISOString())
  })
})
