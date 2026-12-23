import { randomUUID } from 'node:crypto'

import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'

import { buildApp } from '../../app.js'
import { loadConfig } from '../../config.js'
import { db } from '../../db/client.js'
import type { Prisma } from '../../db/generated/client.js'
import { formatVnTime } from '../../lib/vnTime.js'
import type { AuthUser } from '../auth/rbac.js'
import { EMAIL_TEMPLATES } from '../email/templates.js'
import { createMemoryStorage } from '../files/storage.js'
import { rankContestants } from './contest.js'
import { remindContestants } from './contestReminder.js'
import { parsePoints, parseSeconds, readScores } from './contestScores.js'

// Cuộc thi từ đăng ký tới kết quả, trên database thật. Người dùng giả qua header x-test-user.
const config = loadConfig({ NODE_ENV: 'test' })
const tag = randomUUID().slice(0, 8)
const HOUR = 3_600_000
const DAY = 24 * HOUR

type UserKey = 'manager' | 'otherManager' | 'board' | 'member'
const users = {} as Record<UserKey, AuthUser>
const userIds: string[] = []
const departmentIds: string[] = []
const eventIds: string[] = []
const app = buildApp(config, { storage: createMemoryStorage().storage })
let ip = 0

async function call(user: UserKey | null, method: 'GET' | 'POST' | 'PATCH' | 'PUT', url: string, payload?: Record<string, unknown>) {
  const response = await app.inject({
    method,
    url,
    ...(payload && { payload }),
    headers: { origin: 'http://localhost:5173', ...(user ? { 'x-test-user': user } : {}) },
    remoteAddress: `10.77.${Math.floor(ip / 250)}.${(ip++ % 250) + 1}`,
  })
  return { status: response.statusCode, body: response.json() }
}

/** `over`: đã thi xong cả hai vòng. Không thì sơ loại còn mười ngày nữa, đang mở đăng ký. */
async function createContest(state: 'open' | 'over', data: Partial<Prisma.EventUncheckedCreateInput> = {}) {
  const at = (days: number) => new Date(Date.now() + days * DAY)
  const over = state === 'over'
  const event = await db.event.create({
    data: {
      title: `Cuộc thi ${tag} 1`, slug: `thi-${randomUUID()}`, description: 'x', eventType: 'Cuộc thi', status: over ? 'ENDED' : 'PUBLISHED', audience: 'PUBLIC', allowGuestRegistration: true,
      departmentId: departmentIds[0]!, createdById: users.manager.id,
      qualifierStartAt: at(over ? -20 : 10), qualifierEndAt: at(over ? -19.9 : 10.1), startAt: at(over ? -2 : 30), endAt: at(over ? -1.9 : 30.1), registrationClosesAt: at(over ? -25 : 5),
      ...data,
    },
  })
  eventIds.push(event.id)
  return event
}

const contestant = (eventId: string, name: string, data: Partial<Prisma.EventRegistrationUncheckedCreateInput> = {}) =>
  db.eventRegistration.create({
    data: { eventId, registrationCode: randomUUID().replaceAll('-', '').slice(0, 12).toUpperCase(), guestFullName: name, guestEmail: `${randomUUID().slice(0, 12)}@st.umt.edu.vn`, guestCohort: 'Khóa 4', guestKind: 'UMT', ...data },
  })
const row = (id: string) => db.eventRegistration.findUniqueOrThrow({ where: { id } })

/** Cuộc thi đã xong với ba bạn có tài khoản a1, a2, a3. */
async function finishedContest() {
  const event = await createContest('over')
  const people = [await contestant(event.id, 'An Một', { judgeAccount: 'a1' }), await contestant(event.id, 'Bình Hai', { judgeAccount: 'a2' }), await contestant(event.id, 'Chi Ba', { judgeAccount: 'a3' })] as const
  const url = `/admin/events/${event.id}`
  const score = (round: string, points: number[], who: UserKey = 'manager') =>
    call(who, 'PUT', `${url}/scores/${round}`, { rows: points.map((value, index) => ({ registrationId: people[index]!.id, points: value, seconds: 3600 })) })
  return { event, people, url, score }
}

let studentNumber = 0
const form = (data: Record<string, unknown> = {}) => ({
  fullName: 'Nguyễn Thử Thi', email: `thi-${randomUUID().slice(0, 8)}@st.umt.edu.vn`, studentId: `T${tag}${++studentNumber}`, cohort: 'Khóa 5', faculty: 'Công nghệ', phoneNumber: '0900 000 111', consent: true, ...data,
})

