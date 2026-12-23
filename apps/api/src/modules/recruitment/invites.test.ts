import { randomInt, randomUUID } from 'node:crypto'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { passTwoFactor } from '../../../test/twoFactor.js'
import { buildApp } from '../../app.js'
import { loadConfig } from '../../config.js'
import { db } from '../../db/client.js'
import { createSession, SESSION_COOKIE } from '../auth/session.js'

// Mời thẳng vào phỏng vấn và danh sách chờ nhắc khi mở đợt.
const config = loadConfig({ NODE_ENV: 'test', APPLY_MAX_PER_IP: '500' })
const app = buildApp(config)
const tag = randomUUID().slice(0, 8)
const DAY = 86_400_000
const newPhone = () => `09${String(randomInt(1e8)).padStart(8, '0')}`

type Who = 'board' | 'managerA' | 'managerB' | 'member'
const users = {} as Record<Who, { id: string; token: string }>
let deptA: string
let deptB: string
let roundId: string
let closedId: string
const phones: string[] = []

const call = (who: Who | null, method: 'GET' | 'POST' | 'PATCH', url: string, payload?: object) =>
  app.inject({ method, url, headers: { origin: config.WEB_URL }, ...(who ? { cookies: { [SESSION_COOKIE]: users[who].token } } : {}), ...(payload ? { payload } : {}) })
const invites = (round = roundId) => `/admin/recruitment/${round}/invites`
const invite = (who: Who | null, more: object = {}, round = roundId) => call(who, 'POST', invites(round), { fullName: 'Ngô Hà Vy', phoneNumber: newPhone(), departmentId: deptA, ...more })
const open = (token: string) => call(null, 'POST', '/public/recruitment-invites/lookup', { token })

let count = 0
const apply = (inviteToken: string | undefined, more: object = {}) => {
  count += 1
  return app.inject({
    method: 'POST',
    url: `/public/recruitment-rounds/moi-${tag}/applications`,
    headers: { origin: config.WEB_URL, 'idempotency-key': randomUUID() },
    payload: {
      applicantName: 'Ngô Hà Vy', applicantEmail: `moi-${count}-${tag}@st.umt.edu.vn`, studentId: `M${count}-${tag}`, cohort: 'Khóa 4', major: 'Truyền thông đa phương tiện',
      phoneNumber: '0900000112', desiredDepartmentId: deptA, answers: {}, consent: true, ...(inviteToken ? { inviteToken } : {}), ...more,
    },
  })
}
const applicationOf = (response: { json: () => { profileCode: string } }) =>
  db.membershipApplication.findUniqueOrThrow({
    where: { profileCode: response.json().profileCode },
    select: { id: true, status: true, source: true, invite: { select: { id: true } }, statusHistories: { orderBy: { changedAt: 'asc' }, select: { fromStatus: true, toStatus: true, changedById: true } } },
  })

beforeAll(async () => {
  await app.ready()
  deptA = (await db.department.create({ data: { name: `Ban A ${tag}`, code: `ma-${tag}` } })).id
  deptB = (await db.department.create({ data: { name: `Ban B ${tag}`, code: `mb-${tag}` } })).id
  const grants = { board: { role: 'BOARD' }, managerA: { role: 'DEPARTMENT_MANAGER', departmentId: deptA }, managerB: { role: 'DEPARTMENT_MANAGER', departmentId: deptB }, member: null } as const
  for (const [name, grant] of Object.entries(grants)) {
    const user = await db.user.create({
      data: {
        username: `moi-${name.toLowerCase()}-${tag}`, email: `moi-${name.toLowerCase()}-${tag}@test.local`, fullName: `Người ${name}`, passwordHash: 'dummy', status: 'ACTIVE', mustChangePassword: false,
        ...(grant ? { roles: { create: { ...grant, status: 'ACTIVE' as const, startsAt: new Date(Date.now() - DAY), reason: 'test' } } } : {}),
      },
    })
    const { token } = await createSession(user.id, { ipAddress: '127.0.0.1', userAgent: 'test' })
    users[name as Who] = { id: user.id, token: name === 'board' ? await passTwoFactor(token) : token }
  }
  const round = { description: 'Đợt để thử', opensAt: new Date(Date.now() - DAY), createdById: users.board.id, departments: { connect: [{ id: deptA }, { id: deptB }] } }
  roundId = (await db.recruitmentRound.create({ data: { ...round, title: `Đợt mời ${tag}`, slug: `moi-${tag}`, status: 'OPEN', closesAt: new Date(Date.now() + 7 * DAY) } })).id
  closedId = (await db.recruitmentRound.create({ data: { ...round, title: `Đợt đóng ${tag}`, slug: `dong-${tag}`, status: 'CLOSED', closesAt: new Date(Date.now() - DAY / 2) } })).id
})

