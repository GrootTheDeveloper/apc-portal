import { randomUUID } from 'node:crypto'

import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { buildApp } from '../../app.js'
import { loadConfig } from '../../config.js'
import { db } from '../../db/client.js'
import type { AuthUser } from '../auth/rbac.js'
import { createMemoryStorage } from '../files/storage.js'

// Postgres thật, người dùng giả qua header x-test-user. Dùng các năm xa để không đụng dữ liệu của tệp test khác.
const config = loadConfig({ NODE_ENV: 'test' })
const tag = randomUUID().slice(0, 8)
const PLAN = 2071
const NEXT = 2072
const CLOSED = 2061
const EMPTY = 2089
const PUBLIC = 2051
const YEARS = [PLAN, NEXT, CLOSED, EMPTY, PUBLIC, PUBLIC + 1]

type UserKey = 'manager' | 'board' | 'member' | 'tech'
const users = {} as Record<UserKey, AuthUser>
const ids = { users: [] as string[], departments: [] as string[], events: [] as string[], documents: [] as string[], rounds: [] as string[] }
let app: ReturnType<typeof buildApp>
let deptA = ''
let deptB = ''

const call = (user: UserKey | null, method: 'GET' | 'POST' | 'PATCH', url: string, payload?: Record<string, unknown>) =>
  app.inject({ method, url, ...(payload && { payload }), headers: { origin: 'http://localhost:5173', ...(user ? { 'x-test-user': user } : {}) } })

async function makeEvent(data: { title: string; startAt: Date; status?: 'DRAFT' | 'PUBLISHED' | 'ENDED' | 'CANCELLED'; audience?: 'PUBLIC' | 'CLUB' | 'DEPARTMENT'; departmentId?: string; finalized?: boolean }) {
  const { finalized, ...fields } = data
  const event = await db.event.create({
    data: {
      status: 'ENDED',
      audience: 'PUBLIC',
      ...fields,
      slug: `nam-${randomUUID()}`,
      description: 'Buổi thử.',
      eventType: 'Workshop',
      endAt: new Date(fields.startAt.getTime() + 3_600_000),
      createdById: users.board.id,
      attendanceFinalizedAt: finalized ? fields.startAt : null,
    },
  })
  ids.events.push(event.id)
  return event
}

type Card = { id: string; title: string; state: string; status: string; month: string; updatedAt: string; owner: { id: string } | null; event: { id: string; canOpen: boolean; registered: number; present: number | null } | null }
type Plan = { year: number; locked: boolean; canEdit: boolean; programs: Card[]; outside: { id: string; title: string; month: string; done: boolean; event: { canOpen: boolean; needsSeat: boolean } }[]; years: { year: number; state: string }[]; document: { id: string } | null }
const plan = async (year: number, user: UserKey = 'board') => (await call(user, 'GET', `/admin/years/${year}/programs`)).json() as Plan
const card = async (year: number, id: string) => (await plan(year)).programs.find((program) => program.id === id)!

async function addProgram(year: number, data: Record<string, unknown>) {
  const response = await call('board', 'POST', `/admin/years/${year}/programs`, data)
  expect(response.statusCode, response.body).toBe(201)
  return response.json() as { id: string; updatedAt: string }
}

beforeAll(async () => {
  app = buildApp(config, createMemoryStorage())
  app.addHook('onRequest', async (request) => {
    request.user = users[request.headers['x-test-user'] as UserKey] ?? null
  })
  await app.ready()
  const departments = await Promise.all(['a', 'b'].map((key) => db.department.create({ data: { name: `Ban ${key} ${tag}`, code: `nam-${key}-${tag}` } })))
  ids.departments.push(...departments.map(({ id }) => id))
  ;[deptA, deptB] = ids.departments as [string, string]
  for (const key of ['manager', 'board', 'member', 'tech'] as const) {
    const user = await db.user.create({
      data: { username: `nam-${key}-${tag}`, email: `nam-${key}-${tag}@test.local`, passwordHash: 'x', fullName: `Bạn ${key}`, status: 'ACTIVE', mustChangePassword: false, departmentId: deptA, phoneNumber: '0900000180', studentId: `N${key}${tag}` },
    })
    ids.users.push(user.id)
    const role = { manager: 'DEPARTMENT_MANAGER', board: 'BOARD', tech: 'TECH_ADMIN', member: null } as const
    users[key] = {
      id: user.id,
      departmentId: deptA,
      roles: [{ role: 'MEMBER', departmentId: deptA }, ...(role[key] ? [{ role: role[key], departmentId: key === 'manager' ? deptA : null }] : [])],
    }
  }
})

