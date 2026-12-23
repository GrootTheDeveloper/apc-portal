import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { passTwoFactor } from '../../../test/twoFactor.js'
import { buildApp } from '../../app.js'
import { loadConfig } from '../../config.js'
import { db } from '../../db/client.js'
import type { Prisma } from '../../db/generated/client.js'
import { publicCode } from '../../lib/ids.js'
import { createSession, SESSION_COOKIE } from '../auth/session.js'
import { templateFor } from '../email/templates.js'

const config = loadConfig({ NODE_ENV: 'test' })
const app = buildApp(config)
const tag = randomUUID().slice(0, 8)
const MINUTE = 60_000
const HOUR = 60 * MINUTE

type Who = 'board' | 'chair' | 'managerA' | 'managerB' | 'member'
let roundId: string
let deptA: string
let deptB: string
const users = {} as Record<Who, { id: string; token: string }>

const call = (who: Who | null, method: 'GET' | 'POST' | 'PATCH' | 'PUT', url: string, payload?: object) =>
  app.inject({ method, url, headers: { origin: config.WEB_URL }, ...(who ? { cookies: { [SESSION_COOKIE]: users[who].token } } : {}), ...(payload ? { payload } : {}) })
const path = (rest = '') => `/admin/recruitment/${roundId}/interviews${rest}`

let count = 0
async function apply(data: Partial<Prisma.MembershipApplicationUncheckedCreateInput> = {}) {
  count += 1
  return db.membershipApplication.create({
    data: {
      profileCode: publicCode(),
      recruitmentRoundId: roundId,
      applicantName: `Ứng viên Số${count}`,
      applicantEmail: `pv-${count}-${tag}@test.local`,
      studentId: `P${count}-${tag}`,
      desiredDepartmentId: deptA,
      ...data,
    },
  })
}

// Mỗi lần gọi là một ngày khác, để các test không vô tình trùng giờ nhau.
let day = 0
const nextStart = () => {
  day += 1
  return new Date(Math.ceil(Date.now() / HOUR) * HOUR + day * 24 * HOUR)
}
const item = (application: { id: string; updatedAt: Date }, startAt: Date) => ({ applicationId: application.id, updatedAt: application.updatedAt.toISOString(), startAt: startAt.toISOString() })
const plan = (items: object[], extra: object = {}) => ({ items, durationMinutes: 30, mode: 'IN_PERSON', location: `Phòng ${randomUUID().slice(0, 6)}`, interviewerIds: [users.managerA.id], ...extra })

/** Ca đã có trong database, mặc định vừa diễn ra. */
async function meet({ who = ['managerA', 'board'], startAt = new Date(Date.now() - HOUR), ...data }: { who?: Who[]; startAt?: Date } & Partial<Prisma.InterviewUncheckedCreateInput> = {}, application: Partial<Prisma.MembershipApplicationUncheckedCreateInput> = {}) {
  const { id } = await apply({ status: 'INTERVIEW', ...application })
  return db.interview.create({
    data: {
      applicationId: id,
      startAt,
      endAt: new Date(startAt.getTime() + 30 * MINUTE),
      mode: 'IN_PERSON',
      location: `Phòng ${randomUUID().slice(0, 6)}`,
      createdById: users.board.id,
      assessments: { create: who.map((name) => ({ interviewerId: users[name].id })) },
      ...data,
    },
  })
}
const emails = (interviewId: string) => db.notificationDelivery.count({ where: { type: 'APPLICATION_INTERVIEW', refType: 'INTERVIEW', refId: interviewId } })
type View = { id: string; application: { id: string }; clash: { with: string[]; people: string[]; place: boolean; freeAt: string } | null; assessments: Record<string, unknown>[]; message: string | null }
const listed = async (who: Who) => (await call(who, 'GET', path())).json().items as View[]

