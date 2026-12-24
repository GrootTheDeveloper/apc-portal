import { randomUUID } from 'node:crypto'

import type { FastifyRequest } from 'fastify'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'

import { buildApp } from '../../app.js'
import { loadConfig } from '../../config.js'
import { db } from '../../db/client.js'
import type { Prisma } from '../../db/generated/client.js'
import { hashPassword } from '../../lib/password.js'
import { summarize } from '../audit/describe.js'
import { SESSION_COOKIE } from '../auth/session.js'
import { passTwoFactor } from '../../../test/twoFactor.js'
import { SPLIT_DAYS } from './merge.js'
import { inviteContact } from './service.js'

// Mỗi bài ở đây đi trọn một luồng, có bài gọi hơn 30 request, nên cần hạn chờ rộng hơn mặc định khi máy đang nặng.
vi.setConfig({ testTimeout: 20_000 })

const config = loadConfig({ NODE_ENV: 'test' })
const app = buildApp(config)
const origin = { origin: config.WEB_URL }
const PASSWORD = 'mat-khau-test-lien-he'
const tag = randomUUID().slice(0, 8)
const DAY = 86_400_000
const tokens = { board: '', manager: '', member: '' }
let passwordHash = ''
let ip = 0
let boardId = ''
let roundId = ''
let departmentId = ''
let eventIds: string[] = []

const mail = (name: string) => `${name}-${tag}@test.local`

async function createUser(name: string, role?: 'BOARD' | 'DEPARTMENT_MANAGER', data: Partial<Prisma.UserUncheckedCreateInput> = {}) {
  return db.user.create({
    data: {
      username: `${name}-${tag}`, email: mail(name), passwordHash, fullName: `Bạn ${name}`, status: 'ACTIVE', mustChangePassword: false, departmentId, ...data,
      ...(role ? { roles: { create: { role, departmentId: role === 'BOARD' ? null : departmentId, status: 'ACTIVE', startsAt: new Date(Date.now() - 1000), reason: 'test' } } } : {}),
    },
  })
}

async function login(name: string) {
  const response = await app.inject({ method: 'POST', url: '/auth/login', payload: { username: `${name}-${tag}`, password: PASSWORD }, headers: origin, remoteAddress: `10.41.0.${++ip}` })
  return passTwoFactor(response.cookies.find((cookie) => cookie.name === SESSION_COOKIE)?.value ?? '')
}

const call = (method: 'GET' | 'POST' | 'PATCH', url: string, payload?: object, token = tokens.board) =>
  app.inject({ method, url, cookies: token ? { [SESSION_COOKIE]: token } : {}, headers: origin, ...(payload ? { payload } : {}) })
const post = (url: string, payload: object = {}, token?: string) => call('POST', url, payload, token)
const open = async (id: string) => (await call('GET', `/admin/contacts/${id}`)).json()

/** Khách có mặt ở `visits` buổi đầu tiên trong các buổi của bộ test. */
async function guest(email: string, visits: number, data: Partial<Prisma.EventRegistrationUncheckedCreateInput> = {}) {
  const rows = []
  for (const eventId of eventIds.slice(0, visits)) {
    rows.push(
      await db.eventRegistration.create({
        data: { eventId, registrationCode: randomUUID(), attendanceStatus: 'PRESENT', guestFullName: `Khách ${tag}`, guestEmail: email, guestPhone: '0900000001', guestKind: 'UMT', guestClass: 'KT25A', ...data },
      }),
    )
  }
  return rows
}
const apply = (email: string, data: Partial<Prisma.MembershipApplicationUncheckedCreateInput> = {}) =>
  db.membershipApplication.create({
    data: { profileCode: randomUUID(), recruitmentRoundId: roundId, applicantName: `Ứng viên ${tag}`, applicantEmail: email, studentId: randomUUID().slice(0, 12), phoneNumber: '0900000002', desiredDepartmentId: departmentId, ...data },
  })