afterAll(async () => {
  await app.close()
  await db.auditLog.deleteMany({ where: { actorId: { in: ids.users } } })
  await db.exportFile.deleteMany({ where: { createdById: { in: ids.users } } })
  await db.yearProgram.deleteMany({ where: { year: { in: YEARS } } })
  for (const table of [db.clubYearMember, db.clubYearOfficer, db.semesterReport]) await (table as typeof db.semesterReport).deleteMany({ where: { year: { in: YEARS } } })
  await db.clubYear.deleteMany({ where: { startYear: { in: YEARS } } })
  await db.document.deleteMany({ where: { id: { in: ids.documents } } })
  await db.membershipApplication.deleteMany({ where: { recruitmentRoundId: { in: ids.rounds } } })
  await db.recruitmentRound.deleteMany({ where: { id: { in: ids.rounds } } })
  const mine = { createdById: { in: ids.users } }
  await db.eventRegistration.deleteMany({ where: { event: mine } })
  await db.surveyResponse.deleteMany({ where: { event: mine } })
  await db.event.deleteMany({ where: mine })
  await db.user.deleteMany({ where: { id: { in: ids.users } } })
  await db.department.deleteMany({ where: { id: { in: ids.departments } } })
})

describe('quyền', () => {
  it('chưa đăng nhập 401; thành viên và kỹ thuật 403; quản lý ban chỉ xem được kế hoạch', async () => {
    const routes = [
      ['GET', '/admin/years'],
      ['GET', `/admin/years/${PLAN}`],
      ['PATCH', `/admin/years/${PLAN}`],
      ['POST', `/admin/years/${PLAN}/reopen`],
      ['POST', `/admin/years/${PLAN}/lock`],
      ['GET', `/admin/years/${PLAN}/members`],
      ['POST', `/admin/years/${PLAN}/export`],
      ['GET', `/admin/years/${PLAN}/programs/options`],
      ['POST', `/admin/years/${PLAN}/programs`],
      ['POST', `/admin/years/${PLAN}/programs/copy`],
      ['PATCH', '/admin/year-programs/khong-co'],
      ['POST', '/admin/year-programs/khong-co/event'],
    ] as const
    for (const [method, url] of routes) {
      const payload = method === 'GET' ? undefined : {}
      expect((await call(null, method, url, payload)).statusCode, url).toBe(401)
      for (const user of ['manager', 'member', 'tech'] as const) expect((await call(user, method, url, payload)).statusCode, `${user} ${url}`).toBe(403)
    }
    const read = `/admin/years/${PLAN}/programs`
    expect((await call(null, 'GET', read)).statusCode).toBe(401)
    expect((await call('member', 'GET', read)).statusCode).toBe(403)
    expect((await call('tech', 'GET', read)).statusCode).toBe(403)
    expect((await call('manager', 'GET', read)).json()).toMatchObject({ year: PLAN, canEdit: false })
  })

  it('năm sai dạng trả 404', async () => {
    for (const year of ['abc', '1999', '2071-2072']) expect((await call('board', 'GET', `/admin/years/${year}`)).statusCode).toBe(404)
  })
})

