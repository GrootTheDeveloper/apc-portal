import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { passTwoFactor } from '../../../test/twoFactor.js'
import { buildApp } from '../../app.js'
import { loadConfig } from '../../config.js'
import { db } from '../../db/client.js'
import type { Prisma } from '../../db/generated/client.js'
import { schoolYearOf } from '../../lib/clubYear.js'
import { publicCode } from '../../lib/ids.js'
import { createSession, SESSION_COOKIE } from '../auth/session.js'
import { createMemoryStorage } from '../files/storage.js'

const config = loadConfig({ NODE_ENV: 'test' })
const app = buildApp(config, createMemoryStorage())
const tag = randomUUID().slice(0, 8)
const HOUR = 3_600_000

let roundId: string
let deptA: string
let deptB: string
/** ban Nhân sự có sẵn trong database thì dùng lại, không xóa */
let people: { id: string; created: boolean }
const users: Record<'board' | 'managerA' | 'peopleHead' | 'member', { id: string; token: string }> = {} as never

const call = (who: keyof typeof users | null, method: 'GET' | 'POST' | 'PATCH', url: string, payload?: object) =>
  app.inject({ method, url, headers: { origin: config.WEB_URL }, ...(who ? { cookies: { [SESSION_COOKIE]: users[who].token } } : {}), ...(payload ? { payload } : {}) })
const search = (who: keyof typeof users | null, body: object = {}) => call(who, 'POST', `/admin/recruitment/${roundId}/applications/search`, body)
const path = (id: string, rest = '') => `/admin/recruitment/${roundId}/applications/${id}${rest}`

let count = 0
async function apply(data: Partial<Prisma.MembershipApplicationUncheckedCreateInput> = {}) {
  count += 1
  return db.membershipApplication.create({
    data: {
      profileCode: publicCode(),
      recruitmentRoundId: roundId,
      applicantName: `Ứng viên ${count} ${tag}`,
      applicantEmail: `don-${count}-${tag}@test.local`,
      studentId: `X${count}-${tag}`,
      desiredDepartmentId: deptA,
      ...data,
    },
  })
}
const csv = async (who: keyof typeof users, body: object) => {
  const created = await call(who, 'POST', path('export'), body)
  expect(created.statusCode).toBe(200)
  return (await call(who, 'GET', `/portal/exports/${created.json().id}/download`)).body
}
async function move(who: keyof typeof users, id: string, status: string, extra: object = {}) {
  const { updatedAt } = await db.membershipApplication.findUniqueOrThrow({ where: { id }, select: { updatedAt: true } })
  return call(who, 'POST', path(id, '/status'), { status, updatedAt: updatedAt.toISOString(), ...extra })
}
const row = (body: { items: { id: string }[] }, id: string) => body.items.find((item) => item.id === id) as Record<string, never> | undefined

beforeAll(async () => {
  await app.ready()
  const startsAt = new Date(Date.now() - 24 * HOUR)
  deptA = (await db.department.create({ data: { name: `Ban A ${tag}`, code: `xa-${tag}` } })).id
  deptB = (await db.department.create({ data: { name: `Ban B ${tag}`, code: `xb-${tag}` } })).id
  const existing = await db.department.findUnique({ where: { code: 'nhan-su' } })
  // Tệp test khác chạy song song có thể vừa tạo đúng ban này.
  const created = existing ? null : await db.department.create({ data: { name: `Nhân sự ${tag}`, code: 'nhan-su' } }).catch(() => null)
  people = { id: (created ?? (await db.department.findUniqueOrThrow({ where: { code: 'nhan-su' } }))).id, created: !!created }

  const grants = { board: { role: 'BOARD' }, managerA: { role: 'DEPARTMENT_MANAGER', departmentId: deptA }, peopleHead: { role: 'DEPARTMENT_MANAGER', departmentId: people.id }, member: null } as const
  for (const [name, grant] of Object.entries(grants)) {
    const user = await db.user.create({
      data: {
        username: `${name.toLowerCase()}-${tag}`,
        email: `${name.toLowerCase()}-${tag}@test.local`,
        fullName: `Người ${name}`,
        passwordHash: 'dummy',
        status: 'ACTIVE',
        mustChangePassword: false,
        ...(grant ? { roles: { create: { ...grant, status: 'ACTIVE' as const, startsAt, reason: 'test' } } } : {}),
      },
    })
    const { token } = await createSession(user.id, { ipAddress: '127.0.0.1', userAgent: 'test' })
    users[name as keyof typeof users] = { id: user.id, token: name === 'board' ? await passTwoFactor(token) : token }
  }

  const round = await db.recruitmentRound.create({
    data: {
      title: `Đợt xét đơn ${tag}`,
      slug: `xet-don-${tag}`,
      description: 'Đợt để thử',
      status: 'OPEN',
      opensAt: startsAt,
      closesAt: new Date(Date.now() + 48 * HOUR),
      interviewQuestions: [{ id: 'pv-1', label: 'Bạn muốn học gì?' }],
      createdById: users.board.id,
      departments: { connect: [{ id: deptA }, { id: deptB }] },
    },
  })
  roundId = round.id
})

