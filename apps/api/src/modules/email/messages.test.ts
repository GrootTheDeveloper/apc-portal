import { randomUUID } from 'node:crypto'

import type { FastifyBaseLogger } from 'fastify'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'

import { buildApp } from '../../app.js'
import { loadConfig } from '../../config.js'
import { db } from '../../db/client.js'
import { publicCode } from '../../lib/ids.js'
import type { AuthUser } from '../auth/rbac.js'
import { fill, MESSAGES, MissingDataError, vnMoment } from './messages.js'
import { enqueueEmail, type Mailer, type OutgoingEmail, processEmailQueue } from './service.js'
import { EMAIL_TEMPLATES, EMAIL_TYPES } from './templates.js'

const config = loadConfig({ NODE_ENV: 'test' })
const app = buildApp(config)
const tag = randomUUID().slice(0, 8)

type Key = 'board' | 'manager' | 'member' | 'tech'
const users = {} as Record<Key, AuthUser>
const userIds: string[] = []
let departmentId = ''
let roundId = ''

app.addHook('onRequest', async (request) => {
  const key = request.headers['x-test-user'] as Key | undefined
  request.user = key ? (users[key] ?? null) : null
})

const call = (method: 'GET' | 'PUT' | 'POST' | 'DELETE', url: string, user: Key | null, body?: unknown) =>
  app.inject({
    method,
    url,
    ...(body === undefined ? {} : { payload: body as Record<string, unknown> }),
    headers: { ...(method === 'GET' ? {} : { origin: config.WEB_URL }), ...(user ? { 'x-test-user': user } : {}) },
  })

const PASSWORD_URL = '/admin/message-templates/TEMPORARY_PASSWORD'
const passwordBody = 'Chào {Tên}, email {Email đăng nhập}, mật khẩu {Mật khẩu}.'

/** Đơn đang chờ phỏng vấn kèm một lịch hẹn; `interviewers` rỗng là lịch chưa có người phỏng vấn. */
async function makeInterview(name: string, interviewers: string[]) {
  const application = await db.membershipApplication.create({
    data: {
      profileCode: publicCode(12), recruitmentRoundId: roundId, applicantName: name, status: 'INTERVIEW',
      applicantEmail: `${randomUUID().slice(0, 8)}-${tag}@test.local`, studentId: randomUUID().slice(0, 8), desiredDepartmentId: departmentId,
      phoneNumber: '0900000111',
    },
  })
  const interview = await db.interview.create({
    data: {
      applicationId: application.id, startAt: new Date('2030-03-06T11:00:00Z'), endAt: new Date('2030-03-06T11:30:00Z'),
      mode: 'IN_PERSON', location: 'Phòng <503>', createdById: users.board.id,
      assessments: { create: interviewers.map((interviewerId) => ({ interviewerId })) },
    },
  })
  return { application, interview }
}

beforeAll(async () => {
  departmentId = (await db.department.create({ data: { name: `Mẫu thư ${tag}`, code: `mt-${tag}` } })).id
  for (const key of ['board', 'manager', 'member', 'tech'] as const) {
    const user = await db.user.create({
      data: {
        username: `mt-${key}-${tag}`, email: `mt-${key}-${tag}@test.local`, passwordHash: 'khong-dung',
        fullName: key === 'manager' ? 'Nguyễn Minh Anh' : `MT ${key}`, status: 'ACTIVE', mustChangePassword: false,
      },
    })
    userIds.push(user.id)
    const roles: AuthUser['roles'] = [{ role: 'MEMBER', departmentId: null }]
    if (key === 'board') roles.push({ role: 'BOARD', departmentId: null })
    if (key === 'tech') roles.push({ role: 'TECH_ADMIN', departmentId: null })
    if (key === 'manager') roles.push({ role: 'DEPARTMENT_MANAGER', departmentId })
    users[key] = { id: user.id, departmentId: null, roles }
  }
  roundId = (
    await db.recruitmentRound.create({
      data: { title: `Đợt ${tag}`, slug: `mt-${tag}`, description: 'x', opensAt: new Date(), closesAt: new Date(Date.now() + 86_400_000), createdById: users.board.id },
    })
  ).id
  await app.ready()
})

