import { randomUUID } from 'node:crypto'

import type { FastifyBaseLogger } from 'fastify'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'

import { buildApp } from '../../app.js'
import { type AppConfig, loadConfig } from '../../config.js'
import { db } from '../../db/client.js'
import type { AuthUser } from '../auth/rbac.js'
import { type OutgoingEmail, processEmailQueue } from '../email/service.js'

const config: AppConfig = { ...loadConfig({ NODE_ENV: 'test' }), SMTP_FROM: 'APC <no-reply@apc.local>' }
const tag = randomUUID().slice(0, 8)
const mail = (name: string) => `${name}-${tag}@test.local`
type Key = 'board' | 'manager' | 'member'
const users = {} as Record<Key, AuthUser>
const userIds: string[] = []
const mailingIds: string[] = []
let dept: string
let roundId: string
let eventId: string

function appWith(settings: AppConfig) {
  const app = buildApp(settings)
  app.addHook('onRequest', async (request) => {
    request.user = users[request.headers['x-test-user'] as Key] ?? null
  })
  return app
}
const app = appWith(config)
const appWithoutEmail = appWith({ ...config, SMTP_FROM: '' })

const call = (method: 'GET' | 'POST' | 'PATCH' | 'DELETE', url: string, body?: object, user: Key | null = 'board', to = app) =>
  to.inject({ method, url: `/admin/mailings${url}`, ...(body ? { payload: body } : {}), headers: { origin: config.WEB_URL, ...(user ? { 'x-test-user': user } : {}) } })

const departments = () => ({ kind: 'DEPARTMENTS', departmentIds: [dept] })
const draft = (audience: object = departments(), extra: object = {}) => ({ subject: 'Lịch tháng 1', body: 'Chào {Tên},\nXem ở https://apc.example/lich nhé.\n\nHẹn gặp bạn!', audience, ...extra })

async function create(audience?: object) {
  const response = await call('POST', '', draft(audience))
  expect(response.statusCode).toBe(201)
  const saved = response.json<{ id: string; updatedAt: string }>()
  mailingIds.push(saved.id)
  return saved
}
const deliveries = (id: string, type = 'MAILING') => db.notificationDelivery.findMany({ where: { refType: 'MAILING', refId: id, type }, orderBy: { recipient: 'asc' } })
const audienceOf = async (audience: object) => (await call('POST', '/audience', { audience })).json<{ count: number; items: { name: string; email: string }[] }>().items.map((item) => item.email)

async function deliver(id: string, type = 'MAILING') {
  const mails: OutgoingEmail[] = []
  const mailer = { from: config.SMTP_FROM, send: async (email: OutgoingEmail) => (mails.push(email), {}) }
  await processEmailQueue(mailer, { error: vi.fn() } as unknown as FastifyBaseLogger, async () => null, (await deliveries(id, type)).map((row) => row.id))
  return mails
}