describe('trang Các năm cho khách', () => {
  type PublicYear = { year: number; tag: string | null; highlights: { title: string; text: string | null }[]; facts: string[]; board: { title: string; fullName: string | null; avatarUrl: string | null }[] }
  const publicYear = async (year: number) => {
    const response = await call(null, 'GET', '/public/years')
    expect(response.statusCode).toBe(200)
    return { body: response.body, item: (response.json() as { items: PublicYear[] }).items.find((item) => item.year === year) }
  }

  it('tên Ban Chủ nhiệm chỉ hiện khi còn đồng ý, năm mới lên kế hoạch thì không hiện, không lộ số liệu nội bộ', async () => {
    await db.clubYear.createMany({
      data: [
        { startYear: PUBLIC, status: 'CLOSED', tag: 'Thử', headline: 'Năm thử.', highlights: [{ title: '17 bạn đầu tiên' }, { title: 'Hội xuân', text: 'Vui' }, 'hỏng'], manualStats: { members: '17', visits: 'hơn 500' }, note: 'ghi chú nội bộ' },
        { startYear: PUBLIC + 1, status: 'PLANNED', headline: 'Chưa tới' },
      ],
    })
    await db.clubYearOfficer.createMany({
      data: [
        { year: PUBLIC, position: 'VICE_STANDING', fullName: 'Người chưa có tài khoản' },
        { year: PUBLIC, position: 'CHAIR', userId: users.member.id, fullName: 'Bạn member' },
      ],
    })

    const before = await publicYear(PUBLIC)
    expect(before.item).toMatchObject({ tag: 'Thử', facts: ['17 bạn'], board: [], highlights: [{ title: '17 bạn đầu tiên', text: null }, { title: 'Hội xuân', text: 'Vui' }] })
    for (const secret of ['Bạn member', 'Người chưa có tài khoản', 'ghi chú nội bộ', 'hơn 500', users.member.id]) expect(before.body).not.toContain(secret)
    expect((await publicYear(PUBLIC + 1)).item).toBeUndefined()

    const consent = await db.consentRecord.create({ data: { subjectType: 'USER', subjectId: users.member.id, purpose: 'PUBLIC_NAME', policyVersion: 'test' } })
    const granted = await publicYear(PUBLIC)
    expect(granted.item?.board).toEqual([
      { title: 'Chủ nhiệm', fullName: 'Bạn member', avatarUrl: null },
      { title: 'Phó Chủ nhiệm thường trực', fullName: null, avatarUrl: null },
    ])
    expect(granted.body).not.toContain('Người chưa có tài khoản')

    await db.user.update({ where: { id: users.member.id }, data: { memberStatus: 'LEFT' } })
    expect((await publicYear(PUBLIC)).body).not.toContain('Bạn member')
    await db.user.update({ where: { id: users.member.id }, data: { memberStatus: 'ACTIVE' } })
    await db.consentRecord.update({ where: { id: consent.id }, data: { revokedAt: new Date() } })
    expect((await publicYear(PUBLIC)).body).not.toContain('Bạn member')
    await db.consentRecord.delete({ where: { id: consent.id } })
  })
})

describe('năm chưa có dữ liệu', () => {
  it('vẫn mở được cả kế hoạch lẫn trang của năm, và không tạo dòng nào chỉ vì xem', async () => {
    expect(await plan(EMPTY)).toMatchObject({ year: EMPTY, locked: false, canEdit: true, programs: [], outside: [], document: null })
    const response = await call('board', 'GET', `/admin/years/${EMPTY}`)
    expect(response.statusCode).toBe(200)
    expect(response.json()).toMatchObject({ status: 'PLANNED', lockedAt: null, programs: [], officers: [], stats: { members: null, programs: null, visits: null } })
    expect(await db.clubYear.count({ where: { startYear: EMPTY } })).toBe(0)
  })

  it('`current` là năm đang chạy và luôn có trong danh sách các năm', async () => {
    const current = (await call('manager', 'GET', '/admin/years/current/programs')).json() as Plan & { current: number }
    expect(current.year).toBe(current.current)
    const list = (await call('board', 'GET', '/admin/years')).json() as { current: number; items: { year: number; status: string }[] }
    expect(list.items.find((item) => item.year === list.current)?.status).toBe('RUNNING')
  })
})