beforeAll(async () => {
  app.addHook('onRequest', async (request) => {
    request.user = users[request.headers['x-test-user'] as UserKey] ?? null
  })
  await app.ready()
  for (const code of ['a', 'b']) departmentIds.push((await db.department.create({ data: { name: `Ban ${code} ${tag}`, code: `thi-${code}-${tag}` } })).id)
  const [a, b] = departmentIds as [string, string]
  const make = async (key: UserKey, departmentId: string | null, role?: 'DEPARTMENT_MANAGER' | 'BOARD') => {
    const user = await db.user.create({
      data: { username: `thi-${key}-${tag}`, email: `thi-${key}-${tag}@test.local`, passwordHash: 'khong-dung', fullName: `Võ ${key}`, studentId: `${key.slice(0, 6)}${tag}`, cohort: 'Khóa 3', departmentId, status: 'ACTIVE', phoneNumber: '0900000181', mustChangePassword: false },
    })
    userIds.push(user.id)
    const roles: AuthUser['roles'] = [{ role: 'MEMBER', departmentId }]
    if (role) roles.push({ role, departmentId: role === 'BOARD' ? null : departmentId })
    users[key] = { id: user.id, departmentId, roles }
  }
  await make('manager', a, 'DEPARTMENT_MANAGER')
  await make('otherManager', b, 'DEPARTMENT_MANAGER')
  await make('board', null, 'BOARD')
  await make('member', b)
})

afterAll(async () => {
  await app.close()
  const seatIds = (await db.eventRegistration.findMany({ where: { eventId: { in: eventIds } }, select: { id: true } })).map(({ id }) => id)
  await db.auditLog.deleteMany({ where: { OR: [{ actorId: { in: userIds } }, { targetId: { in: [...eventIds, ...seatIds] } }] } })
  await db.notificationDelivery.deleteMany({ where: { refId: { in: seatIds } } })
  await db.memberNotice.deleteMany({ where: { userId: { in: userIds } } })
  await db.consentRecord.deleteMany({ where: { subjectId: { in: [...seatIds, ...userIds] } } })
  await db.certificate.deleteMany({ where: { registrationId: { in: seatIds } } })
  await db.eventRegistration.deleteMany({ where: { id: { in: seatIds } } })
  await db.event.deleteMany({ where: { id: { in: eventIds } } })
  await db.user.deleteMany({ where: { id: { in: userIds } } })
  await db.department.deleteMany({ where: { id: { in: departmentIds } } })
})

vi.setConfig({ testTimeout: 20_000 })

describe('xếp hạng và đọc tệp điểm', () => {
  const person = (id: string, qualifier: [number, number] | null, final: [number, number] | null, notForPrize = false) => ({
    id, notForPrize,
    scores: [...(qualifier ? [{ round: 'QUALIFIER' as const, points: qualifier[0], seconds: qualifier[1] }] : []), ...(final ? [{ round: 'FINAL' as const, points: final[0], seconds: final[1] }] : [])],
  })

  it('theo tổng điểm rồi tới thời gian; bằng cả hai thì cùng hạng; khách không chiếm hạng', () => {
    const rows = rankContestants([
      person('cham', [100, 60], [100, 900]), person('nhanh', [100, 60], [100, 500]), person('nhat', [200, 60], [100, 60]), person('khach', [300, 1], [300, 1], true),
      person('cham2', [50, 460], [150, 500]), person('cuoi', [10, 1], null), person('chua-thi', null, null),
    ])
    expect(rows.map(({ id, rank }) => [id, rank])).toEqual([['khach', null], ['nhat', 1], ['nhanh', 2], ['cham', 3], ['cham2', 3], ['cuoi', 5]])
    expect(rows[1]).toMatchObject({ points: 300, seconds: 120, qualifier: { points: 200 }, final: { points: 100 } })
  })

  it('nhận dấu phẩy, chấm phẩy, tab; tên cột có dấu hay không; báo dòng hỏng', () => {
    expect(readScores('Tài khoản;Điểm;Thời gian\nAPC001;324;2:41:00\n;5;1\napc001;3;1\napc002;1,5;1')).toEqual([
      { line: 2, account: 'APC001', points: 324, seconds: 9660, problem: null },
      expect.objectContaining({ line: 3, problem: expect.stringContaining('thiếu tài khoản') }),
      expect.objectContaining({ line: 4, problem: expect.stringContaining('đã có') }),
      expect.objectContaining({ line: 5, points: null, problem: expect.stringContaining('số nguyên') }),
    ])
    expect(readScores('Rank,Username,Score\n1,apc001,10')[0]).toMatchObject({ account: 'apc001', points: 10, seconds: 0 })
    expect(readScores('username\tpoints\napc001\t10.00')[0]).toMatchObject({ points: 10 })
    expect(() => readScores('tên,lớp\na,b')).toThrow()
    expect([parseSeconds('2:41'), parseSeconds('90'), parseSeconds(''), parseSeconds('nhanh')]).toEqual([9660, 90, 0, null])
    expect([parsePoints('12'), parsePoints('-1'), parsePoints('')]).toEqual([12, null, null])
  })
})