beforeAll(async () => {
  dept = (await db.department.create({ data: { name: `Thư ${tag}`, code: `thu-${tag}` } })).id
  const make = async (name: string, extra: object = {}) => {
    const user = await db.user.create({ data: { username: `${name}-${tag}`, email: mail(name), passwordHash: 'x', fullName: `Lê ${name}`, status: 'ACTIVE', departmentId: dept, ...extra } })
    userIds.push(user.id)
    return user
  }
  for (const key of ['board', 'manager', 'member'] as const) {
    const user = await make(key)
    users[key] = { id: user.id, departmentId: dept, roles: [{ role: 'MEMBER', departmentId: dept }, ...(key === 'board' ? [{ role: 'BOARD' as const, departmentId: null }] : key === 'manager' ? [{ role: 'DEPARTMENT_MANAGER' as const, departmentId: dept }] : [])] }
  }
  await make('moi', { status: 'PENDING_ACTIVATION' })
  await make('khoa', { status: 'LOCKED' })
  await make('da-roi', { memberStatus: 'LEFT' })
  await db.userRole.create({ data: { userId: users.manager.id, role: 'DEPARTMENT_MANAGER', departmentId: dept, status: 'ACTIVE', startsAt: new Date(Date.now() - 1000), reason: 'test' } })

  const now = new Date()
  roundId = (await db.recruitmentRound.create({ data: { title: `Đợt ${tag}`, slug: `dot-${tag}`, description: '', audience: '', requirements: '', opensAt: now, closesAt: now, questions: [], createdById: users.board.id } })).id
  const apply = (name: string, extra: object) =>
    db.membershipApplication.create({ data: { profileCode: randomUUID(), recruitmentRoundId: roundId, applicantName: `Trần ${name}`, applicantEmail: mail(name), studentId: `${name}-${tag}`, ...extra } })
  await apply('don-moi', {})
  await apply('chua-bao', { status: 'REJECTED', decision: 'REJECT' })
  await apply('da-nhan', { status: 'ACCEPTED', decision: 'ACCEPT', resultNotifiedAt: now })
  await apply('da-rut', { status: 'WITHDRAWN' })

  eventId = (await db.event.create({ data: { title: `Buổi ${tag}`, slug: `buoi-${tag}`, description: '', eventType: 'WORKSHOP', startAt: now, endAt: now, createdById: users.board.id } })).id
  const seat = (data: object) => db.eventRegistration.create({ data: { eventId, registrationCode: randomUUID(), ...data } })
  await seat({ userId: users.member.id })
  await seat({ guestFullName: 'Khách Một', guestEmail: mail('khach') })
  await seat({ guestFullName: 'Khách Hủy', guestEmail: mail('huy'), status: 'CANCELLED' })
})

afterAll(async () => {
  await db.notificationDelivery.deleteMany({ where: { refType: 'MAILING', refId: { in: mailingIds } } })
  await db.mailing.deleteMany({ where: { createdById: { in: userIds } } })
  await db.eventRegistration.deleteMany({ where: { eventId } })
  await db.event.deleteMany({ where: { id: eventId } })
  await db.membershipApplication.deleteMany({ where: { recruitmentRoundId: roundId } })
  await db.recruitmentRound.deleteMany({ where: { id: roundId } })
  await db.userRole.deleteMany({ where: { userId: { in: userIds } } })
  await db.user.deleteMany({ where: { id: { in: userIds } } })
  await db.department.deleteMany({ where: { id: dept } })
  await Promise.all([app.close(), appWithoutEmail.close()])
})