afterAll(async () => {
  await app.close()
  await db.messageTemplate.deleteMany({ where: { updatedById: { in: userIds } } })
  await db.notificationDelivery.deleteMany({ where: { recipient: { endsWith: `-${tag}@test.local` } } })
  await db.membershipApplication.deleteMany({ where: { recruitmentRoundId: roundId } })
  await db.recruitmentRound.deleteMany({ where: { id: roundId } })
  await db.auditLog.deleteMany({ where: { actorId: { in: userIds } } })
  await db.user.deleteMany({ where: { id: { in: userIds } } })
  await db.department.deleteMany({ where: { id: departmentId } })
})

describe('chỗ tự điền', () => {
  it('điền một lượt, không điền tiếp vào chữ của dữ liệu', () => {
    expect(fill('Chào {Tên}, {Ban}', { 'Tên': '{Ban}', 'Ban': 'Truyền thông' })).toBe('Chào {Ban}, Truyền thông')
  })

  it('thiếu dữ liệu thì ném lỗi nêu tên mục, không để trống', () => {
    expect(() => fill('{Tên} {Giờ hẹn} {toString}', { 'Tên': '  ' })).toThrow(MissingDataError)
    expect(() => fill('{Giờ hẹn}', {})).toThrow('Giờ hẹn')
  })

  it('giờ Việt Nam kèm thứ trong tuần', () => {
    expect(vnMoment(new Date('2030-03-06T17:30:00Z'))).toBe('00:30 thứ Năm 07/03')
  })
})

describe('/admin/message-templates', () => {
  it('BOARD xem danh sách; trưởng ban, TECH_ADMIN, thành viên, khách bị từ chối', async () => {
    const response = await call('GET', '/admin/message-templates', 'board')
    expect(response.statusCode).toBe(200)
    expect(response.json().items.map((item: { key: string }) => item.key)).toContain('TEMPORARY_PASSWORD')
    for (const who of ['manager', 'tech', 'member'] as const) {
      expect((await call('GET', '/admin/message-templates', who)).statusCode).toBe(403)
    }
    expect((await call('GET', '/admin/message-templates', null)).statusCode).toBe(401)
    expect((await call('PUT', PASSWORD_URL, 'manager', { updatedAt: null, body: passwordBody })).statusCode).toBe(403)
    expect((await call('DELETE', PASSWORD_URL, 'manager', { updatedAt: new Date().toISOString() })).statusCode).toBe(403)
  })

  it('lưu lời mới, người lưu sau bản cũ nhận 409, đưa về mẫu gốc', async () => {
    const saved = await call('PUT', PASSWORD_URL, 'board', { updatedAt: null, body: passwordBody })
    expect(saved.statusCode).toBe(200)
    expect((await call('PUT', PASSWORD_URL, 'board', { updatedAt: null, body: passwordBody })).statusCode).toBe(409)
    const { updatedAt } = saved.json()
    const again = await call('PUT', PASSWORD_URL, 'board', { updatedAt, body: `${passwordBody} Nhé.` })
    expect(again.statusCode).toBe(200)
    expect((await call('DELETE', PASSWORD_URL, 'board', { updatedAt })).statusCode).toBe(409)
    expect((await call('DELETE', PASSWORD_URL, 'board', { updatedAt: again.json().updatedAt })).statusCode).toBe(204)
    expect(await db.messageTemplate.findUnique({ where: { key: 'TEMPORARY_PASSWORD' } })).toBeNull()
    expect(await db.auditLog.count({ where: { actorId: users.board.id, action: 'email.update_config' } })).toBe(3)
  })

  it('từ chối mục lạ, ngoặc chưa khép, mất mục bắt buộc và tiêu đề thiếu [APC]', async () => {
    for (const body of [`${passwordBody} {Lương}`, `${passwordBody} {Tên`, 'Chào {Tên}.']) {
      expect((await call('PUT', PASSWORD_URL, 'board', { updatedAt: null, body })).statusCode).toBe(422)
    }
    const response = await call('PUT', '/admin/message-templates/APPLICATION_WAITLISTED', 'board', {
      updatedAt: null, subject: 'Kết quả', body: 'Chào {Tên}',
    })
    expect(response.statusCode).toBe(422)
    expect((await call('PUT', '/admin/message-templates/KHONG_CO', 'board', { updatedAt: null, body: 'x' })).statusCode).toBe(404)
  })

  it('gửi thử tới chính mình; mẫu mật khẩu tạm không bao giờ đi qua email', async () => {
    const sent = await call('POST', '/admin/message-templates/APPLICATION_INTERVIEW/test', 'board')
    expect(sent.statusCode).toBe(202)
    expect(await db.notificationDelivery.findUniqueOrThrow({ where: { id: sent.json().id } })).toMatchObject({
      type: 'TEMPLATE_TEST', recipient: `mt-board-${tag}@test.local`,
    })
    expect((await call('POST', `${PASSWORD_URL}/test`, 'board')).statusCode).toBe(409)
    expect((await call('POST', `${PASSWORD_URL}/test`, 'member')).statusCode).toBe(403)
    expect(await EMAIL_TEMPLATES.TEMPLATE_TEST('TEMPORARY_PASSWORD')).toBeNull()
    expect(EMAIL_TYPES).not.toContain('TEMPORARY_PASSWORD')
    await expect(enqueueEmail(db, { type: 'TEMPORARY_PASSWORD' as never, to: 'a@b.co', refType: 'USER', refId: 'x' })).rejects.toThrow()
  })
})