describe('quyền trên các route quản trị cuộc thi', () => {
  it('chưa đăng nhập 401, thành viên 403, quản lý ban khác 404', async () => {
    const { id } = await createContest('over')
    const routes = [
      ['GET', 'contestants'], ['PUT', 'judge-accounts'], ['PATCH', 'contestants/x'], ['GET', 'results'], ['POST', 'scores/inspect'], ['PUT', 'scores/final'],
      ['POST', 'prizes'], ['PATCH', 'prizes/x'], ['PUT', 'prizes/x/winners'], ['POST', 'results/publish'], ['POST', 'certificates'],
    ] as const
    for (const [method, path] of routes) {
      const url = `/admin/events/${id}/${path}`
      const statuses = [await call(null, method, url, method === 'GET' ? undefined : {}), await call('member', method, url, method === 'GET' ? undefined : {}), await call('otherManager', method, url, method === 'GET' ? undefined : {})]
      expect(statuses.map(({ status }) => status), `${method} ${path}`).toEqual([401, 403, 404])
    }
  })

  it('buổi không phải cuộc thi thì 404', async () => {
    const { id } = await createContest('over', { eventType: 'Workshop' })
    expect((await call('board', 'GET', `/admin/events/${id}/results`)).status).toBe(404)
    expect((await call('board', 'GET', `/admin/events/${id}/contestants`)).status).toBe(404)
  })
})

describe('thí sinh', () => {
  it('bạn thiếu tài khoản đứng trước; số của thành viên ban khác không trả ra', async () => {
    const { id } = await createContest('open')
    const missing = await contestant(id, 'Chưa Có', { guestPhone: '0900000112', registeredAt: new Date(Date.now() - DAY) })
    await contestant(id, 'Có Rồi', { judgeAccount: 'co1' })
    await contestant(id, 'Đã Hủy', { status: 'CANCELLED' })
    await db.eventRegistration.create({ data: { eventId: id, userId: users.member.id, registrationCode: randomUUID(), judgeAccount: 'tv1' } })
    await db.consentRecord.create({ data: { subjectType: 'EVENT_REGISTRATION', subjectId: missing.id, purpose: 'EVENT_MEDIA', policyVersion: 'test' } })

    const { body } = await call('manager', 'GET', `/admin/events/${id}/contestants`)
    expect(body.items).toHaveLength(3)
    expect(body.items[0]).toMatchObject({ fullName: 'Chưa Có', judgeAccount: null, phone: '0900000112', allowsPhoto: true, isMember: false })
    expect(body.items.find((item: { isMember: boolean }) => item.isMember)).toMatchObject({ cohort: 'Khóa 3', phone: null, allowsPhoto: false })
    expect(JSON.stringify(body)).not.toContain('registrationCode')
  })

  it('điền nhiều tài khoản, đổi cho nhau được, nhả tài khoản của đăng ký đã hủy, trùng thì báo đúng dòng', async () => {
    const { id } = await createContest('open')
    const a = await contestant(id, 'Bạn A', { judgeAccount: 'x1' })
    const b = await contestant(id, 'Bạn B', { judgeAccount: 'x2' })
    const c = await contestant(id, 'Bạn C')
    await contestant(id, 'Đã Hủy', { status: 'CANCELLED', judgeAccount: 'x3' })
    const save = (items: { registrationId: string; judgeAccount: string | null }[]) => call('manager', 'PUT', `/admin/events/${id}/judge-accounts`, { items })

    expect((await save([{ registrationId: a.id, judgeAccount: 'x2' }, { registrationId: b.id, judgeAccount: 'X1' }, { registrationId: c.id, judgeAccount: ' x3 ' }])).status).toBe(200)
    expect([await row(a.id), await row(b.id), await row(c.id)].map((item) => item.judgeAccount)).toEqual(['x2', 'x1', 'x3'])

    const clash = await save([{ registrationId: b.id, judgeAccount: 'x9' }, { registrationId: c.id, judgeAccount: 'X2' }])
    expect(clash.status).toBe(422)
    expect(clash.body.issues[0]).toMatchObject({ path: ['items', 1, 'judgeAccount'], message: expect.stringContaining('Bạn A') })
    expect((await row(b.id)).judgeAccount).toBe('x1')
    expect((await save([{ registrationId: 'khong-co', judgeAccount: 'x7' }])).status).toBe(404)
  })

  it('khách không xét giải thì bỏ khỏi giải', async () => {
    const { people, url, score } = await finishedContest()
    const { body } = await score('final', [30, 20, 10])
    await call('manager', 'PUT', `${url}/prizes/${body.prizes[0].id}/winners`, { registrationIds: [people[0].id] })
    expect((await call('manager', 'PATCH', `${url}/contestants/${people[0].id}`, { notForPrize: true })).status).toBe(200)
    expect(await row(people[0].id)).toMatchObject({ notForPrize: true, prizeId: null })
    expect((await call('manager', 'PATCH', `${url}/contestants/khong-co`, { notForPrize: true })).status).toBe(404)
  })
})