const contact = (data: Partial<Prisma.ContactUncheckedCreateInput> = {}) => db.contact.create({ data: { fullName: `Người ${tag}`, ...data } })
const keep = (subjectType: 'CONTACT' | 'EVENT_REGISTRATION', subjectId: string) => db.consentRecord.create({ data: { subjectType, subjectId, purpose: 'CONTACT_KEEP', policyVersion: 'test' } })
const actions = async (targetId: string) => (await db.auditLog.findMany({ where: { targetId }, orderBy: { createdAt: 'asc' } })).map((row) => row.action)

beforeAll(async () => {
  passwordHash = await hashPassword(PASSWORD)
  await app.ready()
  departmentId = (await db.department.create({ data: { name: `Ban ${tag}`, code: `lh-${tag}` } })).id
  boardId = (await createUser('board', 'BOARD')).id
  await createUser('manager', 'DEPARTMENT_MANAGER')
  await createUser('member')
  for (const name of ['board', 'manager', 'member'] as const) tokens[name] = await login(name)
  // Đợt đóng sớm nhất là đợt được chọn để mời, nên cho đóng thật gần.
  roundId = (
    await db.recruitmentRound.create({ data: { title: 'Đợt', slug: `lh-${tag}`, description: 'x', status: 'OPEN', createdById: boardId, opensAt: new Date(Date.now() - DAY), closesAt: new Date(Date.now() + 10 * 60_000) } })
  ).id
  for (const daysAgo of [3, 2, 1]) {
    const startAt = new Date(Date.now() - daysAgo * DAY)
    const event = await db.event.create({
      data: { title: `Buổi ${daysAgo}`, slug: randomUUID(), description: '', eventType: 'Workshop', status: 'ENDED', departmentId, createdById: boardId, startAt, endAt: new Date(startAt.getTime() + 3_600_000) },
    })
    eventIds.push(event.id)
  }
})

afterAll(async () => {
  const users = (await db.user.findMany({ where: { username: { endsWith: `-${tag}` } }, select: { id: true } })).map(({ id }) => id)
  const mine = { in: users }
  const contacts = await db.contact.findMany({
    where: { OR: [{ fullName: { contains: tag } }, { email: { contains: tag } }, { userId: mine }, { mergedInto: { fullName: { contains: tag } } }] },
    select: { id: true },
  })
  const contactIds = { in: contacts.map(({ id }) => id) }
  const registrations = await db.eventRegistration.findMany({ where: { eventId: { in: eventIds } }, select: { id: true } })
  await db.auditLog.deleteMany({ where: { OR: [{ actorId: mine }, { targetId: contactIds }] } })
  await db.consentRecord.deleteMany({ where: { subjectId: { in: [...contactIds.in, ...users, ...registrations.map(({ id }) => id)] } } })
  await db.eventContact.deleteMany({ where: { eventId: { in: eventIds } } })
  await db.contact.updateMany({ where: { id: contactIds }, data: { mergedIntoId: null } })
  await db.contact.deleteMany({ where: { id: contactIds } })
  await db.eventRegistration.deleteMany({ where: { eventId: { in: eventIds } } })
  await db.event.deleteMany({ where: { id: { in: eventIds } } })
  await db.membershipApplication.deleteMany({ where: { recruitmentRoundId: roundId } })
  await db.recruitmentRound.deleteMany({ where: { id: roundId } })
  await db.session.deleteMany({ where: { userId: mine } })
  await db.userRole.deleteMany({ where: { userId: mine } })
  await db.user.deleteMany({ where: { id: mine } })
  await db.department.deleteMany({ where: { id: departmentId } })
  await app.close()
})