afterAll(async () => {
  const userIds = Object.values(users).map((user) => user.id)
  const ids = (await db.membershipApplication.findMany({ where: { recruitmentRoundId: roundId }, select: { id: true } })).map(({ id }) => id)
  await db.auditLog.deleteMany({ where: { OR: [{ targetId: { in: ids } }, { actorId: { in: userIds } }] } })
  await db.exportFile.deleteMany({ where: { createdById: { in: userIds } } })
  await db.notificationDelivery.deleteMany({ where: { recipient: { endsWith: `-${tag}@test.local` } } })
  await db.membershipApplication.deleteMany({ where: { recruitmentRoundId: roundId } })
  await db.recruitmentRound.delete({ where: { id: roundId } })
  await db.session.deleteMany({ where: { userId: { in: userIds } } })
  await db.userRole.deleteMany({ where: { userId: { in: userIds } } })
  await db.user.deleteMany({ where: { id: { in: userIds } } })
  await db.department.deleteMany({ where: { id: { in: [deptA, deptB, ...(people.created ? [people.id] : [])] } } })
  await app.close()
})

describe('Phạm vi xem đơn', () => {
  it('Ban Chủ nhiệm và trưởng ban Nhân sự thấy cả đợt, trưởng ban khác chỉ thấy đơn vào ban mình', async () => {
    const inA = await apply()
    const inB = await apply({ desiredDepartmentId: deptB })
    const undecided = await apply({ desiredDepartmentId: null })

    for (const who of ['board', 'peopleHead'] as const) {
      const body = (await search(who)).json()
      expect(body.wholeRound).toBe(true)
      for (const { id } of [inA, inB, undecided]) expect(row(body, id)).toBeDefined()
      expect((await call(who, 'GET', path(undecided.id))).statusCode).toBe(200)
    }
    const mine = (await search('managerA')).json()
    expect(mine.wholeRound).toBe(false)
    expect(row(mine, inA.id)).toBeDefined()
    expect(row(mine, inB.id)).toBeUndefined()
    expect(row(mine, undecided.id)).toBeUndefined()

    // Lọc sang ban khác không mở rộng được phạm vi, và 404 giống hệt đơn không tồn tại.
    expect((await search('managerA', { departmentId: deptB })).json().total).toBe(0)
    const other = await call('managerA', 'GET', path(inB.id))
    const missing = await call('managerA', 'GET', path('khong-co'))
    expect(other.statusCode).toBe(404)
    expect(other.json()).toEqual(missing.json())
    expect((await move('managerA', undecided.id, 'REVIEWING')).statusCode).toBe(404)

    expect((await search(null)).statusCode).toBe(401)
    expect((await search('member')).statusCode).toBe(403)
  })

  it('trưởng ban Nhân sự mở và hẹn đơn của mọi ban, nhưng không chốt được kết quả', async () => {
    const { id } = await apply({ desiredDepartmentId: deptB })
    expect((await move('peopleHead', id, 'REVIEWING')).statusCode).toBe(200)
    expect((await move('peopleHead', id, 'WAITLISTED')).statusCode).toBe(403)
    expect((await move('peopleHead', id, 'INTERVIEW')).statusCode).toBe(200)
    expect(await db.membershipApplication.findUnique({ where: { id }, select: { status: true, decision: true } })).toEqual({ status: 'INTERVIEW', decision: null })
  })

  it('trưởng ban Nhân sự phỏng vấn được bạn vào ban khác', async () => {
    const application = await apply({ desiredDepartmentId: deptB })
    const url = `/admin/recruitment/${roundId}/interview`
    const { items } = (await call('peopleHead', 'GET', `${url}ers`)).json()
    expect(items.find((item: { id: string }) => item.id === users.peopleHead.id)).toMatchObject({ wholeRound: true })
    const plan = { items: [{ applicationId: application.id, updatedAt: application.updatedAt.toISOString(), startAt: new Date(Date.now() + 100 * HOUR).toISOString() }], durationMinutes: 30, mode: 'IN_PERSON', location: `Phòng ${tag}` }
    expect((await call('peopleHead', 'POST', `${url}s`, { ...plan, interviewerIds: [users.managerA.id] })).statusCode).toBe(422)
    expect((await call('peopleHead', 'POST', `${url}s`, { ...plan, interviewerIds: [users.peopleHead.id] })).statusCode).toBe(201)
  })

  it('không trả mã hồ sơ (có mã kèm email là rút đơn, trả lời thay ứng viên được) và tên đăng nhập', async () => {
    const { id, profileCode } = await apply({ status: 'ACCEPTED', convertedUserId: users.member.id })
    for (const who of ['managerA', 'peopleHead', 'board'] as const) {
      const [list, detail] = [await search(who, { pageSize: 200 }), await call(who, 'GET', path(id))]
      expect(row(list.json(), id)).toBeDefined()
      for (const response of [list, detail]) expect(response.body).not.toContain(profileCode)
      expect(detail.json().convertedUser).toEqual({ id: users.member.id, fullName: 'Người member' })
    }
  })

  it('danh sách đợt lọc theo năm học, và chỉ đếm đơn trong phạm vi', async () => {
    const year = schoolYearOf(new Date(Date.now() - 24 * HOUR))
    const find = async (who: 'board' | 'managerA', at: number) =>
      (await call(who, 'GET', `/admin/recruitment?year=${at}&pageSize=100`)).json().items.find((item: { id: string }) => item.id === roundId)
    expect((await find('board', year))._count.applications).toBeGreaterThan((await find('managerA', year))._count.applications)
    expect(await find('board', year - 1)).toBeUndefined()
    expect((await call('board', 'GET', '/admin/recruitment?year=nam-nay')).statusCode).toBe(422)
    expect((await call('member', 'GET', `/admin/recruitment?year=${year}`)).statusCode).toBe(403)
  })
})