beforeAll(async () => {
  await app.ready()
  const startsAt = new Date(Date.now() - 24 * HOUR)
  deptA = (await db.department.create({ data: { name: `Ban A ${tag}`, code: `pa-${tag}` } })).id
  deptB = (await db.department.create({ data: { name: `Ban B ${tag}`, code: `pb-${tag}` } })).id

  const grants = {
    board: { role: 'BOARD' },
    chair: { role: 'BOARD' },
    managerA: { role: 'DEPARTMENT_MANAGER', departmentId: deptA },
    managerB: { role: 'DEPARTMENT_MANAGER', departmentId: deptB },
    member: null,
  } as const
  for (const [name, grant] of Object.entries(grants)) {
    const user = await db.user.create({
      data: {
        username: `pv-${name.toLowerCase()}-${tag}`,
        email: `pv-${name.toLowerCase()}-${tag}@test.local`,
        fullName: `Người ${name}`,
        passwordHash: 'dummy',
        status: 'ACTIVE',
        mustChangePassword: false,
        ...(grant ? { roles: { create: { ...grant, status: 'ACTIVE' as const, startsAt, reason: 'test' } } } : {}),
      },
    })
    const { token } = await createSession(user.id, { ipAddress: '127.0.0.1', userAgent: 'test' })
    users[name as Who] = { id: user.id, token: name === 'board' || name === 'chair' ? await passTwoFactor(token) : token }
  }
  roundId = (
    await db.recruitmentRound.create({
      data: {
        title: `Đợt phỏng vấn ${tag}`,
        slug: `phong-van-${tag}`,
        description: 'Đợt để thử',
        status: 'OPEN',
        opensAt: startsAt,
        closesAt: new Date(Date.now() + 48 * HOUR),
        interviewQuestions: [{ id: 'pv-1', label: 'Bạn muốn học gì?' }],
        createdById: users.board.id,
        departments: { connect: [{ id: deptA }, { id: deptB }] },
      },
    })
  ).id
})

afterAll(async () => {
  const userIds = Object.values(users).map((user) => user.id)
  const applications = await db.membershipApplication.findMany({ where: { recruitmentRoundId: roundId }, select: { id: true, interviews: { select: { id: true } } } })
  const ids = applications.flatMap(({ id, interviews }) => [id, ...interviews.map((row) => row.id)])
  await db.auditLog.deleteMany({ where: { OR: [{ targetId: { in: ids } }, { actorId: { in: userIds } }] } })
  await db.notificationDelivery.deleteMany({ where: { refId: { in: ids } } })
  await db.membershipApplication.deleteMany({ where: { recruitmentRoundId: roundId } })
  await db.recruitmentRound.delete({ where: { id: roundId } })
  await db.session.deleteMany({ where: { userId: { in: userIds } } })
  await db.userRole.deleteMany({ where: { userId: { in: userIds } } })
  await db.user.deleteMany({ where: { id: { in: userIds } } })
  await db.department.deleteMany({ where: { id: { in: [deptA, deptB] } } })
  await app.close()
})