describe('điểm và giải', () => {
  it('xem trước không lưu; nhập thì thay điểm cả vòng và tạo ba giải', async () => {
    const { people, url, score } = await finishedContest()
    const inspected = await call('manager', 'POST', `${url}/scores/inspect`, { text: 'Tài khoản,Điểm\nA1,300\nla-ai,20' })
    expect(inspected.body.rows).toMatchObject([{ registrationId: people[0].id, points: 300 }, { registrationId: null, account: 'la-ai' }])
    expect((await call('manager', 'GET', `${url}/results`)).body).toMatchObject({ standings: [], scoredRounds: [], prizes: [{ id: null, name: 'Nhất' }, { id: null }, { id: null }] })

    await score('qualifier', [100, 90, 80])
    const { body } = await score('final', [10, 50])
    expect(body.scoredRounds).toEqual(['QUALIFIER', 'FINAL'])
    expect(body.standings.map((item: { fullName: string; points: number; rank: number }) => [item.fullName, item.points, item.rank])).toEqual([['Bình Hai', 140, 1], ['An Một', 110, 2], ['Chi Ba', 80, 3]])
    expect(body.prizes.every((prize: { id: string | null }) => prize.id)).toBe(true)
    // chỉ thi đủ hai vòng mới có giấy
    expect(body.papers).toEqual({ prizes: 0, participation: 2, issued: 0 })

    expect((await score('final', [70])).body.standings[0]).toMatchObject({ fullName: 'An Một', points: 170 })
  })

  it('vòng chưa thi thì 409, ghép trùng người thì 422, tệp thiếu cột thì 422', async () => {
    const { id } = await createContest('open')
    const a = await contestant(id, 'Bạn A')
    const line = { registrationId: a.id, points: 1, seconds: 1 }
    expect((await call('manager', 'PUT', `/admin/events/${id}/scores/final`, { rows: [line] })).status).toBe(409)
    expect((await call('manager', 'PUT', `/admin/events/${id}/scores/final`, { rows: [line, line] })).status).toBe(422)
    expect((await call('manager', 'PUT', `/admin/events/${id}/scores/ban-ket`, { rows: [line] })).status).toBe(422)
    expect((await call('manager', 'POST', `/admin/events/${id}/scores/inspect`, { text: 'a,b\n1,2' })).status).toBe(422)
  })

  it('thêm, sửa, bỏ giải; chọn quá số suất, chọn khách, chọn người đã có giải đều bị chặn', async () => {
    const { people, url, score } = await finishedContest()
    await score('final', [30, 20, 10])
    await call('manager', 'PATCH', `${url}/contestants/${people[2].id}`, { notForPrize: true })

    const created = await call('manager', 'POST', `${url}/prizes`, { name: 'Giải Tiềm năng', quantity: 2 })
    expect(created.status).toBe(201)
    const [first, , , extra] = created.body.prizes
    expect(extra).toMatchObject({ name: 'Tiềm năng', quantity: 2 })
    expect((await call('manager', 'POST', `${url}/prizes`, { name: 'tiềm năng' })).status).toBe(409)

    const pick = (prizeId: string, ids: string[]) => call('manager', 'PUT', `${url}/prizes/${prizeId}/winners`, { registrationIds: ids })
    expect((await pick(first.id, [people[0].id, people[1].id])).status).toBe(422)
    expect((await pick(first.id, [people[2].id])).status).toBe(409)
    expect((await pick(first.id, [people[0].id])).status).toBe(200)
    expect((await pick(extra.id, [people[0].id])).status).toBe(409)
    expect((await pick(extra.id, [people[1].id])).status).toBe(200)

    expect((await call('manager', 'PATCH', `${url}/prizes/${extra.id}`, { archived: true })).status).toBe(409)
    await pick(extra.id, [])
    const removed = await call('manager', 'PATCH', `${url}/prizes/${extra.id}`, { archived: true })
    expect(removed.body.prizes).toHaveLength(3)
    expect((await call('manager', 'PATCH', `${url}/prizes/${extra.id}`, { name: 'Khác' })).status).toBe(404)
  })

  it('bỏ hết giải thì không hiện lại ba giải gợi ý; người đã hủy không giữ suất', async () => {
    const { people, url, score } = await finishedContest()
    const { body } = await score('final', [30, 20, 10])
    const [first, ...others] = body.prizes as { id: string }[]
    await call('manager', 'PUT', `${url}/prizes/${first!.id}/winners`, { registrationIds: [people[0].id] })
    await db.eventRegistration.update({ where: { id: people[0].id }, data: { status: 'CANCELLED' } })
    for (const { id } of [first!, ...others]) expect((await call('manager', 'PATCH', `${url}/prizes/${id}`, { archived: true })).status).toBe(200)
    expect((await call('manager', 'GET', `${url}/results`)).body.prizes).toEqual([])
  })
})