describe('Danh sách cho bảng xét đơn', () => {
  it('kèm số Zalo, người đã mở đơn, lịch hẹn mới nhất; không kèm ghi chú và câu trả lời', async () => {
    const { id } = await apply({ phoneNumber: '0900000188', internalNote: 'Nên gặp', answers: { a: 'b' } })
    await move('managerA', id, 'REVIEWING')
    await move('managerA', id, 'INTERVIEW')
    const startAt = new Date(Date.now() + 30 * HOUR)
    const slot = (start: Date) => ({ applicationId: id, startAt: start, endAt: new Date(start.getTime() + HOUR / 2), mode: 'IN_PERSON' as const, createdById: users.board.id })
    await db.interview.create({ data: { ...slot(new Date(Date.now() - 30 * HOUR)), status: 'NO_SHOW' } })
    await db.interview.create({ data: slot(startAt) })
    // Lịch đã hủy muộn hơn không che mất giờ đang hẹn.
    await db.interview.create({ data: { ...slot(new Date(Date.now() + 60 * HOUR)), status: 'CANCELLED' } })

    const item = row((await search('managerA', { pageSize: 200 })).json(), id)!
    expect(item).toMatchObject({ phoneNumber: '0900000188', status: 'INTERVIEW', decision: null, openedBy: { id: users.managerA.id, fullName: 'Người managerA' }, interview: { startAt: startAt.toISOString(), status: 'SCHEDULED' } })
    for (const key of ['internalNote', 'answers', 'idempotencyKey', 'statusHistories']) expect(item).not.toHaveProperty(key)
    expect((await call('managerA', 'GET', path(id))).json().interviews.map(({ status }: { status: string }) => status)).toEqual(['SCHEDULED', 'NO_SHOW'])
    expect((await search('managerA', { pageSize: 201 })).statusCode).toBe(422)
  })

  it('phiếu kín: chưa lưu phiếu của mình thì cả danh sách lẫn chi tiết đều không lộ phiếu người khác', async () => {
    const { id } = await apply({ status: 'INTERVIEW' })
    const startAt = new Date(Date.now() - HOUR)
    const interview = await db.interview.create({
      data: {
        applicationId: id,
        startAt,
        endAt: new Date(),
        mode: 'IN_PERSON',
        createdById: users.board.id,
        assessments: { create: [{ interviewerId: users.managerA.id }, { interviewerId: users.board.id, recommendation: 'YES', comment: 'Nên nhận', answers: { 'pv-1': 'Web' }, submittedAt: new Date() }] },
      },
    })
    const sheets = async (who: 'board' | 'managerA' | 'peopleHead') => {
      const detail = (await call(who, 'GET', path(id))).json()
      const listed = row((await search(who, { pageSize: 200 })).json(), id)! as unknown as { interview: { assessments: object[] } }
      const of = (list: object[]) => list.find((sheet) => (sheet as { interviewerId: string }).interviewerId === users.board.id)
      return [of(detail.interviews[0].assessments), of(listed.interview.assessments)]
    }
    for (const sheet of await sheets('managerA')) expect(sheet).toMatchObject({ sealed: true, recommendation: null, comment: null, answers: null })
    // Người không có tên phỏng vấn thì xem được phiếu đã lưu.
    for (const sheet of await sheets('peopleHead')) expect(sheet).toMatchObject({ sealed: false, recommendation: 'YES' })

    await db.interviewAssessment.update({ where: { interviewId_interviewerId: { interviewId: interview.id, interviewerId: users.managerA.id } }, data: { recommendation: 'UNSURE', submittedAt: new Date() } })
    const [detail] = await sheets('managerA')
    expect(detail).toMatchObject({ sealed: false, recommendation: 'YES', comment: 'Nên nhận', answers: { 'pv-1': 'Web' } })
  })
})