describe('GET /public/years', () => {
  it('chỉ có năm đang chạy và đã khép; tên chỉ hiện khi bạn đó đồng ý, không lộ dữ liệu riêng', async () => {
    const named = users.board.id
    const hidden = users.member.id
    await db.clubYear.create({ data: { startYear: CLOSED, status: 'CLOSED', tag: 'Năm thử', headline: 'Một năm đáng nhớ.', highlights: [{ title: '17 bạn đầu tiên' }], manualStats: { members: '17' }, note: 'Ghi chú nội bộ' } })
    await db.clubYear.create({ data: { startYear: NEXT, status: 'PLANNED' } })
    await db.clubYearOfficer.createMany({
      data: [
        { year: CLOSED, position: 'VICE_STANDING', fullName: 'Bạn board', userId: named },
        { year: CLOSED, position: 'CHAIR', fullName: 'Bạn member', userId: hidden },
        { year: CLOSED, position: 'VICE_ACADEMIC', fullName: 'Người không còn tài khoản' },
      ],
    })
    await db.consentRecord.create({ data: { subjectType: 'USER', subjectId: named, purpose: 'PUBLIC_NAME', policyVersion: 'test' } })

    const read = async () => ((await call(null, 'GET', '/public/years')).json() as { items: { year: number; board: unknown[] }[] }).items
    const items = await read()
    expect(items.some((item) => item.year === NEXT)).toBe(false)
    const year = items.find((item) => item.year === CLOSED)!
    expect(Object.keys(year).sort()).toEqual(['board', 'facts', 'headline', 'highlights', 'running', 'tag', 'year'])
    expect(year).toMatchObject({ running: false, tag: 'Năm thử', highlights: [{ title: '17 bạn đầu tiên', text: null }], facts: ['17 bạn'] })
    expect(year.board).toEqual([
      { title: 'Chủ nhiệm', fullName: null, avatarUrl: null },
      { title: 'Phó Chủ nhiệm thường trực', fullName: 'Bạn board', avatarUrl: null },
      { title: 'Phó Chủ nhiệm chuyên môn', fullName: null, avatarUrl: null },
    ])

    await db.consentRecord.updateMany({ where: { subjectId: named }, data: { revokedAt: new Date() } })
    expect((await read()).find((item) => item.year === CLOSED)!.board).toEqual([])
    await db.consentRecord.deleteMany({ where: { subjectId: named } })
    await db.clubYearOfficer.deleteMany({ where: { year: CLOSED } })
    await db.clubYear.deleteMany({ where: { startYear: { in: [CLOSED, NEXT] } } })
  })
})