describe('báo kết quả và cấp giấy', () => {
  it('chỉ Ban Chủ nhiệm, cần điểm chung kết và người đạt giải, một lần; sau đó quản lý ban không sửa được', async () => {
    const { event, people, url, score } = await finishedContest()
    const publish = (who: UserKey) => call(who, 'POST', `${url}/results/publish`)
    expect((await publish('manager')).status).toBe(403)
    expect((await publish('board')).status).toBe(409)
    const { body } = await score('final', [30, 20, 10])
    expect((await publish('board')).status).toBe(409)
    await call('manager', 'PUT', `${url}/prizes/${body.prizes[0].id}/winners`, { registrationIds: [people[0].id] })

    expect((await call(null, 'GET', `/public/contests/${event.slug}`)).body.results).toBeNull()
    expect((await publish('board')).body.publishedAt).toBeTruthy()
    expect((await publish('board')).status).toBe(409)
    expect((await score('final', [1, 2, 3])).status).toBe(403)
    expect((await score('final', [31, 20, 10], 'board')).status).toBe(200)
  })

  it('cấp giấy một lần cho mỗi bạn, đổi giải thì cấp lại đúng tờ cũ, khách nhận email, thành viên nhận chuông', async () => {
    const { event, people, url, score } = await finishedContest()
    const member = await db.eventRegistration.create({ data: { eventId: event.id, userId: users.member.id, registrationCode: randomUUID() } })
    const issue = (who: UserKey) => call(who, 'POST', `${url}/certificates`)
    expect((await issue('manager')).status).toBe(403)
    expect((await issue('board')).status).toBe(409)
    await score('qualifier', [10, 10, 10])
    const { body } = await score('final', [30, 20])
    await db.contestScore.createMany({ data: [{ registrationId: member.id, round: 'QUALIFIER', points: 1, seconds: 1 }, { registrationId: member.id, round: 'FINAL', points: 1, seconds: 1 }] })
    await call('manager', 'PUT', `${url}/prizes/${body.prizes[0].id}/winners`, { registrationIds: [people[0].id] })

    // Giấy in tên giải, nên báo kết quả trước rồi mới cấp.
    expect((await issue('board')).status).toBe(409)
    expect((await call('board', 'POST', `${url}/results/publish`)).status).toBe(200)
    expect((await issue('board')).body.issued).toBe(3)
    const paper = (id: string) => db.certificate.findFirst({ where: { registrationId: id, kind: 'CONTEST' } })
    const first = await paper(people[0].id)
    expect(first).toMatchObject({ roleLabel: 'Giải Nhất', recipientName: 'An Một' })
    expect(await paper(people[1].id)).toMatchObject({ roleLabel: 'Thí sinh' })
    expect(await paper(people[2].id)).toBeNull()
    expect(await db.memberNotice.count({ where: { userId: users.member.id, type: 'CERTIFICATE_READY' } })).toBe(1)
    const mails = await db.notificationDelivery.findMany({ where: { type: 'CONTEST_CERTIFICATE', refId: { in: people.map(({ id }) => id) } } })
    expect(mails).toHaveLength(2)
    const mail = await EMAIL_TEMPLATES.CONTEST_CERTIFICATE(people[0].id)
    expect(mail?.text).toContain('/lookup')

    expect((await issue('board')).body.issued).toBe(0)
    await call('board', 'PUT', `${url}/prizes/${body.prizes[0].id}/winners`, { registrationIds: [people[1].id] })
    expect((await issue('board')).body.issued).toBe(2)
    expect(await paper(people[0].id)).toMatchObject({ id: first!.id, code: first!.code, roleLabel: 'Thí sinh' })
  })
})