describe('thư hẹn phỏng vấn', () => {
  it('điền dữ liệu lịch hẹn, thoát ký tự người dùng nhập', async () => {
    const { interview } = await makeInterview('Lê <img src=x onerror=alert(1)>', [users.manager.id])
    const email = await EMAIL_TEMPLATES.APPLICATION_INTERVIEW(interview.id)
    expect(email?.subject).toBe('[APC] Mời bạn phỏng vấn')
    expect(email?.text).toContain('18:00 thứ Tư 06/03, Phòng <503>')
    expect(email?.text).toContain('cùng Minh Anh.')
    expect(email?.text).toMatch(/Mã đơn của bạn: [^]*Thân mến,/)
    expect(email?.html).toContain('Phòng &#60;503&#62;')
    expect(email?.html).not.toContain('<img src=x')
    expect(email?.zalo).not.toContain('/recruitment/')
  })

  it('mọi mục tự điền của mẫu đều có dữ liệu, hạn trả lời lấy theo đợt', async () => {
    await db.recruitmentRound.update({ where: { id: roundId }, data: { replyDueAt: new Date(Date.now() + 5 * 86_400_000) } })
    const { interview } = await makeInterview('Lê Ngọc Hân', [users.manager.id])
    const inviteText = Object.keys(MESSAGES.APPLICATION_INTERVIEW.samples).map((name) => `${name}: {${name}}`).join('\n')
    await db.interview.update({ where: { id: interview.id }, data: { inviteText } })
    expect((await EMAIL_TEMPLATES.APPLICATION_INTERVIEW(interview.id))?.zalo).toMatch(/^Hạn trả lời: (thứ|chủ)/m)
  })

  it('ứng viên đã rút đơn hoặc giờ hẹn đã qua thì không mời nữa', async () => {
    const { application, interview } = await makeInterview('Lê Ngọc Hân', [users.manager.id])
    await db.membershipApplication.update({ where: { id: application.id }, data: { status: 'WITHDRAWN' } })
    expect(await EMAIL_TEMPLATES.APPLICATION_INTERVIEW(interview.id)).toBeNull()
    await db.membershipApplication.update({ where: { id: application.id }, data: { status: 'INTERVIEW' } })
    await db.interview.update({ where: { id: interview.id }, data: { startAt: new Date(Date.now() - 60_000) } })
    expect(await EMAIL_TEMPLATES.APPLICATION_INTERVIEW(interview.id)).toBeNull()
  })

  it('thiếu người phỏng vấn thì không gửi, ghi rõ mục thiếu', async () => {
    const { application, interview } = await makeInterview('Trần Đức Huy', [])
    const { id } = await enqueueEmail(db, { type: 'APPLICATION_INTERVIEW', to: application.applicantEmail, refType: 'INTERVIEW', refId: interview.id })
    const sent: OutgoingEmail[] = []
    const mailer: Mailer = { from: 'apc@test.local', send: async (email) => (sent.push(email), {}) }
    // Hàng đợi dùng chung với các tệp test khác: chạy tới khi dòng của mình được xử lý.
    await vi.waitFor(async () => {
      await processEmailQueue(mailer, { error: () => {} } as unknown as FastifyBaseLogger)
      const row = await db.notificationDelivery.findUniqueOrThrow({ where: { id } })
      expect(row).toMatchObject({ status: 'FAILED', attempts: 1, lastError: 'Thiếu dữ liệu cho mục Người phỏng vấn' })
    }, { timeout: 10_000 })
    expect(sent.map((email) => email.to)).not.toContain(application.applicantEmail)
  })
})