describe('quyền', () => {
  it('chưa đăng nhập 401; trưởng ban và thành viên 403 ở mọi đường dẫn', async () => {
    const { id } = await contact()
    const routes = [
      ['POST', '/admin/contacts/search'], ['POST', '/admin/people/search'], ['POST', '/admin/contacts'], ['POST', '/admin/contacts/merge'], ['POST', '/admin/contacts/not-same'],
      ['GET', `/admin/contacts/${id}`], ['GET', `/admin/contacts/${id}/compare/${id}`], ['PATCH', `/admin/contacts/${id}`],
      ['POST', `/admin/contacts/${id}/invite`], ['POST', `/admin/contacts/${id}/stop-contact`], ['POST', `/admin/contacts/${id}/consent`], ['POST', `/admin/contacts/${id}/split`],
    ] as const
    for (const [method, url] of routes) {
      const payload = method === 'GET' ? undefined : {}
      expect((await call(method, url, payload, '')).statusCode, url).toBe(401)
      expect((await call(method, url, payload, tokens.manager)).statusCode, url).toBe(403)
      expect((await call(method, url, payload, tokens.member)).statusCode, url).toBe(403)
    }
  })

  it('mã không có thật thì 404; nhóm lạ thì 422', async () => {
    expect((await call('GET', '/admin/contacts/khong-co')).statusCode).toBe(404)
    expect((await post('/admin/contacts/khong-co/invite')).statusCode).toBe(404)
    expect((await post('/admin/contacts/search', { group: 'ai-do' })).statusCode).toBe(422)
  })
})

describe('danh sách', () => {
  const search = async (body: object) => (await post('/admin/contacts/search', { pageSize: 100, ...body })).json()

  it('khách có mặt từ hai buổi thành khách quen; một buổi, vắng, hay đã có tài khoản thì không', async () => {
    const [regular] = await guest(mail('quen'), 2, { guestFullName: `Quen ${tag}` })
    await guest(mail('mot-buoi'), 1, { guestFullName: `Một buổi ${tag}` })
    await guest(mail('vang'), 2, { guestFullName: `Vắng ${tag}`, attendanceStatus: 'ABSENT' })
    await createUser('da-vao')
    await guest(mail('da-vao'), 2, { guestFullName: `Đã vào ${tag}` })
    const { items, counts } = await search({ group: 'guests', q: tag })
    expect(items.map((item: any) => item.fullName)).toEqual([`Quen ${tag}`])
    expect(items[0]).toMatchObject({ visits: 2, phoneNumber: '0900000001', place: 'UMT, KT25A', status: 'NOT_INVITED', keepsContact: false, canInvite: false })
    // Mã trên URL là mã lượt giữ chỗ, không phải email.
    expect((await open(items[0].id)).id).toBe(items[0].id)
    expect(items[0].id).not.toContain('@')
    expect(regular).toBeTruthy()
    expect(counts.all).toBeGreaterThanOrEqual(1)
  })

  it('mới tới một buổi mà đã có dòng liên hệ thì tới buổi thứ hai vẫn thành khách quen; tìm được bằng số có dấu cách', async () => {
    const [first] = await guest(mail('som'), 1, { guestFullName: `Sớm ${tag}`, guestPhone: '0900000061' })
    const other = await contact()
    expect((await post('/admin/contacts/not-same', { a: first!.id, b: other.id })).statusCode).toBe(200)
    expect((await search({ group: 'guests', q: `som ${tag}` })).total).toBe(0)
    await db.eventRegistration.create({ data: { eventId: eventIds[1]!, registrationCode: randomUUID(), attendanceStatus: 'PRESENT', guestFullName: `Sớm ${tag}`, guestEmail: mail('som') } })
    expect((await search({ group: 'guests', q: `som ${tag}` })).items).toEqual([expect.objectContaining({ visits: 2, groups: ['GUEST'] })])
    for (const q of ['0900 000 061', '+84 900 000 061']) {
      expect((await search({ group: 'guests', q })).items.map((item: any) => item.fullName), q).toContain(`Sớm ${tag}`)
      expect((await post('/admin/people/search', { except: other.id, q })).json().items.map((item: any) => item.fullName), q).toContain(`Sớm ${tag}`)
    }
  })

  it('tìm không dấu, lọc theo loại đối tác, phân trang; số đếm không đổi theo bộ lọc', async () => {
    await contact({ fullName: `Diễn giả Ánh ${tag}`, groups: ['PARTNER'], partnerKind: 'SPEAKER' })
    await contact({ fullName: `Phòng Công tác ${tag}`, groups: ['PARTNER'], partnerKind: 'SCHOOL' })
    expect((await search({ group: 'partners', q: `dien gia anh ${tag}` })).total).toBe(1)
    const speakers = await search({ group: 'partners', filter: 'speaker', q: tag })
    expect(speakers.items.map((item: any) => item.partnerKind)).toEqual(['SPEAKER'])
    expect(speakers.counts.school).toBeGreaterThanOrEqual(1)
    expect((await search({ group: 'partners', q: tag, pageSize: 1 })).items).toHaveLength(1)
    expect((await post('/admin/contacts/search', { group: 'partners', filter: 'held_role' })).statusCode).toBe(422)
  })

  it('cựu thành viên có tài khoản: dùng email liên hệ, không lộ email đăng nhập', async () => {
    const user = await createUser('cuu', undefined, { memberStatus: 'ALUMNI', fullName: `Cựu ${tag}`, contactEmail: mail('rieng') })
    await db.contact.create({ data: { userId: user.id, fullName: user.fullName, groups: ['ALUMNI'], helpWith: ['TALK'] } })
    const response = await post('/admin/contacts/search', { group: 'alumni', filter: 'can_talk', q: tag })
    expect(response.json().items[0]).toMatchObject({ fullName: `Cựu ${tag}`, email: mail('rieng') })
    expect(response.body).not.toContain(user.email)
  })

  it('số đếm trên hàng tab chỉ trả cho Ban Chủ nhiệm', async () => {
    expect((await call('GET', '/admin/members/counts')).json()).toMatchObject({ alumni: expect.any(Number), guests: expect.any(Number), partners: expect.any(Number) })
    expect(Object.keys((await call('GET', '/admin/members/counts', undefined, tokens.manager)).json()).sort()).toEqual(['followUp', 'inside'])
  })
})