describe('đăng ký dự thi', () => {
  const register = (slug: string, data: Record<string, unknown>) => call(null, 'POST', `/public/events/${slug}/registrations`, data)

  it('lưu đúng cột và lời đồng ý, trả vé có phần cuộc thi', async () => {
    const event = await createContest('open')
    const input = form({ judgeAccount: 'Nha.Ky', allowPhoto: true, publicName: true })
    const { status, body } = await register(event.slug, input)
    expect(status).toBe(201)
    expect(body.ticket.contest).toMatchObject({ studentId: input.studentId, cohort: 'Khóa 5', faculty: 'Công nghệ', phoneNumber: '0900000111', judgeAccount: 'nha.ky', resultsOut: false, result: null, publicName: null })
    const saved = await db.eventRegistration.findUniqueOrThrow({ where: { registrationCode: body.registrationCode } })
    expect(saved).toMatchObject({ guestKind: 'UMT', guestCohort: 'Khóa 5' })
    const consents = await db.consentRecord.findMany({ where: { subjectId: saved.id, revokedAt: null } })
    expect(consents.map(({ purpose }) => purpose).sort()).toEqual(['EVENT_MEDIA', 'EVENT_REGISTRATION', 'PUBLIC_NAME'])
    expect((await EMAIL_TEMPLATES.EVENT_REGISTRATION_CONFIRMED(saved.id))?.text).toContain('sơ loại')
  })

  it('email ngoài trường, thiếu khóa, thiếu Zalo, chưa đồng ý thì 422', async () => {
    const event = await createContest('open')
    for (const [field, value] of [['email', 'a@example.com'], ['cohort', ''], ['phoneNumber', '123'], ['studentId', 'x'], ['consent', false], ['judgeAccount', 'có dấu']] as const) {
      const { status, body } = await register(event.slug, form({ [field]: value }))
      expect(status, field).toBe(422)
      expect(body.issues[0].path, field).toEqual([field])
    }
  })

  it('trùng email hay MSSV cùng một câu; trùng tài khoản báo đúng ô; đóng rồi thì 409', async () => {
    const event = await createContest('open')
    const first = form({ judgeAccount: 'trung' })
    await register(event.slug, first)
    const sameEmail = await register(event.slug, form({ email: first.email }))
    const sameStudent = await register(event.slug, form({ studentId: first.studentId.toLowerCase() }))
    expect([sameEmail.status, sameStudent.status]).toEqual([409, 409])
    expect(sameEmail.body.message).toBe(sameStudent.body.message)
    const sameAccount = await register(event.slug, form({ judgeAccount: 'TRUNG' }))
    expect(sameAccount).toMatchObject({ status: 409, body: { field: 'judgeAccount' } })
    const closed = await createContest('open', { registrationClosesAt: new Date(Date.now() - HOUR) })
    expect((await register(closed.slug, form())).status).toBe(409)
  })

  it('sửa bằng email và mã, để trống không mất tài khoản đã cấp; sai mã 404; hủy rồi hoặc hết hạn 409', async () => {
    const event = await createContest('open')
    const input = form()
    const { body } = await register(event.slug, input)
    const key = { email: input.email, code: body.registrationCode }
    await db.eventRegistration.update({ where: { registrationCode: key.code }, data: { judgeAccount: 'duoc-cap' } })
    const { email: _email, consent: _consent, ...rest } = input
    const update = (data: Record<string, unknown> = {}) => call(null, 'POST', '/public/event-registrations/update', { ...rest, ...key, ...data })

    const saved = await update({ fullName: 'Tên Mới', judgeAccount: '' })
    expect(saved).toMatchObject({ status: 200, body: { guestFullName: 'Tên Mới', contest: { judgeAccount: 'duoc-cap' } } })
    expect((await update({ code: 'SAIMA2345678' })).status).toBe(404)
    await db.event.update({ where: { id: event.id }, data: { registrationClosesAt: new Date(Date.now() - HOUR) } })
    expect((await update()).status).toBe(409)
    await db.event.update({ where: { id: event.id }, data: { postponedAt: new Date() } })
    expect((await update()).status).toBe(200)
    await db.event.update({ where: { id: event.id }, data: { registrationClosesAt: null, postponedAt: null } })
    await call(null, 'POST', '/public/event-registrations/cancel', key)
    expect((await update()).status).toBe(409)
    // Đăng ký lại dùng tài khoản đã cấp, lời đồng ý cũ không kéo theo.
    expect((await register(event.slug, input)).body.ticket.contest.judgeAccount).toBe('duoc-cap')
  })
})