afterAll(async () => {
  const rounds = { recruitmentRoundId: { in: [roundId, closedId] } }
  const userIds = Object.values(users).map(({ id }) => id)
  const ids = (await db.membershipApplication.findMany({ where: rounds, select: { id: true } })).map(({ id }) => id)
  await db.auditLog.deleteMany({ where: { actorId: { in: userIds } } })
  await db.notificationDelivery.deleteMany({ where: { refId: { in: ids } } })
  await db.consentRecord.deleteMany({ where: { subjectId: { in: ids } } })
  await db.recruitmentInvite.deleteMany({ where: rounds })
  await db.membershipApplication.deleteMany({ where: rounds })
  await db.recruitmentRound.deleteMany({ where: { id: { in: [roundId, closedId] } } })
  await db.recruitmentReminder.deleteMany({ where: { phoneNumber: { in: phones } } })
  await db.session.deleteMany({ where: { userId: { in: userIds } } })
  await db.userRole.deleteMany({ where: { userId: { in: userIds } } })
  await db.user.deleteMany({ where: { id: { in: userIds } } })
  await db.department.deleteMany({ where: { id: { in: [deptA, deptB] } } })
  await app.close()
})

describe('Mời thẳng vào phỏng vấn', () => {
  it('trưởng ban mời bạn vào ban mình: link 128 bit chỉ trả một lần, database chỉ có băm, mở link ra phần điền sẵn', async () => {
    const phoneNumber = newPhone()
    const created = await invite('managerA', { phoneNumber })
    expect(created.statusCode).toBe(201)
    const { token, invite: row } = created.json()
    expect(Buffer.from(token, 'base64url')).toHaveLength(16)
    const saved = await db.recruitmentInvite.findUniqueOrThrow({ where: { id: row.id } })
    expect(saved.tokenHash).toMatch(/^[0-9a-f]{64}$/)
    const listed = await call('managerA', 'GET', invites())
    expect(listed.json().items.map(({ id }: { id: string }) => id)).toContain(row.id)
    expect(listed.body).not.toContain(token)
    expect(listed.body).not.toContain(saved.tokenHash)

    const opened = await open(token)
    expect(opened.statusCode).toBe(200)
    expect(opened.json()).toEqual({ fullName: 'Ngô Hà Vy', phoneNumber, department: { id: deptA, name: `Ban A ${tag}` } })
    expect(JSON.stringify(await db.auditLog.findMany({ where: { targetId: row.id } }))).not.toContain(phoneNumber)
  })

  it('từ chối: chưa đăng nhập 401, thành viên 403, ngoài ban mình 404, ban không tuyển 422, đợt đã đóng 409, mã sai 404', async () => {
    expect((await invite(null)).statusCode).toBe(401)
    expect((await invite('member')).statusCode).toBe(403)
    expect((await invite('managerB')).statusCode).toBe(404)
    expect((await invite('board', { departmentId: 'khong-co' })).statusCode).toBe(422)
    expect((await invite('managerA', { departmentId: null })).statusCode).toBe(422)
    expect((await invite('board', {}, closedId)).statusCode).toBe(409)
    expect((await call('member', 'GET', invites())).statusCode).toBe(403)
    expect((await open('a'.repeat(22))).statusCode).toBe(404)
  })

  it('trưởng ban khác không thấy và không bỏ được lời mời; mời lại cùng số thì link cũ hết dùng', async () => {
    const phoneNumber = newPhone()
    const first = (await invite('managerA', { phoneNumber })).json()
    const again = (await invite('managerA', { phoneNumber })).json()
    expect(again.invite.id).toBe(first.invite.id)
    expect((await open(first.token)).statusCode).toBe(404)
    expect((await open(again.token)).statusCode).toBe(200)

    expect((await call('managerB', 'GET', invites())).json().items.map(({ id }: { id: string }) => id)).not.toContain(first.invite.id)
    expect((await call('managerB', 'POST', `${invites()}/${first.invite.id}/cancel`)).statusCode).toBe(404)
    expect((await call('managerA', 'POST', `${invites()}/${first.invite.id}/cancel`)).statusCode).toBe(200)
    expect((await open(again.token)).statusCode).toBe(404)
    expect((await call('managerA', 'POST', `${invites()}/${first.invite.id}/cancel`)).statusCode).toBe(409)
  })

  it('bấm Thêm hai lần liền nhau vẫn chỉ một lời mời', async () => {
    const phoneNumber = newPhone()
    await Promise.all([invite('board', { phoneNumber }), invite('board', { phoneNumber })])
    expect(await db.recruitmentInvite.count({ where: { recruitmentRoundId: roundId, phoneNumber } })).toBe(1)
  })

  it('điền đơn từ link: vào thẳng Phỏng vấn, đủ hai bước lịch sử mang tên người mời, link chỉ dùng một lần', async () => {
    const { token, invite: row } = (await invite('managerA')).json()
    const sent = await apply(token)
    expect(sent.statusCode).toBe(201)
    const application = await applicationOf(sent)
    expect(application).toMatchObject({ status: 'INTERVIEW', source: 'INVITE', invite: { id: row.id } })
    expect(application.statusHistories).toEqual([
      { fromStatus: 'NEW', toStatus: 'REVIEWING', changedById: users.managerA.id },
      { fromStatus: 'REVIEWING', toStatus: 'INTERVIEW', changedById: users.managerA.id },
    ])
    expect(await db.consentRecord.count({ where: { subjectId: application.id, purpose: 'RECRUITMENT_PROCESSING' } })).toBe(1)
    expect((await open(token)).statusCode).toBe(404)
    expect((await call('managerA', 'POST', `${invites()}/${row.id}/cancel`)).statusCode).toBe(409)
    // Người khác cầm lại link cũ thì đơn vẫn nhận, nhưng như đơn thường.
    expect(await applicationOf(await apply(token))).toMatchObject({ status: 'NEW', source: 'WEB' })
  })

  it('chọn ban khác với ban mời thì đơn xét từ đầu; đã có đơn thì mời báo 409', async () => {
    const phoneNumber = newPhone()
    const { token } = (await invite('managerA', { phoneNumber })).json()
    expect(await applicationOf(await apply(token, { desiredDepartmentId: deptB, phoneNumber }))).toMatchObject({ status: 'NEW', source: 'INVITE', statusHistories: [] })
    expect((await invite('board', { phoneNumber })).statusCode).toBe(409)
  })

  it('rút đơn rồi được mời lại: dùng lại đơn cũ, vào thẳng Phỏng vấn', async () => {
    const phoneNumber = newPhone()
    const person = { phoneNumber, applicantEmail: `lai-${tag}@st.umt.edu.vn`, studentId: `L-${tag}` }
    const first = await applicationOf(await apply((await invite('board', { phoneNumber })).json().token, person))
    await db.membershipApplication.update({ where: { id: first.id }, data: { status: 'WITHDRAWN' } })
    const second = (await invite('board', { phoneNumber })).json()
    expect(await applicationOf(await apply(second.token, person))).toMatchObject({ id: first.id, status: 'INTERVIEW', source: 'INVITE', invite: { id: second.invite.id } })
  })

  it('dời hạn nhận đơn thì link chưa dùng theo hạn mới, lời mời đã bỏ thì không sống lại', async () => {
    const kept = (await invite('board')).json()
    const dropped = (await invite('board')).json()
    await call('board', 'POST', `${invites()}/${dropped.invite.id}/cancel`)
    // Đợt từng hết hạn nên tên và số đã được xóa, nay mở lại.
    const erased = (await invite('board')).json()
    await db.recruitmentInvite.update({ where: { id: erased.invite.id }, data: { fullName: 'Đã ẩn danh', phoneNumber: '', expiresAt: new Date() } })
    const { closesAt: was } = await db.recruitmentRound.findUniqueOrThrow({ where: { id: roundId } })
    await db.recruitmentInvite.update({ where: { id: erased.invite.id }, data: { expiresAt: was } })
    const closesAt = new Date(Date.now() + 9 * DAY)
    expect((await call('board', 'PATCH', `/admin/recruitment/${roundId}`, { closesAt: closesAt.toISOString() })).statusCode).toBe(200)
    expect((await db.recruitmentInvite.findUniqueOrThrow({ where: { id: kept.invite.id } })).expiresAt).toEqual(closesAt)
    expect((await open(dropped.token)).statusCode).toBe(404)
    expect((await db.recruitmentInvite.findUniqueOrThrow({ where: { id: erased.invite.id } })).expiresAt).toEqual(was)
  })
})