describe('Mã hồ sơ và tệp xuất', () => {
  it('người xét đơn không thấy mã hồ sơ ở danh sách, chi tiết và CSV, vì mã đi cùng email là rút được đơn thay ứng viên', async () => {
    const { id, profileCode } = await apply()
    for (const who of ['board', 'managerA', 'peopleHead'] as const) {
      expect((await search(who, { pageSize: 200 })).body).not.toContain(profileCode)
      expect((await call(who, 'GET', path(id))).body).not.toContain(profileCode)
    }
    expect(await csv('managerA', { ids: [id] })).not.toContain(profileCode)
  })

  it('tải đúng những đơn đang hiện, và không ra ngoài phạm vi của người tải', async () => {
    const mine = await apply({ applicantName: `Đặng Quang ${tag}`, submittedAt: new Date('2026-09-10T18:30:00Z') })
    const hidden = await apply()
    const inB = await apply({ desiredDepartmentId: deptB })
    // Ứng viên tự rút đơn thì cột người xét vẫn là người đã xét gần nhất.
    await move('managerA', mine.id, 'REVIEWING')
    await db.applicationStatusHistory.create({ data: { applicationId: mine.id, fromStatus: 'REVIEWING', toStatus: 'WITHDRAWN', changedById: null, changedAt: new Date(Date.now() + HOUR) } })

    const text = await csv('managerA', { ids: [mine.id, inB.id] })
    expect(text).toContain(mine.applicantEmail)
    expect(text).toContain('Người managerA')
    expect(text).toContain('11/09/2026')
    for (const other of [hidden, inB]) expect(text).not.toContain(other.applicantEmail)
    expect((await call('member', 'POST', path('export'), { ids: [mine.id] })).statusCode).toBe(403)
  })

  it('đổi sang ban khác rồi thì tệp cả đợt đã tạo trước đó không tải lại được', async () => {
    const { id } = await apply({ desiredDepartmentId: deptB })
    const created = await call('peopleHead', 'POST', path('export'), { ids: [id] })
    const download = () => call('peopleHead', 'GET', `/portal/exports/${created.json().id}/download`)
    expect((await download()).statusCode).toBe(200)
    const role = await db.userRole.findFirstOrThrow({ where: { userId: users.peopleHead.id } })
    await db.userRole.update({ where: { id: role.id }, data: { status: 'REVOKED', revokedAt: new Date() } })
    const next = await db.userRole.create({ data: { userId: users.peopleHead.id, role: 'DEPARTMENT_MANAGER', departmentId: deptA, status: 'ACTIVE', startsAt: new Date(), reason: 'đổi ban' } })
    try {
      expect((await download()).statusCode).toBe(404)
    } finally {
      await db.userRole.delete({ where: { id: next.id } })
      await db.userRole.update({ where: { id: role.id }, data: { status: 'ACTIVE', revokedAt: null } })
    }
  })
})