describe('Hẹn phỏng vấn', () => {
  it('hẹn hai bạn một lần: đủ lịch sử, mỗi bạn một email, trả sẵn tin để nhắn', async () => {
    const fresh = await apply()
    const reviewing = await apply({ status: 'REVIEWING', phoneNumber: '0900000188' })
    const startAt = nextStart()
    const response = await call('managerA', 'POST', path(), plan([item(fresh, startAt), item(reviewing, new Date(startAt.getTime() + 30 * MINUTE))], { location: 'Phòng 503', inviteText: 'Chào {Tên}, hẹn bạn {Giờ hẹn} ở {Địa điểm hoặc link}, cùng {Người phỏng vấn}.' }))
    expect(response.statusCode).toBe(201)
    const { items } = response.json() as { items: (View & { invitedAt: string | null; endAt: string })[] }
    expect(items).toHaveLength(2)
    expect(items[0]).toMatchObject({ application: { id: fresh.id }, invitedAt: null, clash: null, endAt: new Date(startAt.getTime() + 30 * MINUTE).toISOString() })
    expect(items[0]!.message).toMatch(/^Chào Số\d+, hẹn bạn \d\d:00 .+ ở Phòng 503, cùng Người managerA\.$/)
    // Email cùng lời với tin Zalo.
    expect((await templateFor('APPLICATION_INTERVIEW')!(items[0]!.id))?.zalo).toBe(items[0]!.message)

    const steps = async (applicationId: string) => (await db.applicationStatusHistory.findMany({ where: { applicationId }, orderBy: { changedAt: 'asc' } })).map(({ toStatus }) => toStatus)
    expect(await steps(fresh.id)).toEqual(['REVIEWING', 'INTERVIEW'])
    expect(await steps(reviewing.id)).toEqual(['INTERVIEW'])
    for (const { id } of items) expect(await emails(id)).toBe(1)
    expect(await db.auditLog.count({ where: { action: 'interview.schedule', targetId: fresh.id } })).toBe(1)

    // Bấm lần hai với cùng dữ liệu cũ thì không thành lịch thứ hai.
    expect((await call('managerA', 'POST', path(), plan([item(fresh, nextStart())]))).statusCode).toBe(409)
    expect(await db.interview.count({ where: { applicationId: fresh.id } })).toBe(1)
  })

  it('ngoài phạm vi trả 404, chưa đăng nhập 401, thành viên 403, và không bạn nào được hẹn dở dang', async () => {
    const inA = await apply()
    const inB = await apply({ desiredDepartmentId: deptB })
    const body = plan([item(inA, nextStart()), item(inB, nextStart())])
    expect((await call('managerA', 'POST', path(), body)).statusCode).toBe(404)
    expect((await call(null, 'POST', path(), body)).statusCode).toBe(401)
    expect((await call('member', 'POST', path(), body)).statusCode).toBe(403)
    expect(await db.interview.count({ where: { applicationId: { in: [inA.id, inB.id] } } })).toBe(0)
  })

  it('đơn đã có kết quả hoặc đã rút thì 409', async () => {
    for (const data of [{ status: 'REJECTED' }, { status: 'WITHDRAWN' }, { status: 'INTERVIEW', decision: 'ACCEPT' }] as const) {
      const application = await apply(data)
      expect((await call('board', 'POST', path(), plan([item(application, nextStart())]))).statusCode).toBe(409)
      expect(await db.interview.count({ where: { applicationId: application.id } })).toBe(0)
    }
  })

  it('người phỏng vấn phải xem được đơn: trưởng ban khác và thành viên thì không', async () => {
    const application = await apply()
    const tryWith = async (...who: Who[]) => call('board', 'POST', path(), plan([item(application, nextStart())], { interviewerIds: who.map((name) => users[name].id) }))
    for (const who of ['managerB', 'member'] as const) {
      const response = await tryWith(who)
      expect(response.statusCode).toBe(422)
      expect(response.json().issues[0].path).toEqual(['interviewerIds'])
    }
    expect((await tryWith('managerA', 'chair', 'board')).statusCode).toBe(201)

    const { items, invite, place } = (await call('managerA', 'GET', `/admin/recruitment/${roundId}/interviewers`)).json()
    const found = (who: Who) => items.find(({ id }: { id: string }) => id === users[who].id)
    expect(found('managerA')).toMatchObject({ wholeRound: false, departmentIds: [deptA] })
    expect(found('chair')).toMatchObject({ wholeRound: true })
    expect(found('member')).toBeUndefined()
    expect(found('board')).not.toHaveProperty('email')
    expect(invite.body).toContain('{Giờ hẹn}')
    expect(Object.keys(place).sort()).toEqual(['location', 'mode', 'onlineUrl'])
    expect((await call('board', 'GET', '/admin/recruitment/khong-co/interviewers')).statusCode).toBe(404)
    expect((await call('member', 'GET', `/admin/recruitment/${roundId}/interviewers`)).statusCode).toBe(403)
  })

  it('dữ liệu thiếu hoặc sai trả 422 đúng ô', async () => {
    const application = await apply()
    const bad = async (extra: object, startAt = nextStart()) => {
      const response = await call('board', 'POST', path(), plan([item(application, startAt)], extra))
      expect(response.statusCode).toBe(422)
      return response.json().issues[0].path[0]
    }
    expect(await bad({ mode: 'ONLINE' })).toBe('onlineUrl')
    expect(await bad({ mode: 'ONLINE', onlineUrl: 'javascript:alert(1)' })).toBe('onlineUrl')
    expect(await bad({ location: ' ' })).toBe('location')
    expect(await bad({ interviewerIds: [] })).toBe('interviewerIds')
    expect(await bad({ inviteText: 'Chào {Biệt danh}' })).toBe('inviteText')
    expect(await bad({}, new Date(Date.now() - HOUR))).toBe('items')
  })
})