describe('kế hoạch năm', () => {
  it('thêm việc, sửa, đổi người, dời tháng; bản cũ thì 409', async () => {
    const created = await addProgram(PLAN, { title: 'Hội xuân', month: `${NEXT}-01`, ownerId: users.manager.id })
    expect(await card(PLAN, created.id)).toMatchObject({ state: 'NEEDS_EVENT', month: `${NEXT}-01`, owner: { id: users.manager.id } })

    const url = `/admin/year-programs/${created.id}`
    const moved = await call('board', 'PATCH', url, { updatedAt: created.updatedAt, month: `${NEXT}-10`, ownerId: null })
    expect(moved.statusCode).toBe(200)
    expect(await card(PLAN, created.id)).toMatchObject({ title: 'Hội xuân', month: `${NEXT}-10`, owner: null })

    const stale = await call('board', 'PATCH', url, { updatedAt: created.updatedAt, title: 'Ghi đè' })
    expect(stale.statusCode).toBe(409)
    expect((await card(PLAN, created.id)).title).toBe('Hội xuân')
  })

  it('tháng ngoài kế hoạch, thiếu tên, gắn hai thứ cùng lúc: 422 ở đúng ô', async () => {
    const send = (body: Record<string, unknown>) => call('board', 'POST', `/admin/years/${PLAN}/programs`, { title: 'Việc', month: `${PLAN}-09`, ...body })
    for (const [body, field] of [
      [{ month: `${PLAN}-08` }, 'month'],
      [{ month: `${NEXT}-11` }, 'month'],
      [{ title: ' ' }, 'title'],
      [{ ownerId: 'khong-co' }, 'ownerId'],
      [{ projectId: 'x', recruitmentRoundId: 'y' }, 'link'],
      [{ projectId: 'x' }, 'link'],
    ] as const) {
      const response = await send(body)
      expect(response.statusCode, JSON.stringify(body)).toBe(422)
      expect((response.json().issues as { path: string[] }[])[0]!.path).toEqual([field])
    }
  })

  it('xong rồi mở lại được, xong rồi thì không hủy được (409)', async () => {
    const { id } = await addProgram(PLAN, { title: 'Demo Day', month: `${NEXT}-07` })
    const set = async (status: string) => call('board', 'PATCH', `/admin/year-programs/${id}`, { status, updatedAt: (await card(PLAN, id)).updatedAt })
    expect((await set('DONE')).statusCode).toBe(200)
    expect((await card(PLAN, id)).state).toBe('DONE')
    expect((await set('CANCELLED')).statusCode).toBe(409)
    expect((await card(PLAN, id)).status).toBe('DONE')
    expect((await set('PLANNED')).statusCode).toBe(200)
    expect((await set('CANCELLED')).statusCode).toBe(200)
    expect((await card(PLAN, id)).state).toBe('CANCELLED')
  })

  it('tạo buổi từ một việc: buổi nháp gắn sẵn, bấm lần nữa thì 409 và không có buổi thứ hai', async () => {
    const title = `Training ${tag}`
    const { id, updatedAt } = await addProgram(PLAN, { title, month: `${PLAN}-12`, ownerId: users.manager.id })
    const body = { updatedAt, title, eventType: 'Training', startAt: `${PLAN}-12-05T11:00:00.000Z`, endAt: `${PLAN}-12-05T13:00:00.000Z` }
    const [first, second] = [await call('board', 'POST', `/admin/year-programs/${id}/event`, body), await call('board', 'POST', `/admin/year-programs/${id}/event`, body)]
    expect(first.statusCode, first.body).toBe(201)
    expect(second.statusCode).toBe(409)
    const events = await db.event.findMany({ where: { title } })
    expect(events).toMatchObject([{ status: 'DRAFT', departmentId: deptA }])
    expect(await card(PLAN, id)).toMatchObject({ state: 'PREPARING', event: { id: events[0]!.id } })

    // Buổi bị hủy thì việc lại chờ tạo buổi khác.
    await db.event.update({ where: { id: events[0]!.id }, data: { status: 'CANCELLED' } })
    const cancelled = await card(PLAN, id)
    expect(cancelled).toMatchObject({ state: 'NEEDS_EVENT', event: null })
    expect((await call('board', 'POST', `/admin/year-programs/${id}/event`, { ...body, updatedAt: cancelled.updatedAt })).statusCode).toBe(201)

    const wrongTime = await addProgram(PLAN, { title: 'Sai giờ', month: `${PLAN}-12` })
    expect((await call('board', 'POST', `/admin/year-programs/${wrongTime.id}/event`, { ...body, updatedAt: wrongTime.updatedAt, endAt: body.startAt })).statusCode).toBe(422)
  })

  it('buổi ngoài kế hoạch: chỉ buổi đã công bố của cả CLB; quản lý ban không mở được buổi của ban khác', async () => {
    const at = new Date(`${PLAN}-12-10T11:00:00Z`)
    const theirs = await makeEvent({ title: 'Ngày hội', startAt: at, departmentId: deptB })
    const mine = await makeEvent({ title: 'Seminar', startAt: at, departmentId: deptA, status: 'PUBLISHED' })
    const meeting = await makeEvent({ title: 'Họp mặt', startAt: at, audience: 'CLUB', status: 'PUBLISHED' })
    const hidden = [
      await makeEvent({ title: 'Họp ban', startAt: at, audience: 'DEPARTMENT', departmentId: deptB }),
      await makeEvent({ title: 'Nháp', startAt: at, status: 'DRAFT' }),
      await makeEvent({ title: 'Đã hủy', startAt: at, status: 'CANCELLED' }),
    ].map(({ id }) => id)
    const { outside } = await plan(PLAN, 'manager')
    expect(outside.find(({ id }) => id === theirs.id)).toMatchObject({ month: `${PLAN}-12`, done: true, event: { canOpen: false } })
    expect(outside.find(({ id }) => id === mine.id)).toMatchObject({ done: false, event: { canOpen: true, needsSeat: true } })
    expect(outside.find(({ id }) => id === meeting.id)).toMatchObject({ event: { needsSeat: false } })
    expect(outside.filter(({ id }) => hidden.includes(id))).toEqual([])

    // Đưa vào kế hoạch thì rời nhóm "ngoài kế hoạch"; gắn lần nữa vào việc khác thì 409.
    await addProgram(PLAN, { title: 'Seminar', month: `${PLAN}-12`, eventId: mine.id })
    expect((await plan(PLAN)).outside.some(({ id }) => id === mine.id)).toBe(false)
    const again = await call('board', 'POST', `/admin/years/${PLAN}/programs`, { title: 'Seminar', month: `${PLAN}-12`, eventId: mine.id })
    expect(again.statusCode).toBe(409)
    expect(again.json().field).toBe('link')
  })

  it('chép sang năm sau: giữ tên, mô tả, dời tháng, bỏ người; chép hai lần không ra hai dòng', async () => {
    const source = await addProgram(PLAN, { title: 'APC Contest', description: 'Thi đấu', month: `${NEXT}-04`, ownerId: users.manager.id })
    const event = await makeEvent({ title: `Workshop Git ${tag}`, startAt: new Date(`${PLAN}-11-30T18:00:00Z`) }) // 01/12 giờ Việt Nam
    const body = { programIds: [source.id], eventIds: [event.id] }
    const copy = () => call('board', 'POST', `/admin/years/${NEXT}/programs/copy`, body)
    expect((await copy()).json()).toEqual({ copied: 2, skipped: 0 })
    expect((await copy()).json()).toEqual({ copied: 0, skipped: 2 })
    const { programs } = await plan(NEXT)
    expect(programs.map(({ title, month, owner }) => ({ title, month, owner }))).toEqual([
      { title: `Workshop Git ${tag}`, month: `${NEXT}-12`, owner: null },
      { title: 'APC Contest', month: `${NEXT + 1}-04`, owner: null },
    ])
    expect((await call('board', 'POST', `/admin/years/${NEXT}/programs/copy`, {})).statusCode).toBe(422)
    expect((await call('board', 'POST', `/admin/years/${NEXT}/programs/copy`, { programIds: ['khong-co'] })).statusCode).toBe(404)
  })

  it('danh sách để chọn không kèm email, số điện thoại', async () => {
    const options = (await call('board', 'GET', `/admin/years/${PLAN}/programs/options`)).json() as { people: Record<string, unknown>[] }
    expect(Object.keys(options.people.find(({ id }) => id === users.member.id)!).sort()).toEqual(['department', 'fullName', 'id'])
  })

  it('gắn tệp kế hoạch một lần; quản lý ban chỉ thấy khi tài liệu cho phép', async () => {
    const make = async (allowedRoles: ('BOARD' | 'DEPARTMENT_MANAGER')[]) => {
      const document = await db.document.create({ data: { title: `Kế hoạch ${tag}`, category: 'Kế hoạch', scope: 'CLUB', allowedRoles, linkUrl: 'https://example.com/ke-hoach', createdById: users.board.id } })
      ids.documents.push(document.id)
      return document.id
    }
    const [first, second] = [await make(['BOARD', 'DEPARTMENT_MANAGER']), await make([])]
    const attach = (planDocumentId: string) => call('board', 'PATCH', `/admin/years/${PLAN}`, { planDocumentId })
    expect((await attach('khong-co')).statusCode).toBe(422)
    expect((await attach(first)).statusCode).toBe(200)
    expect((await attach(second)).statusCode).toBe(409)
    expect((await plan(PLAN, 'manager')).document?.id).toBe(first)
    await db.document.update({ where: { id: first }, data: { allowedRoles: ['BOARD'] } })
    expect((await plan(PLAN, 'manager')).document).toBeNull()
    expect((await plan(PLAN)).document?.id).toBe(first)
  })
})