describe('thêm và sửa', () => {
  it('thêm đối tác; thiếu loại đối tác hoặc trùng email thì báo đúng ô', async () => {
    const body = { fullName: `Chị Bình ${tag}`, groups: ['PARTNER'], partnerKind: 'OUTSIDE', email: mail('binh'), keeperId: boardId }
    const response = await post('/admin/contacts', body)
    expect(response.statusCode).toBe(201)
    expect(await actions(response.json().id)).toEqual(['contact.create'])
    const missing = await post('/admin/contacts', { ...body, email: null, partnerKind: undefined })
    expect(missing.statusCode).toBe(422)
    expect(missing.json().issues[0].path).toEqual(['partnerKind'])
    const twice = await post('/admin/contacts', body)
    expect(twice.statusCode).toBe(409)
    expect(twice.json().field).toBe('email')
  })

  it('sửa: ghi tên ô vào nhật ký chứ không ghi giá trị; email cũ thành email phụ; bản cũ thì 409', async () => {
    const row = await contact({ email: mail('cu'), groups: ['GUEST'] })
    const seen = row.updatedAt.toISOString()
    expect((await call('PATCH', `/admin/contacts/${row.id}`, { updatedAt: seen, email: mail('moi'), note: 'Thích làm game' })).statusCode).toBe(200)
    expect(await db.contact.findUniqueOrThrow({ where: { id: row.id } })).toMatchObject({ email: mail('moi'), otherEmails: [mail('cu')], note: 'Thích làm game', fullName: row.fullName })
    const log = await db.auditLog.findFirstOrThrow({ where: { targetId: row.id } })
    expect(JSON.stringify(log.metadata)).toContain('note')
    expect(JSON.stringify(log.metadata)).not.toContain('Thích làm game')
    expect((await call('PATCH', `/admin/contacts/${row.id}`, { updatedAt: seen, note: 'x' })).statusCode).toBe(409)
  })

  it('người có tài khoản thì không đổi tên, số, email ở đây (409)', async () => {
    const user = await createUser('cuu-sua', undefined, { memberStatus: 'ALUMNI' })
    const row = await db.contact.create({ data: { userId: user.id, fullName: user.fullName, groups: ['ALUMNI'] } })
    expect((await call('PATCH', `/admin/contacts/${row.id}`, { updatedAt: row.updatedAt.toISOString(), phoneNumber: '0900000009' })).statusCode).toBe(409)
    expect((await call('PATCH', `/admin/contacts/${row.id}`, { updatedAt: row.updatedAt.toISOString(), currentJob: 'Kỹ sư' })).statusCode).toBe(200)
  })
})