describe('thư thật dùng đúng lời đang lưu', () => {
  const REJECTED_URL = '/admin/message-templates/APPLICATION_REJECTED'
  // Mẫu có sẵn trong database thì cất đi rồi trả lại.
  let kept: Awaited<ReturnType<typeof db.messageTemplate.findUnique>> = null
  beforeAll(async () => {
    kept = await db.messageTemplate.findUnique({ where: { key: 'APPLICATION_REJECTED' } })
    if (kept) await db.messageTemplate.delete({ where: { key: 'APPLICATION_REJECTED' } })
  })
  afterAll(async () => {
    await db.messageTemplate.deleteMany({ where: { key: 'APPLICATION_REJECTED' } })
    if (kept) await db.messageTemplate.create({ data: kept })
  })

  it('sửa mẫu Không nhận thì thư đổi theo, đưa về mẫu gốc thì thư về lời gốc', async () => {
    const { application } = await makeInterview('Lê Ngọc Hân', [])
    await db.membershipApplication.update({ where: { id: application.id }, data: { status: 'REJECTED' } })
    const result = () => EMAIL_TEMPLATES.APPLICATION_RESULT(application.id)
    expect((await result())?.text).toContain('Lần này tụi mình chưa thể nhận bạn')
    const saved = await call('PUT', REJECTED_URL, 'board', { updatedAt: null, subject: '[APC] Tin cho {Tên}', body: 'Chào {Tên}, hẹn bạn đợt sau.', key: 'X', updatedById: 'x' })
    expect(saved.statusCode).toBe(200)
    expect(await result()).toMatchObject({ subject: '[APC] Tin cho Hân', zalo: 'Chào Hân, hẹn bạn đợt sau.' })
    await call('DELETE', REJECTED_URL, 'board', { updatedAt: saved.json().updatedAt })
    expect((await result())?.text).toContain('Lần này tụi mình chưa thể nhận bạn')
  })

  it.each([['ACCEPTED', 'ở Ban Mẫu thư'], ['WAITLISTED', 'danh sách dự bị']] as const)('kết quả %s điền đủ dữ liệu của đợt', async (status, expected) => {
    const { application } = await makeInterview('Lê Ngọc Hân', [])
    const day = new Date(Date.now() + 5 * 86_400_000)
    await db.recruitmentRound.update({ where: { id: roundId }, data: { firstMeetingAt: day, replyDueAt: day } })
    await db.membershipApplication.update({ where: { id: application.id }, data: { status } })
    expect((await EMAIL_TEMPLATES.APPLICATION_RESULT(application.id))?.text).toContain(expected)
  })

  it('hủy buổi có lý do hay không đều có thư, chưa có chỗ thì không ghi là trực tuyến', async () => {
    const startAt = new Date(Date.now() + 86_400_000)
    const event = await db.event.create({
      data: {
        title: `Buổi ${tag}`, slug: `mt-ev-${tag}`, description: 'x', status: 'CANCELLED', audience: 'PUBLIC', eventType: 'WORKSHOP', location: '',
        startAt, endAt: new Date(startAt.getTime() + 60_000), createdById: users.board.id, cancelReason: 'diễn giả bận',
        registrations: { create: { guestFullName: 'Lê Ngọc Hân', guestEmail: `khach-${tag}@test.local`, registrationCode: publicCode(12) } },
      },
      include: { registrations: true },
    })
    expect((await EMAIL_TEMPLATES.EVENT_CANCELLED(event.id))?.text).toContain('Lý do: diễn giả bận')
    await db.event.update({ where: { id: event.id }, data: { cancelReason: null } })
    expect((await EMAIL_TEMPLATES.EVENT_CANCELLED(event.id))?.text).not.toContain('Lý do')
    const seat = await EMAIL_TEMPLATES.EVENT_REGISTRATION_CONFIRMED(event.registrations[0]!.id)
    expect(seat?.text).toContain('Địa điểm: tụi mình sẽ báo bạn sau')
    await db.eventRegistration.deleteMany({ where: { eventId: event.id } })
    await db.event.delete({ where: { id: event.id } })
  })
})

describe('GET /admin/email/status', () => {
  it('trả địa chỉ gửi và đã nối hay chưa, không trả mật khẩu', async () => {
    const response = await call('GET', '/admin/email/status', 'board')
    expect(response.statusCode).toBe(200)
    expect(Object.keys(response.json()).sort()).toEqual(['configured', 'failing', 'from', 'replyTo'])
    expect((await call('GET', '/admin/email/status', 'manager')).statusCode).toBe(403)
  })
})