describe('Trùng giờ, trùng phòng', () => {
  it('trùng người phỏng vấn thì hỏi lại; vẫn muốn lưu thì lịch báo trùng kèm giờ rảnh kế tiếp', async () => {
    const startAt = nextStart()
    const first = await apply()
    const second = await apply()
    const [{ id: firstId }] = (await call('board', 'POST', path(), plan([item(first, startAt)]))).json().items
    const later = new Date(startAt.getTime() + 15 * MINUTE)
    const asked = await call('board', 'POST', path(), plan([item(second, later)]))
    expect(asked.statusCode).toBe(409)
    expect(asked.json().overlap).toEqual([expect.stringContaining('Người managerA đã có ca khác lúc')])
    expect(await db.interview.count({ where: { applicationId: second.id } })).toBe(0)

    const forced = await call('board', 'POST', path(), plan([item(second, later)], { allowOverlap: true }))
    expect(forced.statusCode).toBe(201)
    const secondId = forced.json().items[0].id
    const items = await listed('board')
    expect(items.find(({ id }) => id === secondId)!.clash).toEqual({ with: [firstId], people: ['Người managerA'], place: false, freeAt: new Date(startAt.getTime() + 30 * MINUTE).toISOString() })
    expect(items.find(({ id }) => id === firstId)!.clash).toMatchObject({ with: [secondId], freeAt: new Date(later.getTime() + 30 * MINUTE).toISOString() })
  })

  it('trùng phòng dù khác người, và ngay giữa các bạn trong cùng một lần hẹn', async () => {
    const startAt = nextStart()
    const room = `Phòng ${tag}`
    const [first, second, third] = [await apply(), await apply(), await apply()]
    const both = await call('board', 'POST', path(), plan([item(first, startAt), item(second, startAt)], { location: room }))
    expect(both.statusCode).toBe(409)
    expect(both.json().overlap.join(' ')).toContain(room)
    expect((await call('board', 'POST', path(), plan([item(first, startAt)], { location: room }))).statusCode).toBe(201)
    const other = { location: ` ${room.toUpperCase()} `, interviewerIds: [users.board.id] }
    expect((await call('board', 'POST', path(), plan([item(third, startAt)], other))).statusCode).toBe(409)
    // Liền sát nhau thì không phải trùng.
    expect((await call('board', 'POST', path(), plan([item(third, new Date(startAt.getTime() + 30 * MINUTE))], other))).statusCode).toBe(201)
  })

  it('hai người cùng đặt một giờ một lúc thì chỉ một người được', async () => {
    const startAt = nextStart()
    const results = await Promise.all([await apply(), await apply(), await apply()].map((application) => call('board', 'POST', path(), plan([item(application, startAt)]))))
    expect(results.map(({ statusCode }) => statusCode).sort()).toEqual([201, 409, 409])
  })

  it('ca trùng ở ban khác vẫn được báo, nhưng không lộ ứng viên nào', async () => {
    const startAt = nextStart()
    const hidden = await meet({ who: ['board'], startAt }, { desiredDepartmentId: deptB })
    const mine = await meet({ who: ['managerA', 'board'], startAt })
    const items = await listed('managerA')
    expect(items.find(({ id }) => id === hidden.id)).toBeUndefined()
    expect(items.find(({ id }) => id === mine.id)!.clash).toMatchObject({ with: [], people: ['Người board'] })
  })
})

describe('Danh sách lịch', () => {
  it('chỉ có đơn trong phạm vi còn đang phỏng vấn; phiếu người khác kín tới khi lưu phiếu của mình', async () => {
    const interview = await meet()
    const decided = await meet({}, { decision: 'ACCEPT' })
    const outside = await meet({}, { desiredDepartmentId: deptB })
    await db.interviewAssessment.update({ where: { interviewId_interviewerId: { interviewId: interview.id, interviewerId: users.board.id } }, data: { recommendation: 'YES', comment: 'Nên nhận', submittedAt: new Date() } })

    const items = await listed('managerA')
    expect(items.some(({ id }) => id === decided.id || id === outside.id)).toBe(false)
    const sheet = (rows: View[]) => rows.find(({ id }) => id === interview.id)!.assessments.find(({ interviewerId }) => interviewerId === users.board.id)
    expect(sheet(items)).toMatchObject({ sealed: true, recommendation: null, comment: null })
    expect(sheet(await listed('chair'))).toMatchObject({ sealed: false, recommendation: 'YES', comment: 'Nên nhận' })

    expect((await call('managerA', 'PUT', path(`/${interview.id}/assessment`), { recommendation: 'UNSURE' })).statusCode).toBe(200)
    expect(sheet(await listed('managerA'))).toMatchObject({ sealed: false, comment: 'Nên nhận' })

    expect((await call('member', 'GET', path())).statusCode).toBe(403)
    expect((await call('board', 'GET', '/admin/recruitment/khong-co/interviews')).statusCode).toBe(404)
  })
})