describe('không liên hệ và mời nộp đơn', () => {
  it('nhật ký nói rõ là ghi Không liên hệ hay cho liên hệ lại', () => {
    const line = (stop: boolean) => summarize({ action: 'contact.stop', targetType: 'CONTACT', targetId: 'c1', result: 'SUCCESS', metadata: { stop } }, new Map([['CONTACT:c1', 'Mai Chi']]))
    expect(line(true)).toBe('đã ghi Mai Chi là Không liên hệ')
    expect(line(false)).toBe('đã cho liên hệ lại với Mai Chi')
  })

  it('bật thì số, email biến mất ở mọi nơi và mọi lời mời bị từ chối; gỡ thì phải có lý do', async () => {
    const row = await contact({ fullName: `Thôi nhé ${tag}`, email: mail('thoi'), phoneNumber: '0900000003', groups: ['GUEST', 'PARTNER'], partnerKind: 'SPEAKER' })
    await keep('CONTACT', row.id)
    expect(await open(row.id)).toMatchObject({ phoneNumber: '0900000003', email: mail('thoi') })

    expect((await post(`/admin/contacts/${row.id}/stop-contact`, { stop: true })).statusCode).toBe(200)
    expect(await open(row.id)).toMatchObject({ phoneNumber: null, email: null, doNotContact: true, status: 'STOPPED', canInvite: false })
    for (const group of ['guests', 'partners']) {
      const response = await post('/admin/contacts/search', { group, q: `thoi nhe ${tag}` })
      expect(response.json().items[0]).toMatchObject({ phoneNumber: null, email: null })
      expect(response.body).not.toContain('0900000003')
    }
    expect((await post(`/admin/contacts/${row.id}/invite`)).statusCode).toBe(409)
    expect((await post(`/admin/contacts/${row.id}/stop-contact`, { stop: true })).statusCode).toBe(409)

    expect((await post(`/admin/contacts/${row.id}/stop-contact`, { stop: false })).statusCode).toBe(422)
    expect((await post(`/admin/contacts/${row.id}/stop-contact`, { stop: false, reason: 'Bạn ấy nhắn lại cho CLB' })).statusCode).toBe(200)
    expect(await open(row.id)).toMatchObject({ phoneNumber: '0900000003', doNotContact: false })
    expect(await actions(row.id)).toEqual(['contact.stop', 'contact.stop'])
  })

  it('đồng ý rồi mới mời được; mời hai lần vẫn là một lần; khách chưa có dòng liên hệ thì được tạo', async () => {
    const [visit] = await guest(mail('moi-don'), 2, { guestFullName: `Mời ${tag}` })
    const refused = await post(`/admin/contacts/${visit!.id}/invite`)
    expect(refused.statusCode).toBe(409)
    expect(await db.contact.count({ where: { email: mail('moi-don') } })).toBe(0)

    const today = new Date(Date.now() + 7 * 3_600_000).toISOString().slice(0, 10)
    expect((await post(`/admin/contacts/${visit!.id}/consent`, { askedOn: '2999-01-01' })).statusCode).toBe(422)
    expect((await post(`/admin/contacts/${visit!.id}/consent`, { askedOn: today })).statusCode).toBe(200)
    expect((await post(`/admin/contacts/${visit!.id}/consent`, { askedOn: today })).statusCode).toBe(409)

    const first = await post(`/admin/contacts/${visit!.id}/invite`)
    expect(first.statusCode).toBe(200)
    expect((await post(`/admin/contacts/${visit!.id}/invite`)).json()).toEqual(first.json())
    const row = await db.contact.findUniqueOrThrow({ where: { email: mail('moi-don') } })
    expect(row).toMatchObject({ groups: ['GUEST'], phoneNumber: '0900000001' })
    expect((await actions(row.id)).filter((action) => action === 'contact.invite')).toHaveLength(1)
    // Mã lượt giữ chỗ vẫn mở đúng người sau khi có dòng liên hệ.
    expect((await open(visit!.id)).id).toBe(row.id)
  })

  it('đang nộp đơn thì không mời (409); chưa có đợt nào mở cũng vậy', async () => {
    const row = await contact({ email: mail('dang-nop'), groups: ['GUEST'] })
    await keep('CONTACT', row.id)
    await apply(mail('dang-nop'))
    expect(await open(row.id)).toMatchObject({ status: 'APPLYING', application: { roundId } })
    expect((await post(`/admin/contacts/${row.id}/invite`)).statusCode).toBe(409)
    await expect(inviteContact({} as FastifyRequest, row.id, new Date(0))).rejects.toMatchObject({ statusCode: 409 })
  })

  it('đã có kết quả ở đợt đang mở, hoặc đã có tài khoản, thì không mời (409)', async () => {
    const rejected = await contact({ email: mail('truot'), groups: ['GUEST'] })
    await keep('CONTACT', rejected.id)
    await apply(mail('truot'), { status: 'REJECTED' })
    expect(await open(rejected.id)).toMatchObject({ status: 'APPLIED_BEFORE', canInvite: false })
    expect((await post(`/admin/contacts/${rejected.id}/invite`)).statusCode).toBe(409)

    const joined = await contact({ email: mail('da-co-tk'), groups: ['GUEST'] })
    await keep('CONTACT', joined.id)
    await createUser('co-tk', undefined, { contactEmail: mail('Da-Co-Tk') })
    expect((await post(`/admin/contacts/${joined.id}/invite`)).statusCode).toBe(409)
  })
})