describe('soạn thư', () => {
  it('khách 401, trưởng ban và thành viên 403 ở mọi đường', async () => {
    for (const [method, url] of [['GET', ''], ['GET', '/options'], ['GET', '/x'], ['POST', '/audience'], ['POST', ''], ['PATCH', '/x'], ['DELETE', '/x'], ['POST', '/x/test'], ['POST', '/x/send']] as const) {
      const body = method === 'GET' ? undefined : {}
      expect((await call(method, url, body, null)).statusCode).toBe(401)
      expect((await call(method, url, body, 'manager')).statusCode).toBe(403)
      expect((await call(method, url, body, 'member')).statusCode).toBe(403)
    }
  })

  it('nhóm người nhận: bỏ người rời, bị khóa, rút đơn, hủy chỗ; kết quả chưa báo thì chưa tính là có kết quả', async () => {
    expect((await audienceOf(departments())).sort()).toEqual([mail('board'), mail('manager'), mail('member'), mail('moi')].sort())
    expect(await audienceOf({ kind: 'MEMBERS', who: 'MANAGERS' })).toContain(mail('manager'))
    expect(await audienceOf({ kind: 'MEMBERS', who: 'MANAGERS' })).not.toContain(mail('member'))
    const applicants = (group: string) => audienceOf({ kind: 'APPLICANTS', roundId, group })
    expect(await applicants('ALL')).toHaveLength(3)
    expect((await applicants('OPEN')).sort()).toEqual([mail('chua-bao'), mail('don-moi')])
    expect(await applicants('ACCEPTED')).toEqual([mail('da-nhan')])
    expect(await applicants('REJECTED')).toEqual([])
    expect((await audienceOf({ kind: 'EVENT', eventId })).sort()).toEqual([mail('khach'), mail('member')])
  })

  it('nháp thiếu chữ, mục tự điền lạ hoặc chưa chọn ban thì 422', async () => {
    for (const extra of [{ subject: ' ' }, { body: 'Chào {Lớp}' }, { subject: 'a\nb' }, { audience: { kind: 'DEPARTMENTS', departmentIds: [] } }]) {
      expect((await call('POST', '', draft(undefined, extra))).statusCode).toBe(422)
    }
  })

  it('sửa từ bản cũ thì 409; bỏ nháp thì không còn thấy', async () => {
    const saved = await create()
    const next = await call('PATCH', `/${saved.id}`, draft(undefined, { subject: 'Đổi', updatedAt: saved.updatedAt }))
    expect(next.statusCode).toBe(200)
    expect((await call('PATCH', `/${saved.id}`, draft(undefined, { updatedAt: saved.updatedAt }))).statusCode).toBe(409)
    expect((await call('DELETE', `/${saved.id}`)).statusCode).toBe(204)
    expect((await call('GET', `/${saved.id}`)).statusCode).toBe(404)
  })

  it('gửi: mỗi người một thư riêng có tên mình, bấm hai lần chỉ gửi một lượt, gửi rồi không sửa hay bỏ được', async () => {
    const { id, updatedAt } = await create()
    const wrong = await call('POST', `/${id}/send`, { updatedAt, expected: 9 })
    expect(wrong.statusCode).toBe(409)
    expect(wrong.json()).toMatchObject({ reason: 'audience_changed' })
    const codes = (await Promise.all([1, 2].map(() => call('POST', `/${id}/send`, { updatedAt, expected: 4 })))).map((response) => response.statusCode)
    expect(codes.sort()).toEqual([202, 409])
    expect(await deliveries(id)).toHaveLength(4)

    // Rời CLB sau lúc bấm gửi thì thôi không gửi nữa.
    await db.user.updateMany({ where: { email: mail('moi') }, data: { memberStatus: 'LEFT' } })
    const mails = await deliver(id)
    expect(mails.map((item) => item.to).sort()).toEqual([mail('board'), mail('manager'), mail('member')])
    const own = mails.find((item) => item.to === mail('member'))!
    expect(own.subject).toBe('[APC] Lịch tháng 1')
    expect(own.text).toContain('Chào member,')
    expect(own.text).toContain('vì là thành viên CLB APC')
    expect(own.html).toContain('href="https://apc.example/lich"')
    await db.user.updateMany({ where: { email: mail('moi') }, data: { memberStatus: 'ACTIVE' } })

    expect((await call('GET', `/${id}`)).json()).toMatchObject({ status: 'SENT', recipientCount: 4, progress: { sent: 3, failed: 1, waiting: 0 } })
    expect((await call('DELETE', `/${id}`)).statusCode).toBe(409)
    expect(await db.auditLog.count({ where: { action: 'mailing.send', targetId: id } })).toBe(1)
  })

  it('gửi thử chỉ tới người bấm; máy chủ chưa có hộp thư thì 409 và còn nguyên nháp', async () => {
    const { id, updatedAt } = await create({ kind: 'EVENT', eventId })
    expect((await call('POST', `/${id}/test`, {})).statusCode).toBe(202)
    const [test] = await deliver(id, 'MAILING_TEST')
    expect(test).toMatchObject({ to: mail('board') })
    expect(test!.text).toContain(`đã giữ chỗ ở Buổi ${tag}`)
    expect((await call('POST', `/${id}/send`, { updatedAt, expected: 2 }, 'board', appWithoutEmail)).statusCode).toBe(409)
    expect(await deliveries(id)).toHaveLength(0)
  })
})