describe('Đổi giờ và nhắn lại', () => {
  it('đổi giờ thì bỏ dấu đã nhắn và lời xin đổi, nhớ giờ cũ, xếp email', async () => {
    const startAt = nextStart()
    const interview = await meet({ startAt, invitedAt: new Date(), invitedById: users.board.id, rescheduleRequest: 'Xin 18:30' })
    const moved = new Date(startAt.getTime() + 2 * HOUR)
    const response = await call('managerA', 'PATCH', path(`/${interview.id}`), { startAt: moved.toISOString(), reason: 'Bạn ấy có lớp', updatedAt: interview.updatedAt.toISOString() })
    expect(response.statusCode).toBe(200)
    expect(response.json()).toMatchObject({ startAt: moved.toISOString(), endAt: new Date(moved.getTime() + 30 * MINUTE).toISOString(), previousStartAt: startAt.toISOString(), invitedAt: null, rescheduleRequest: null })
    expect(await emails(interview.id)).toBe(1)
    // Thư và tin Zalo nói rõ là đổi giờ, không phải một lời mời nữa.
    const mail = await templateFor('APPLICATION_INTERVIEW')!(interview.id)
    expect(mail).toMatchObject({ subject: '[APC] Đổi giờ phỏng vấn của bạn', zalo: expect.stringMatching(/^Tụi mình đổi giờ hẹn phỏng vấn của bạn từ .+ sang .+ nhé\./) })
    expect(response.json().message).toBe(mail!.zalo)

    // Bản cũ thì 409; đổi tiếp lần nữa khi thư trước còn chờ thì vẫn chỉ một thư, và vẫn nhớ giờ đầu tiên.
    const again = { startAt: new Date(startAt.getTime() + 4 * HOUR).toISOString(), updatedAt: interview.updatedAt.toISOString() }
    expect((await call('managerA', 'PATCH', path(`/${interview.id}`), again)).statusCode).toBe(409)
    expect((await call('managerA', 'PATCH', path(`/${interview.id}`), { ...again, updatedAt: response.json().updatedAt })).json()).toMatchObject({ previousStartAt: startAt.toISOString() })
    expect(await emails(interview.id)).toBe(1)
  })

  it('đã nhắn: đúng giờ trong tin thì ghi, giờ vừa đổi thì 409; trưởng ban khác nhận 404', async () => {
    const startAt = nextStart()
    const interview = await meet({ startAt })
    const url = path(`/${interview.id}/invited`)
    expect((await call('managerB', 'POST', url, { startAt: startAt.toISOString() })).statusCode).toBe(404)
    expect((await call('managerA', 'POST', url, { startAt: new Date(startAt.getTime() + HOUR).toISOString() })).statusCode).toBe(409)
    expect((await call('managerA', 'POST', url, { startAt: startAt.toISOString() })).json()).toMatchObject({ invitedAt: expect.any(String) })
    expect(await db.interview.findUnique({ where: { id: interview.id }, select: { invitedById: true } })).toEqual({ invitedById: users.managerA.id })
    expect((await call('managerB', 'PATCH', path(`/${interview.id}`), { startAt: nextStart().toISOString(), updatedAt: interview.updatedAt.toISOString() })).statusCode).toBe(404)
  })

  it('không tới: chỉ sau giờ hẹn, rồi hẹn lại được ca mới', async () => {
    const early = await meet({ startAt: nextStart() })
    expect((await call('managerA', 'POST', path(`/${early.id}/no-show`), { updatedAt: early.updatedAt.toISOString() })).statusCode).toBe(409)

    const late = await meet()
    const body = { updatedAt: late.updatedAt.toISOString() }
    expect((await call('managerB', 'POST', path(`/${late.id}/no-show`), body)).statusCode).toBe(404)
    expect((await call('managerA', 'POST', path(`/${late.id}/no-show`), body)).json()).toEqual({ id: late.id, status: 'NO_SHOW' })
    expect((await call('managerA', 'POST', path(`/${late.id}/no-show`), body)).statusCode).toBe(409)
    const application = await db.membershipApplication.findUniqueOrThrow({ where: { id: late.applicationId } })
    expect((await call('managerA', 'POST', path(), plan([item(application, nextStart())]))).statusCode).toBe(201)
  })
})