describe('gộp hai hồ sơ', () => {
  const KEEP_B = { fullName: 'b', email: 'b', phoneNumber: 'a' }
  /** Xem trước rồi gộp, như trên màn. */
  async function merge(a: string, b: string, keepFrom: object = KEEP_B) {
    const seen = (await call('GET', `/admin/contacts/${a}/compare/${b}`)).json()
    return post('/admin/contacts/merge', { a, b, keep: keepFrom, seen: { a: seen.a.updatedAt, b: seen.b.updatedAt } })
  }

  it('khách và ứng viên cùng số Zalo: gợi ý, xem trước, gộp, đọc chung lịch sử, tách lại như cũ', async () => {
    const phone = `09${String(Date.now()).slice(-8)}`
    const visits = await guest(mail('vinh.g'), 2, { guestFullName: `Quang Vinh ${tag}`, guestPhone: phone })
    const application = await apply(mail('vinh.t'), { applicantName: `Đặng Quang Vinh ${tag}`, phoneNumber: phone })
    await keep('EVENT_REGISTRATION', visits[0]!.id)

    const suggested = (await post('/admin/people/search', { except: application.id })).json().items
    expect(suggested).toEqual([expect.objectContaining({ fullName: `Quang Vinh ${tag}`, kind: 'GUEST', visits: 2, same: { phone: true, studentId: false, name: true } })])
    const guestRef = suggested[0].id
    expect((await post('/admin/people/search', { except: application.id, q: 'quang vinh' })).json().items.map((item: any) => item.id)).toContain(guestRef)

    const compared = (await call('GET', `/admin/contacts/${guestRef}/compare/${application.id}`)).json()
    expect(compared).toMatchObject({
      a: { email: mail('vinh.g'), visits: 2, updatedAt: null },
      b: { email: mail('vinh.t'), visits: 0, applications: 1, studentId: application.studentId, updatedAt: null },
      same: { phone: true, name: true, studentId: false },
      blocked: null,
    })
    // Xem trước không ghi gì.
    expect(await db.contact.count({ where: { email: { in: [mail('vinh.g'), mail('vinh.t')] } } })).toBe(0)

    const merged = await merge(guestRef, application.id)
    expect(merged.statusCode).toBe(200)
    const { id } = merged.json()
    const person = await open(id)
    expect(person).toMatchObject({ fullName: `Đặng Quang Vinh ${tag}`, email: mail('vinh.t'), phoneNumber: phone, visits: 2, keepsContact: true, application: { id: application.id }, merged: { fullName: expect.any(String) } })
    expect(person.recent.map((item: any) => item.kind).sort()).toEqual(['APPLICATION', 'VISIT', 'VISIT'])
    expect((await open(application.id)).id).toBe(id)
    expect((await open(guestRef)).id).toBe(id)
    // Lịch sử không bị sửa.
    expect((await db.eventRegistration.findMany({ where: { id: { in: visits.map((row) => row.id) } } })).every((row) => row.guestEmail === mail('vinh.g'))).toBe(true)
    expect((await db.membershipApplication.findUniqueOrThrow({ where: { id: application.id } })).applicantEmail).toBe(mail('vinh.t'))
    expect(await actions(id)).toContain('contact.merge')
    expect((await merge(guestRef, application.id)).statusCode).toBe(409)

    const split = await post(`/admin/contacts/${id}/split`)
    expect(split.statusCode).toBe(200)
    expect(await open(guestRef)).toMatchObject({ fullName: `Quang Vinh ${tag}`, email: mail('vinh.g'), visits: 2, application: null })
    expect(await open(application.id)).toMatchObject({ fullName: `Đặng Quang Vinh ${tag}`, email: mail('vinh.t'), visits: 0 })
    expect((await post(`/admin/contacts/${id}/split`)).statusCode).toBe(404)
    expect(await actions(id)).toContain('contact.split')
  })

  it('buổi đã giúp, lời đồng ý và "không liên hệ" của bên được gộp đi theo; tách thì ô sửa sau khi gộp được giữ', async () => {
    const a = await contact({ email: mail('a1'), groups: ['PARTNER'], partnerKind: 'SPEAKER', note: 'Ghi chú A' })
    const b = await contact({ email: mail('b1'), groups: ['ALUMNI'], phoneNumber: '0900000004', note: 'Ghi chú B', doNotContactAt: new Date() })
    await db.eventContact.create({ data: { eventId: eventIds[0]!, contactId: b.id, part: 'Giám khảo' } })
    expect((await merge(a.id, b.id, { fullName: 'a', email: 'a', phoneNumber: 'b' })).json()).toEqual({ id: a.id })
    const person = await open(a.id)
    expect(person).toMatchObject({ helped: 1, doNotContact: true, phoneNumber: null, email: null, note: 'Ghi chú A\nGhi chú B', lastHelped: { part: 'Giám khảo' } })
    expect([...person.groups].sort()).toEqual(['ALUMNI', 'PARTNER'])
    expect((await db.contact.findUniqueOrThrow({ where: { id: a.id } })).otherEmails).toEqual([mail('b1')])

    await call('PATCH', `/admin/contacts/${a.id}`, { updatedAt: person.updatedAt, note: 'Viết lại' })
    expect((await post(`/admin/contacts/${a.id}/split`)).statusCode).toBe(200)
    expect(await db.contact.findUniqueOrThrow({ where: { id: a.id } })).toMatchObject({ note: 'Viết lại', phoneNumber: null, otherEmails: [], doNotContactAt: null, groups: ['PARTNER'] })
    expect(await db.contact.findUniqueOrThrow({ where: { id: b.id } })).toMatchObject({ email: mail('b1'), note: 'Ghi chú B', phoneNumber: '0900000004', mergedIntoId: null, doNotContactAt: expect.any(Date) })
  })

  it('bên có tài khoản luôn được giữ, tên lấy theo tài khoản; hai tài khoản thì không gộp (409)', async () => {
    const user = await createUser('gop-tk', undefined, { memberStatus: 'ALUMNI', fullName: `Tài khoản ${tag}` })
    const other = await createUser('gop-tk2')
    const row = await contact({ email: mail('ngoai'), groups: ['GUEST'] })
    const { id } = (await merge(user.id, row.id)).json()
    expect(await db.contact.findUniqueOrThrow({ where: { id } })).toMatchObject({ userId: user.id, email: null, otherEmails: [mail('ngoai')] })
    expect((await open(row.id)).fullName).toBe(`Tài khoản ${tag}`)
    expect((await call('GET', `/admin/contacts/${user.id}/compare/${other.id}`)).json().blocked).toEqual(expect.any(String))
    expect((await merge(user.id, other.id)).statusCode).toBe(409)
    expect((await merge(user.id, user.id)).statusCode).toBe(409)
  })

  it('hồ sơ khách và tài khoản lập sau đó chung email: gộp được, tách lại thì email về hồ sơ khách', async () => {
    const row = await contact({ email: mail('chung-email'), groups: ['GUEST'], note: 'Khách quen cũ' })
    const user = await createUser('chung-email')
    const { id } = (await merge(row.id, user.id)).json()
    expect(await db.contact.findUniqueOrThrow({ where: { id } })).toMatchObject({ userId: user.id, email: null, note: 'Khách quen cũ' })
    expect((await open(row.id)).userId).toBe(user.id)
    expect((await post(`/admin/contacts/${id}/split`)).statusCode).toBe(200)
    expect(await db.contact.findUniqueOrThrow({ where: { id: row.id } })).toMatchObject({ email: mail('chung-email'), mergedIntoId: null })
  })

  it('gộp dây chuyền: bấm tách một lần gộp đã được tách thì 409, không tách nhầm lần trước', async () => {
    const [a, b, c] = [await contact(), await contact(), await contact()]
    await merge(a.id, b.id)
    await merge(a.id, c.id)
    const { merged } = await open(a.id)
    expect(merged.id).toBe(c.id)
    expect((await post(`/admin/contacts/${a.id}/split`, { mergedId: c.id })).statusCode).toBe(200)
    expect((await post(`/admin/contacts/${a.id}/split`, { mergedId: c.id })).statusCode).toBe(409)
    expect((await db.contact.findUniqueOrThrow({ where: { id: b.id } })).mergedIntoId).toBe(a.id)
  })

  it('có người vừa sửa sau lúc xem trước thì 409 và không gộp gì', async () => {
    const [a, b] = [await contact(), await contact()]
    await db.contact.update({ where: { id: b.id }, data: { note: 'Mới' } })
    const response = await post('/admin/contacts/merge', { a: a.id, b: b.id, keep: KEEP_B, seen: { a: a.updatedAt.toISOString(), b: b.updatedAt.toISOString() } })
    expect(response.statusCode).toBe(409)
    expect(await db.contact.count({ where: { id: { in: [a.id, b.id] }, mergedIntoId: null } })).toBe(2)
  })

  it('hai người bấm gộp cùng lúc thì chỉ một lượt được', async () => {
    const [a, b] = [await contact(), await contact()]
    const codes = (await Promise.all([merge(a.id, b.id), merge(b.id, a.id)])).map((response) => response.statusCode).sort()
    expect(codes).toEqual([200, 409])

    // Hai khách chưa có dòng liên hệ cũng vậy.
    const [[x], [y]] = [await guest(mail('cap-x'), 1), await guest(mail('cap-y'), 1)]
    const both = (await Promise.all([merge(x!.id, y!.id), merge(y!.id, x!.id)])).map((response) => response.statusCode).sort()
    expect(both).toEqual([200, 409])
  })

  it(`quá ${SPLIT_DAYS} ngày thì không tách lại được (409)`, async () => {
    const [a, b] = [await contact(), await contact()]
    await merge(a.id, b.id)
    await db.contact.update({ where: { id: b.id }, data: { mergedAt: new Date(Date.now() - (SPLIT_DAYS + 1) * DAY) } })
    expect((await open(a.id)).merged).toBeNull()
    expect((await post(`/admin/contacts/${a.id}/split`)).statusCode).toBe(409)
  })

  it('đã nói là hai người khác nhau thì không gợi ý nữa, vẫn tìm bằng tên được', async () => {
    const name = `Trùng ${tag}`
    const [a, b] = [await contact({ fullName: name }), await contact({ fullName: name })]
    const suggest = async (q = '') => (await post('/admin/people/search', { except: a.id, q })).json().items.map((item: any) => item.id)
    expect(await suggest()).toEqual([b.id])
    expect((await post('/admin/contacts/not-same', { a: a.id, b: b.id })).statusCode).toBe(200)
    expect(await suggest()).toEqual([])
    expect(await suggest(name)).toEqual([b.id])
    expect(await actions(a.id)).toEqual(['contact.not_same'])
  })
})