describe('kết quả công khai', () => {
  it('tên chỉ hiện khi đồng ý, tự đổi được bằng email và mã; kết quả riêng chỉ có sau khi báo', async () => {
    const { event, people, url, score } = await finishedContest()
    const { body } = await score('final', [30, 20, 10])
    await call('manager', 'PUT', `${url}/prizes/${body.prizes[0].id}/winners`, { registrationIds: [people[0].id] })
    const key = { email: people[0].guestEmail!, code: people[0].registrationCode }
    const lookup = async () => (await call(null, 'POST', '/public/lookup', key)).body
    expect((await lookup()).contest.result).toBeNull()
    await call('board', 'POST', `${url}/results/publish`)

    const top = async () => (await call(null, 'GET', `/public/contests/${event.slug}`)).body.results[0]
    expect(await top()).toEqual({ name: 'Nhất', winners: [{ fullName: null, cohort: null, points: 30 }] })
    expect((await lookup()).contest).toMatchObject({ result: { points: 30, rank: 1, prize: 'Nhất' }, publicName: false })
    const setName = (data: Record<string, unknown>) => call(null, 'POST', '/public/event-registrations/public-name', { ...key, ...data })
    expect((await setName({ publicName: true })).status).toBe(200)
    expect((await top()).winners[0]).toEqual({ fullName: 'An Một', cohort: 'Khóa 4', points: 30 })
    await setName({ publicName: false })
    expect((await top()).winners[0].fullName).toBeNull()
    expect((await setName({ publicName: true, code: 'SAIMA2345678' })).status).toBe(404)
  })

  it('thành viên đạt giải: tên theo cài đặt riêng tư, và thấy kết quả của mình trong portal', async () => {
    const { event, url, score } = await finishedContest()
    const mine = await db.eventRegistration.create({ data: { eventId: event.id, userId: users.member.id, registrationCode: randomUUID(), judgeAccount: 'tv' } })
    const { body } = await score('final', [30, 20, 10])
    await db.contestScore.create({ data: { registrationId: mine.id, round: 'FINAL', points: 99, seconds: 5 } })
    await call('manager', 'PUT', `${url}/prizes/${body.prizes[0].id}/winners`, { registrationIds: [mine.id] })
    const portal = async () => (await call('member', 'GET', `/portal/events/${event.id}`)).body.contest
    expect(await portal()).toMatchObject({ judgeAccount: 'tv', result: null })
    await call('board', 'POST', `${url}/results/publish`)
    expect(await portal()).toMatchObject({ result: { rank: 1, prize: 'Nhất', points: 99 } })

    const winner = async () => (await call(null, 'GET', `/public/contests/${event.slug}`)).body.results[0].winners[0]
    expect(await winner()).toEqual({ fullName: null, cohort: null, points: 99 })
    await db.consentRecord.create({ data: { subjectType: 'USER', subjectId: users.member.id, purpose: 'PUBLIC_NAME', policyVersion: 'test' } })
    expect(await winner()).toEqual({ fullName: 'Võ member', cohort: null, points: 99 })
  })

  it('lần trước là lần thi cùng tên gần nhất, không lấy cuộc thi khác', async () => {
    const name = `Lần ${randomUUID().slice(0, 8)}`
    const now = await createContest('open', { title: `${name} 2` })
    expect((await call(null, 'GET', `/public/contests/${now.slug}`)).body.previous).toBeNull()
    await createContest('over', { title: `Khác ${name} 1`, startAt: new Date(Date.now() - DAY) })
    const before = await createContest('over', { title: `${name} 1` })
    await contestant(before.id, 'An Một')
    expect((await call(null, 'GET', `/public/contests/${now.slug}`)).body.previous).toMatchObject({ slug: before.slug, hasQualifier: true, contestantCount: 1, topPrize: null })
  })

  it('bản nháp, buổi nội bộ và buổi khác loại không mở được; trang chung chọn cuộc thi sắp tới', async () => {
    for (const data of [{ status: 'DRAFT' }, { audience: 'CLUB' }, { eventType: 'Workshop' }] as const) {
      const { slug } = await createContest('open', data)
      expect((await call(null, 'GET', `/public/contests/${slug}`)).status).toBe(404)
    }
    await createContest('open')
    const { status, body } = await call(null, 'GET', '/public/contests')
    expect(status).toBe(200)
    expect(new Date(body.contest.endAt).getTime()).toBeGreaterThan(Date.now())
    expect(JSON.stringify(body)).not.toMatch(/judgeAccount|groupUrl|guestEmail|registrationCode/)
  })

  it('trang chung bỏ qua buổi CLB chỉ đồng tổ chức hoặc hỗ trợ', async () => {
    const others = await Promise.all((['CO_HOST', 'SUPPORT'] as const).map((clubRole) => createContest('open', { clubRole, startAt: new Date(Date.now() + HOUR), endAt: new Date(Date.now() + 2 * HOUR) })))
    const { body } = await call(null, 'GET', '/public/contests')
    expect(others.map(({ slug }) => slug)).not.toContain(body.contest?.slug)
  })
})