describe('Phiếu phỏng vấn', () => {
  it('lưu phiếu của mình, sửa lại được, và lịch khóa lại', async () => {
    const interview = await meet()
    const url = path(`/${interview.id}/assessment`)
    const saved = await call('managerA', 'PUT', url, { answers: { 'pv-1': ' Học web ' }, recommendation: 'YES', comment: 'Vui vẻ' })
    expect(saved.statusCode).toBe(200)
    const read = () => db.interviewAssessment.findUniqueOrThrow({ where: { interviewId_interviewerId: { interviewId: interview.id, interviewerId: users.managerA.id } } })
    const first = await read()
    expect(first).toMatchObject({ answers: { 'pv-1': 'Học web' }, recommendation: 'YES', comment: 'Vui vẻ' })
    expect((await call('managerA', 'PUT', url, { recommendation: 'NO' })).statusCode).toBe(200)
    expect(await read()).toMatchObject({ recommendation: 'NO', comment: null, submittedAt: first.submittedAt })

    // Nhật ký chỉ ghi có lưu phiếu, không chép nội dung.
    const logs = await db.auditLog.findMany({ where: { action: 'interview.assess', targetId: interview.applicationId } })
    expect(logs).toHaveLength(2)
    expect(JSON.stringify(logs)).not.toContain('Vui vẻ')

    const stale = { updatedAt: interview.updatedAt.toISOString() }
    expect((await call('board', 'POST', path(`/${interview.id}/no-show`), stale)).statusCode).toBe(409)
    expect((await call('board', 'PATCH', path(`/${interview.id}`), { ...stale, startAt: nextStart().toISOString() })).statusCode).toBe(409)
  })

  it('phải chọn một mức, câu hỏi phải có trong phiếu', async () => {
    const interview = await meet()
    const url = path(`/${interview.id}/assessment`)
    expect((await call('managerA', 'PUT', url, { comment: 'Chưa chọn' })).json().issues[0].path).toEqual(['recommendation'])
    expect((await call('managerA', 'PUT', url, { recommendation: 'YES', answers: { la: 'x' } })).statusCode).toBe(422)
  })

  it('không có tên phỏng vấn thì 403, ngoài phạm vi 404, mất vai trưởng ban thì không ghi được nữa', async () => {
    const interview = await meet({ who: ['managerA'] })
    const body = { recommendation: 'YES' }
    expect((await call('board', 'PUT', path(`/${interview.id}/assessment`), body)).statusCode).toBe(403)
    expect((await call('managerB', 'PUT', path(`/${interview.id}/assessment`), body)).statusCode).toBe(404)

    const other = await meet({ who: ['managerB'] }, { desiredDepartmentId: deptB })
    await db.userRole.updateMany({ where: { userId: users.managerB.id }, data: { departmentId: deptA } })
    expect((await call('managerB', 'PUT', path(`/${other.id}/assessment`), body)).statusCode).toBe(404)
    await db.userRole.updateMany({ where: { userId: users.managerB.id }, data: { departmentId: deptB } })
  })

  it('đơn đã chốt hoặc ca không tới thì 409', async () => {
    const decided = await meet({}, { decision: 'REJECT' })
    const missed = await meet({ status: 'NO_SHOW' })
    for (const { id } of [decided, missed]) expect((await call('managerA', 'PUT', path(`/${id}/assessment`), { recommendation: 'YES' })).statusCode).toBe(409)
  })
})