describe('một năm đã chốt', () => {
  let programId = ''
  let version = ''

  beforeAll(async () => {
    const startAt = new Date(`${CLOSED}-10-04T11:00:00Z`)
    const event = await makeEvent({ title: `Seminar ${tag}`, startAt, finalized: true })
    await db.eventRegistration.createMany({
      data: [
        { eventId: event.id, userId: users.member.id, attendanceStatus: 'PRESENT' as const, registrationCode: randomUUID() },
        { eventId: event.id, userId: users.manager.id, attendanceStatus: 'ABSENT' as const, registrationCode: randomUUID() },
      ],
    })
    await db.surveyResponse.createMany({ data: [4, 5].map((rating) => ({ eventId: event.id, rating })) })
    await db.clubYear.create({
      data: {
        startYear: CLOSED,
        status: 'CLOSED',
        closedAt: new Date(),
        lockedAt: new Date(),
        finalStats: { members: 31, programs: 7, visits: 90, fanpageFollowers: 319 },
        manualStats: { visits: 'Hơn 620' },
        officers: { create: [{ position: 'DEPARTMENT_HEAD', departmentId: deptA, userId: users.manager.id, fullName: 'Tên cũ' }, { position: 'CHAIR', fullName: 'Lê Thu Hà' }] },
        members: { create: { userId: users.member.id, departmentId: deptA } },
      },
    })
    // Buổi cũ nhập lại: đã chốt nhưng không có danh sách điểm danh, số người nằm ở chữ đã ghi.
    const contest = await makeEvent({ title: `Contest ${tag}`, startAt: new Date(`${CLOSED}-12-05T11:00:00Z`), finalized: true })
    const program = await db.yearProgram.create({ data: { eventId: contest.id, year: CLOSED, title: 'Contest', month: new Date(`${CLOSED}-12-01`), dateLabel: '12/2061', attendeeText: '500+', rating: 4.4, lesson: 'Mượn phòng sớm.' } })
    programId = program.id
    version = program.updatedAt.toISOString()
  })

  it('trả số đã chốt, số gõ tay thắng, chương trình kèm người tới, điểm và lời dặn', async () => {
    const year = (await call('board', 'GET', `/admin/years/${CLOSED}`)).json()
    expect(year.stats).toMatchObject({ members: 31, programs: 7, visits: 'Hơn 620', fanpageFollowers: 319, applications: null })
    expect(year.programs).toMatchObject([
      { source: 'EVENT', title: `Seminar ${tag}`, attendees: 1, rating: 4.5 },
      { source: 'PROGRAM', title: 'Contest', attendees: '500+', rating: 4.4, lesson: 'Mượn phòng sớm.' },
    ])
    expect(year.officers.map(({ fullName }: { fullName: string }) => fullName)).toEqual(['Lê Thu Hà', 'Bạn manager'])
    expect(year.vacancies.map(({ position }: { position: string }) => position)).toEqual(expect.arrayContaining(['VICE_STANDING', 'VICE_ACADEMIC', 'DEPARTMENT_HEAD']))
    expect(year.vacancies.some(({ department }: { department: { id: string } | null }) => department?.id === deptA)).toBe(false)
    // Dòng của năm trong danh sách không kèm số điện thoại.
    const list = (await call('board', 'GET', '/admin/years')).json() as { items: { year: number; officers: Record<string, unknown>[] }[] }
    expect(Object.keys(list.items.find((item) => item.year === CLOSED)!.officers[0]!).sort()).toEqual(['avatarUrl', 'fullName', 'id'])
  })

  it('danh sách thành viên của năm chỉ có tên, ảnh, ban; tải được CSV', async () => {
    const members = (await call('board', 'GET', `/admin/years/${CLOSED}/members`)).json()
    expect(members.items).toEqual([{ id: users.member.id, fullName: 'Bạn member', avatarUrl: null, department: `Ban a ${tag}` }])
    for (const kind of ['programs', 'members']) {
      const created = await call('board', 'POST', `/admin/years/${CLOSED}/export`, { kind })
      expect(created.statusCode, created.body).toBe(201)
      const file = await call('board', 'GET', `/portal/exports/${created.json().id}/download`)
      expect(file.body).toContain(kind === 'programs' ? 'Mượn phòng sớm.' : 'Bạn member')
    }
    expect((await call('board', 'POST', `/admin/years/${EMPTY}/export`, { kind: 'programs' })).statusCode).toBe(404)
  })

  it('không sửa được kế hoạch khi đang chốt', async () => {
    const attempts = [
      call('board', 'POST', `/admin/years/${CLOSED}/programs`, { title: 'Thêm', month: `${CLOSED}-12` }),
      call('board', 'PATCH', `/admin/year-programs/${programId}`, { title: 'Sửa', updatedAt: version }),
      call('board', 'POST', `/admin/year-programs/${programId}/event`, { updatedAt: version, title: 'x', eventType: 'Workshop', startAt: new Date().toISOString(), endAt: new Date().toISOString() }),
      call('board', 'PATCH', `/admin/years/${CLOSED}`, { planDocumentId: 'x' }),
    ]
    for (const response of await Promise.all(attempts)) expect(response.statusCode).toBe(409)
    expect(await plan(CLOSED)).toMatchObject({ locked: true, canEdit: false })
  })

  it('mở lại cần lý do và ghi nhật ký; đang mở thì 409; khóa lại đếm lại số', async () => {
    expect((await call('board', 'POST', `/admin/years/${CLOSED}/reopen`, { reason: ' ' })).statusCode).toBe(422)
    expect((await call('board', 'POST', `/admin/years/${CLOSED}/lock`)).statusCode).toBe(409)
    expect((await call('board', 'POST', `/admin/years/${CLOSED}/reopen`, { reason: 'Bổ sung lời dặn' })).statusCode).toBe(200)
    expect((await call('board', 'POST', `/admin/years/${CLOSED}/reopen`, { reason: 'Lần nữa' })).statusCode).toBe(409)
    expect(await db.auditLog.findFirst({ where: { action: 'year.reopen', targetId: String(CLOSED), actorId: users.board.id } })).toMatchObject({ reason: 'Bổ sung lời dặn' })

    await addProgram(CLOSED, { title: 'Ôn Olympic', month: `${CLOSED}-12` })
    expect((await call('board', 'POST', `/admin/years/${CLOSED}/lock`)).statusCode).toBe(200)
    const row = await db.clubYear.findUniqueOrThrow({ where: { startYear: CLOSED } })
    // Hai việc và một buổi ngoài kế hoạch; số theo dõi không đếm được nên giữ số cũ.
    expect(row.finalStats).toMatchObject({ programs: 3, members: 1, visits: 1, fanpageFollowers: 319 })
    expect(row.lockedAt).not.toBeNull()
  })

  it('không khóa được năm chưa khép', async () => {
    expect((await call('board', 'POST', `/admin/years/${PLAN}/lock`)).statusCode).toBe(409)
    expect((await call('board', 'POST', `/admin/years/${EMPTY}/reopen`, { reason: 'x' })).statusCode).toBe(409)
  })
})

it('số tuyển đếm theo năm của đợt, không tính đơn đã rút', async () => {
  const round = await db.recruitmentRound.create({ data: { title: 'Đợt thử', slug: `nam-${tag}`, description: 'x', status: 'CLOSED', clubYear: PLAN, opensAt: new Date(`${PLAN}-10-01`), closesAt: new Date(`${PLAN}-10-20`), createdById: users.board.id } })
  ids.rounds.push(round.id)
  for (const status of ['ACCEPTED', 'NEW', 'WITHDRAWN'] as const) {
    await db.membershipApplication.create({
      data: { recruitmentRoundId: round.id, status, profileCode: randomUUID(), applicantName: 'Bạn mới', applicantEmail: `${status}-${tag}@test.local`, studentId: `${status.slice(0, 3)}${tag}`, desiredDepartmentId: deptA },
    })
  }
  const { stats } = (await call('board', 'GET', `/admin/years/${PLAN}`)).json()
  expect(stats).toMatchObject({ applications: 2, accepted: 1, pending: 1 })
})