describe('thư nhắc trước ngày thi', () => {
  it('trong 24 giờ trước giờ thi mỗi bạn nhận một thư; còn xa, đang hoãn, đã hủy hoặc báo bận thì không', async () => {
    const at = (hours: number) => new Date(Date.now() + hours * HOUR)
    const near = { startAt: at(20), endAt: at(23), qualifierStartAt: at(-99), qualifierEndAt: at(-96), registrationClosesAt: at(-120) }
    const soon = await createContest('open', { ...near, arriveAt: at(19.5), location: 'Phòng 501', bringNote: 'Mang theo thẻ sinh viên, bút', groupUrl: 'https://zalo.me/g/thu' })
    const contests = [soon, await createContest('open'), await createContest('open', { ...near, postponedAt: new Date() })]
    const [going] = [await contestant(soon.id, 'Lê Ngọc Hân'), await contestant(contests[1]!.id, 'Còn Xa'), await contestant(contests[2]!.id, 'Đang Hoãn')]
    await contestant(soon.id, 'Đã Hủy', { status: 'CANCELLED' })
    await contestant(soon.id, 'Báo Bận', { busyAt: new Date() })
    const ids = contests.map(({ id }) => id)

    expect(await remindContestants(new Date(), ids)).toBe(1)
    expect(await remindContestants(new Date(), ids)).toBe(0)
    expect(await db.notificationDelivery.findMany({ where: { type: 'CONTEST_REMINDER', refId: going.id } })).toMatchObject([{ recipient: going.guestEmail, departmentId: departmentIds[0] }])

    const mail = await EMAIL_TEMPLATES.CONTEST_REMINDER(going.id)
    expect(mail?.text).toContain('vòng chung kết')
    expect(mail?.text).toContain(`• Có mặt từ ${formatVnTime(soon.arriveAt!)}, thi từ ${formatVnTime(soon.startAt)}\n• Phòng 501\n• Mang theo: thẻ sinh viên, bút`)
    expect(mail?.text).toContain('Vào nhóm Zalo cuộc thi: https://zalo.me/g/thu')
    // Thư không tới thì tin chép sang Zalo vẫn đủ giờ và phòng.
    expect(mail?.zalo).toContain('• Phòng 501')

    // Dời sang tuần sau: gần tới ngày mới thì nhắc lại, chưa có nhóm Zalo thì dẫn về đăng ký.
    await db.event.update({ where: { id: soon.id }, data: { startAt: at(200), endAt: at(203), groupUrl: null } })
    expect(await remindContestants(new Date(), ids)).toBe(0)
    expect(await remindContestants(at(180), ids)).toBe(1)
    expect((await EMAIL_TEMPLATES.CONTEST_REMINDER(going.id))?.text).toContain('Xem đăng ký của mình')
  })
})