describe('Chuyển trạng thái', () => {
  it('nhận bạn chưa chọn ban mà không có ban nhận thì 422, đơn giữ nguyên', async () => {
    const { id } = await apply({ status: 'INTERVIEW', desiredDepartmentId: null })
    const res = await move('board', id, 'ACCEPTED')
    expect(res.statusCode).toBe(422)
    expect(res.json().issues[0].path).toEqual(['departmentId'])
    expect(await db.membershipApplication.findUnique({ where: { id }, select: { status: true, decision: true } })).toEqual({ status: 'INTERVIEW', decision: null })
  })

  it('đơn mới hẹn phỏng vấn luôn: đi qua Đang xét, đủ hai dòng lịch sử, một email', async () => {
    const { id } = await apply()
    expect((await move('managerA', id, 'INTERVIEW')).json()).toMatchObject({ status: 'INTERVIEW', history: { fromStatus: 'REVIEWING', toStatus: 'INTERVIEW' } })
    const histories = await db.applicationStatusHistory.findMany({ where: { applicationId: id }, orderBy: { changedAt: 'asc' } })
    expect(histories.map(({ fromStatus, toStatus }) => [fromStatus, toStatus])).toEqual([['NEW', 'REVIEWING'], ['REVIEWING', 'INTERVIEW']])
    expect(await db.notificationDelivery.count({ where: { refType: 'APPLICATION', refId: id } })).toBe(1)
  })

  it('báo kết quả thì ghi cả lúc chốt lẫn lúc báo; dự bị rồi vẫn nhận được', async () => {
    const { id } = await apply({ status: 'INTERVIEW' })
    expect((await move('board', id, 'WAITLISTED')).statusCode).toBe(200)
    const read = () => db.membershipApplication.findUniqueOrThrow({ where: { id } })
    expect(await read()).toMatchObject({ status: 'WAITLISTED', decision: 'WAITLIST', decidedDepartmentId: deptA, decidedById: users.board.id, resultNotifiedAt: expect.any(Date), reviewedById: null })
    expect((await move('board', id, 'ACCEPTED')).statusCode).toBe(200)
    expect(await read()).toMatchObject({ status: 'ACCEPTED', decision: 'ACCEPT', decidedDepartmentId: deptA })

    const rejected = await apply()
    expect((await move('board', rejected.id, 'REJECTED')).statusCode).toBe(200)
    expect(await db.membershipApplication.findUnique({ where: { id: rejected.id }, select: { decision: true, decidedDepartmentId: true } })).toEqual({ decision: 'REJECT', decidedDepartmentId: null })
  })

  it('bước sai trả 409, dữ liệu không đổi', async () => {
    const fresh = await apply()
    const waiting = await apply({ status: 'WAITLISTED' })
    for (const [id, target] of [[fresh.id, 'WAITLISTED'], [fresh.id, 'ACCEPTED'], [waiting.id, 'INTERVIEW']] as const) {
      expect((await move('board', id, target)).statusCode).toBe(409)
    }
    expect(await db.applicationStatusHistory.count({ where: { applicationId: { in: [fresh.id, waiting.id] } } })).toBe(0)
  })

  it('Ban Chủ nhiệm đã chốt mà chưa báo thì không mời phỏng vấn được nữa', async () => {
    const { id } = await apply({ status: 'REVIEWING', decision: 'REJECT', decidedAt: new Date() })
    expect((await move('managerA', id, 'INTERVIEW')).statusCode).toBe(409)
    expect(await db.membershipApplication.findUnique({ where: { id }, select: { status: true } })).toEqual({ status: 'REVIEWING' })
    expect(await db.notificationDelivery.count({ where: { refId: id } })).toBe(0)
  })

  it('người sửa ghi chú lần cuối không đổi khi người khác chuyển trạng thái', async () => {
    const created = await apply()
    const saved = await call('managerA', 'PATCH', path(created.id, '/review'), { internalNote: 'Viết có đầu tư', updatedAt: created.updatedAt.toISOString() })
    expect(saved.statusCode).toBe(200)
    await move('board', created.id, 'REVIEWING')
    expect((await call('board', 'GET', path(created.id))).json()).toMatchObject({ internalNote: 'Viết có đầu tư', reviewedBy: { id: users.managerA.id } })
    expect((await call('peopleHead', 'PATCH', path(created.id, '/review'), { internalNote: 'x', updatedAt: created.updatedAt.toISOString() })).statusCode).toBe(409)
  })

  it('ghi chú tự lưu nhiều lần liền nhau chỉ để lại một dòng nhật ký, người khác sửa thì thêm dòng mới', async () => {
    const { id, updatedAt } = await apply()
    const save = async (who: keyof typeof users, internalNote: string | null, at: string) => (await call(who, 'PATCH', path(id, '/review'), { internalNote, updatedAt: at })).json().updatedAt as string
    const logs = () => db.auditLog.count({ where: { targetId: id, action: 'application.review' } })

    let at = await save('managerA', 'Viết có', updatedAt.toISOString())
    at = await save('managerA', 'Viết có đầu tư', at)
    expect(await logs()).toBe(1)
    // Chữ không đổi thì mốc cập nhật cũng giữ nguyên.
    expect(await save('managerA', 'Viết có đầu tư', at)).toBe(at)
    await save('board', 'Nên gặp', at)
    expect(await logs()).toBe(2)
  })
})