describe('Danh sách chờ nhắc khi mở đợt', () => {
  const add = (contactedAt: Date | null = null) => {
    const phoneNumber = newPhone()
    phones.push(phoneNumber)
    return db.recruitmentReminder.create({ data: { fullName: 'Hoàng Minh Tuấn', phoneNumber, code: randomUUID(), source: 'Ngày hội CLB', contactedAt } })
  }
  const list = '/admin/recruitment/reminders'

  it('Ban Chủ nhiệm thấy ai đang chờ và ai vừa nhắn hôm nay, đánh dấu đã nhắn; gọi lại giữ giờ đầu', async () => {
    const [waiting, old] = await Promise.all([add(), add(new Date(Date.now() - 3 * DAY))])
    const ids = (await call('board', 'GET', list)).json().items.map(({ id }: { id: string }) => id)
    expect(ids).toContain(waiting.id)
    expect(ids).not.toContain(old.id)

    expect((await call('board', 'POST', `${list}/${waiting.id}/contacted`)).statusCode).toBe(200)
    const { contactedAt } = await db.recruitmentReminder.findUniqueOrThrow({ where: { id: waiting.id } })
    expect(contactedAt).not.toBeNull()
    await call('board', 'POST', `${list}/${waiting.id}/contacted`)
    expect((await db.recruitmentReminder.findUniqueOrThrow({ where: { id: waiting.id } })).contactedAt).toEqual(contactedAt)
    expect((await call('board', 'GET', list)).json().items.map(({ id }: { id: string }) => id)).toContain(waiting.id)
  })

  it('từ chối: chưa đăng nhập 401, trưởng ban 403, bạn đã tự xóa tên 404', async () => {
    const { id } = await add()
    expect((await call(null, 'GET', list)).statusCode).toBe(401)
    expect((await call('managerA', 'GET', list)).statusCode).toBe(403)
    expect((await call('managerA', 'POST', `${list}/${id}/contacted`)).statusCode).toBe(403)
    expect((await call('board', 'POST', `${list}/khong-co/contacted`)).statusCode).toBe(404)
  })
})
