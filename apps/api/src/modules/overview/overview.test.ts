import { randomUUID } from 'node:crypto'

import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'

import { buildApp } from '../../app.js'
import { loadConfig } from '../../config.js'
import { db } from '../../db/client.js'
import type { Prisma } from '../../db/generated/client.js'
import { schoolYearOf } from '../../lib/clubYear.js'
import type { AuthUser } from '../auth/rbac.js'

/** Trang Hôm nay: mỗi vai chỉ thấy việc của mình, trưởng ban chỉ thấy ban mình, việc xếp theo hạn. */
const tag = randomUUID().slice(0, 8)
const HOUR = 3_600_000
const DAY = 24 * HOUR
const inDays = (days: number) => new Date(Date.now() + days * DAY)

type Key = 'manager' | 'neighbour' | 'board' | 'tech' | 'member' | 'fresh'
type Task = { kind: string; count: number; dueAt: string | null; [key: string]: unknown }
const users = {} as Record<Key, AuthUser>
const dept = {} as Record<'mine' | 'other', string>
let userIds: string[] = []
let roundId = ''
let app: ReturnType<typeof buildApp>

const call = (user: Key | null) => app.inject({ method: 'GET', url: '/admin/today', headers: user ? { 'x-test-user': user } : {} })
const today = async (user: Key) => {
  const response = await call(user)
  expect(response.statusCode).toBe(200)
  return response.json()
}
const task = async (user: Key, kind: string): Promise<Task | undefined> => (await today(user)).tasks.find((item: Task) => item.kind === kind)
const count = async (user: Key, kind: string) => (await task(user, kind))?.count ?? 0

const newEvent = (title: string, startAt: Date, data: Partial<Prisma.EventUncheckedCreateInput> = {}) =>
  db.event.create({
    data: {
      title, slug: `${tag}-${randomUUID()}`, description: 'x', eventType: 'Workshop', audience: 'CLUB', departmentId: dept.mine, location: 'P.502', capacity: 40,
      createdById: users.manager.id, startAt, endAt: new Date(startAt.getTime() + HOUR), status: 'PUBLISHED', ...data,
    },
  })
const newApplication = (departmentId: string, data: Partial<Prisma.MembershipApplicationUncheckedCreateInput> = {}) => {
  const code = randomUUID()
  return db.membershipApplication.create({
    data: { recruitmentRoundId: roundId, profileCode: code, applicantName: 'Lê Hà Vy', applicantEmail: `${code}@test.local`, studentId: code.slice(0, 18), desiredDepartmentId: departmentId, ...data },
  })
}

beforeAll(async () => {
  app = buildApp(loadConfig({ NODE_ENV: 'test' }))
  app.addHook('onRequest', async (request) => {
    const key = request.headers['x-test-user'] as Key | undefined
    request.user = key && users[key] ? users[key] : null
  })
  await app.ready()
  for (const key of ['mine', 'other'] as const) dept[key] = (await db.department.create({ data: { name: `Ban ${key} ${tag}`, code: `today-${key}-${tag}` } })).id
  const roles: Record<Key, AuthUser['roles']> = {
    manager: [{ role: 'DEPARTMENT_MANAGER', departmentId: dept.mine }],
    neighbour: [{ role: 'DEPARTMENT_MANAGER', departmentId: dept.other }],
    board: [{ role: 'BOARD', departmentId: null }],
    tech: [{ role: 'TECH_ADMIN', departmentId: null }],
    member: [],
    fresh: [],
  }
  const home: Record<Key, string | null> = { manager: dept.mine, neighbour: dept.other, board: null, tech: null, member: dept.mine, fresh: dept.mine }
  for (const key of Object.keys(roles) as Key[]) {
    const user = await db.user.create({
      data: {
        username: `today-${key}-${tag}`, email: `today-${key}-${tag}@test.local`, passwordHash: 'khong-dung', fullName: `Người ${key}`, departmentId: home[key], phoneNumber: '0900000181',
        ...(key === 'fresh' ? { status: 'PENDING_ACTIVATION', joinedAt: inDays(-1) } : { status: 'ACTIVE', passwordChangedAt: new Date() }),
      },
    })
    users[key] = { id: user.id, departmentId: home[key], roles: [{ role: 'MEMBER', departmentId: home[key] }, ...roles[key]] }
  }
  userIds = Object.values(users).map((user) => user.id)
  await db.userRole.create({ data: { userId: users.manager.id, role: 'DEPARTMENT_MANAGER', departmentId: dept.mine, status: 'ACTIVE', startsAt: new Date(), reason: 'test' } })
  roundId = (
    await db.recruitmentRound.create({ data: { title: `Đợt ${tag}`, slug: `today-${tag}`, description: 'x', status: 'OPEN', opensAt: inDays(-10), closesAt: inDays(10), clubYear: schoolYearOf(new Date()), createdById: users.board.id } })
  ).id
})

afterAll(async () => {
  const mine = { in: userIds }
  await db.membershipApplication.deleteMany({ where: { recruitmentRoundId: roundId } })
  await db.recruitmentRound.delete({ where: { id: roundId } })
  await db.eventRegistration.deleteMany({ where: { userId: mine } })
  await db.event.deleteMany({ where: { createdById: mine } })
  await db.post.deleteMany({ where: { authorId: mine } })
  await db.dataRequest.deleteMany({ where: { OR: [{ requesterId: mine }, { subjectName: tag }] } })
  await db.sharedAsset.deleteMany({ where: { name: { contains: tag } } })
  await db.notificationDelivery.deleteMany({ where: { refId: tag } })
  await db.roleDecision.deleteMany({ where: { decidedById: mine } })
  await db.memberFollowUp.deleteMany({ where: { userId: mine } })
  await db.userRole.deleteMany({ where: { userId: mine } })
  await db.auditLog.deleteMany({ where: { actorId: mine } })
  await db.user.deleteMany({ where: { id: mine } })
  await db.department.deleteMany({ where: { id: { in: Object.values(dept) } } })
  await app.close()
  await db.$disconnect()
})

describe('GET /admin/today', () => {
  it('chỉ ba vai quản trị được mở', async () => {
    expect((await call(null)).statusCode).toBe(401)
    expect((await call('member')).statusCode).toBe(403)
  })

  it('sự kiện hôm nay, sự kiện kế tiếp và số chỗ; ban khác không thấy', async () => {
    // Đang diễn ra: bắt đầu một phút trước nên luôn là hôm nay hoặc chưa xong từ hôm qua.
    const live = await newEvent('Đang diễn ra', new Date(Date.now() - 60_000), { organizers: { create: { userId: users.member.id, label: 'Phụ trách', isLead: true } } })
    const next = await newEvent('Sắp tới', inDays(3), { capacity: null })
    await newEvent('Đang hoãn', inDays(2), { postponedAt: new Date() })
    await db.eventRegistration.create({ data: { eventId: live.id, userId: users.member.id, registrationCode: randomUUID() } })

    const body = await today('manager')
    expect(body.live).toMatchObject([{ id: live.id, capacity: 40, registeredCount: 1, needsSeat: true, lead: { fullName: 'Người member' } }])
    expect(body.next).toMatchObject({ id: next.id, needsSeat: false })
    expect(body.department.upcoming.map((event: { id: string }) => event.id)).toEqual([live.id, next.id])

    const other = await today('neighbour')
    expect(other).toMatchObject({ live: [], next: null, tasks: [], failed: [], department: { upcoming: [], names: [`Ban other ${tag}`] } })
    expect(other.department.people.items.map((person: { id: string }) => person.id)).toEqual([users.neighbour.id])
  })

  it('chốt điểm danh xong thì dòng việc mất; sự kiện cũ chỉ có câu số liệu thì không nhắc', async () => {
    const first = await newEvent('Chưa chốt', inDays(-6), { status: 'ENDED' })
    await newEvent('Cũng chưa chốt', inDays(-4), { status: 'ENDED' })
    await newEvent('Buổi cũ', inDays(-300), { status: 'ENDED', publicNote: '20 bạn' })
    const found = await task('manager', 'FINALIZE')
    expect(found).toMatchObject({ count: 2, first: { id: first.id } })
    expect(new Date(found!.dueAt!).getTime()).toBeLessThan(Date.now())
    expect(await count('neighbour', 'FINALIZE')).toBe(0)
    await db.event.updateMany({ where: { departmentId: dept.mine, status: 'ENDED' }, data: { attendanceFinalizedAt: new Date() } })
    expect(await task('manager', 'FINALIZE')).toBeUndefined()
  })

  it('đơn mới chỉ tính ban mình muốn vào; lịch phỏng vấn chỉ của chính mình', async () => {
    const before = await count('board', 'APPLICATIONS')
    const oldest = await newApplication(dept.mine, { submittedAt: inDays(-2) })
    await newApplication(dept.mine)
    await newApplication(dept.other)
    await newApplication(dept.mine, { status: 'REVIEWING' })
    expect(await task('manager', 'APPLICATIONS')).toMatchObject({ count: 2, dueAt: oldest.submittedAt.toISOString(), roundId, wholeRound: false })
    expect(await count('neighbour', 'APPLICATIONS')).toBe(1)
    expect(await count('board', 'APPLICATIONS')).toBe(before + 3)

    const invited = await newApplication(dept.mine, { status: 'INTERVIEW' })
    const startAt = inDays(1)
    await db.interview.create({ data: { applicationId: invited.id, startAt, endAt: new Date(startAt.getTime() + HOUR), mode: 'IN_PERSON', createdById: users.board.id, assessments: { create: { interviewerId: users.manager.id } } } })
    expect(await task('manager', 'INTERVIEWS')).toMatchObject({ count: 1, slots: [{ startAt: startAt.toISOString(), name: 'Lê Hà Vy' }] })
    expect(await task('neighbour', 'INTERVIEWS')).toBeUndefined()
  })

  it('các bạn đang chờ ở đợt tuyển: Ban Chủ nhiệm được nhắc từng bước, trưởng ban thì không', async () => {
    // Đợt mở muộn nhất nên đứng trước đợt của các tệp test khác.
    const round = await db.recruitmentRound.create({ data: { title: `Đợt chờ ${tag}`, slug: `today-cho-${tag}`, description: 'x', status: 'OPEN', opensAt: inDays(900), closesAt: inDays(910), resultsBy: inDays(912), createdById: users.board.id } })
    const add = (data: Parameters<typeof newApplication>[1]) => newApplication(dept.mine, { recruitmentRoundId: round.id, ...data })
    const meet = (applicationId: string, startAt: Date, data: { rescheduleRequest?: string } = {}) =>
      db.interview.create({ data: { applicationId, startAt, endAt: new Date(startAt.getTime() + HOUR), mode: 'IN_PERSON', createdById: users.board.id, ...data } })
    try {
      await meet((await add({ status: 'INTERVIEW' })).id, inDays(2))
      expect((await task('board', 'RESULTS'))?.roundId).not.toBe(round.id)
      await meet((await add({ status: 'INTERVIEW' })).id, inDays(2), { rescheduleRequest: 'Mình bận thi' })
      await meet((await add({ status: 'INTERVIEW' })).id, inDays(-1))
      await add({ status: 'INTERVIEW', decision: 'REJECT', decidedAt: new Date() })
      const told = { status: 'ACCEPTED', decision: 'ACCEPT', decidedAt: new Date(), resultNotifiedAt: new Date() } as const
      await add(told)
      await add({ ...told, offerReply: 'JOIN' })
      await add({ ...told, offerReply: 'JOIN', convertedUserId: users.member.id })
      expect(await task('board', 'RESULTS')).toMatchObject({ roundId: round.id, count: 4, reschedules: 1, undecided: 1, untold: 1, joined: 1, dueAt: round.resultsBy!.toISOString() })
      expect(await task('manager', 'RESULTS')).toBeUndefined()
    } finally {
      await db.membershipApplication.deleteMany({ where: { recruitmentRoundId: round.id } })
      await db.recruitmentRound.delete({ where: { id: round.id } })
    }
  })

  it('bài gửi duyệt và bản nháp: trưởng ban không bị nhắc việc đang chờ người khác', async () => {
    const post = (authorId: string) => db.post.create({ data: { title: `Bài ${tag}`, slug: `${tag}-${randomUUID()}`, summary: 'x', content: 'x', category: 'Tin CLB', authorId, departmentId: dept.mine, submittedAt: new Date() } })
    const before = await count('board', 'POSTS')
    await post(users.manager.id)
    expect(await task('manager', 'POSTS')).toBeUndefined()
    const other = await post(users.member.id)
    expect(await task('manager', 'POSTS')).toMatchObject({ count: 1, first: { id: other.id }, names: ['Người member'] })
    expect(await count('board', 'POSTS')).toBe(before + 2)

    const drafts = await count('board', 'EVENT_DRAFTS')
    const internal = await newEvent('Nháp họp ban', inDays(59), { status: 'DRAFT', audience: 'DEPARTMENT' })
    expect(await count('board', 'EVENT_DRAFTS')).toBe(drafts)
    expect(await count('manager', 'EVENT_DRAFTS')).toBe(1)
    await db.event.delete({ where: { id: internal.id } })
    const plain = await newEvent('Nháp', inDays(60), { status: 'DRAFT' })
    const requested = await newEvent('Nháp đã gửi', inDays(61), { status: 'DRAFT', publishRequestedAt: new Date() })
    expect(await task('manager', 'EVENT_DRAFTS')).toMatchObject({ count: 1, first: { id: plain.id, requested: false } })
    expect(await task('board', 'EVENT_DRAFTS')).toMatchObject({ count: drafts + 2, first: { requested: true } })
    await db.event.deleteMany({ where: { id: { in: [plain.id, requested.id] } } })
  })

  it('tờ trình: chỉ sự kiện công khai trong 30 ngày tới, nộp rồi thì thôi, bị trả thì nhắc lại', async () => {
    const event = await newEvent('Công khai', inDays(7), { audience: 'PUBLIC' })
    await newEvent('Công khai còn xa', inDays(40), { audience: 'PUBLIC' })
    expect(await task('manager', 'PROPOSALS')).toMatchObject({ count: 1, dueAt: event.startAt.toISOString(), first: { id: event.id, returned: false } })
    const paper = await db.eventPaper.create({ data: { eventId: event.id, kind: 'PROPOSAL', statusDate: new Date() } })
    expect(await task('manager', 'PROPOSALS')).toBeUndefined()
    await db.eventPaper.update({ where: { id: paper.id }, data: { status: 'RETURNED' } })
    expect(await task('manager', 'PROPOSALS')).toMatchObject({ first: { returned: true } })
  })

  it('yêu cầu dữ liệu, thư lỗi, đồ sắp hết hạn chỉ Ban Chủ nhiệm thấy; yêu cầu của chính mình không tính', async () => {
    const before = await count('board', 'DATA_REQUESTS')
    await db.dataRequest.create({ data: { requesterId: users.board.id, type: 'EXPORT', reason: 'x' } })
    expect(await count('board', 'DATA_REQUESTS')).toBe(before)
    await db.dataRequest.create({ data: { subjectName: tag, type: 'DELETION', reason: 'x', createdAt: inDays(-18) } })
    const requests = await task('board', 'DATA_REQUESTS')
    expect(requests!.count).toBe(before + 1)
    expect(new Date(requests!.dueAt!).getTime()).toBeLessThanOrEqual(inDays(2).getTime())

    const mail = await count('board', 'MAIL')
    await db.notificationDelivery.create({ data: { type: 'APPLICATION_STATUS', recipient: 'a@test.local', refType: 'APPLICATION', refId: tag, status: 'FAILED', departmentId: dept.mine } })
    // Link đặt lại mật khẩu gửi hỏng thì người dùng tự xin lại, không thành việc của Ban Chủ nhiệm.
    await db.notificationDelivery.create({ data: { type: 'PASSWORD_LINK', recipient: 'a@test.local', refType: 'PASSWORD_LINK', refId: tag, status: 'FAILED' } })
    await db.sharedAsset.createMany({ data: [{ name: `Tên miền ${tag}`, expiresAt: inDays(20) }, { name: `Máy chủ ${tag}`, expiresAt: inDays(90) }] })
    expect(await count('board', 'MAIL')).toBe(mail + 2)
    for (const kind of ['DATA_REQUESTS', 'MAIL']) expect(await task('manager', kind)).toBeUndefined()
  })

  it('người kỹ thuật chỉ thấy việc kỹ thuật, và không thấy quyết định về chính mình', async () => {
    const before = await count('tech', 'DECISIONS')
    const decide = (userId: string) => db.roleDecision.create({ data: { action: 'GRANT', role: 'TECH_ADMIN', userId, reason: 'x', decidedById: users.board.id } })
    await decide(users.tech.id)
    expect(await count('tech', 'DECISIONS')).toBe(before)
    await decide(users.member.id)
    await db.user.update({ where: { id: users.neighbour.id }, data: { status: 'LOCKED' } })
    const body = await today('tech')
    expect(body).toMatchObject({ live: [], next: null, department: null })
    expect(body.tasks.map((item: Task) => item.kind).sort()).toEqual(['DECISIONS'])
    // Mở khóa là việc của Ban Chủ nhiệm (docs/02 mục 8.2).
    expect(await task('board', 'LOCKED')).toBeDefined()
    expect(await count('tech', 'DECISIONS')).toBe(before + 1)
    expect(await task('board', 'DECISIONS')).toBeUndefined()
    await db.user.update({ where: { id: users.neighbour.id }, data: { status: 'ACTIVE' } })
  })

  it('người trong ban: trưởng ban đứng đầu, bạn chưa đăng nhập lần nào thành một việc, danh sách không kèm số điện thoại', async () => {
    const { department, tasks } = await today('manager')
    expect(department.people).toMatchObject({ total: 3, items: [{ id: users.manager.id, isManager: true, isNew: false }, { id: users.fresh.id, isNew: true, neverSignedIn: true }, { id: users.member.id, neverSignedIn: false }] })
    expect(JSON.stringify(department)).not.toContain('0900000181')
    expect(tasks.find((item: Task) => item.kind === 'NEVER_SIGNED_IN')).toMatchObject({ count: 1, first: { id: users.fresh.id, phoneNumber: '0900000181' } })
  })

  it('báo bị ghi vắng nhầm: Ban Chủ nhiệm được nhắc, kể cả buổi nội bộ của ban, cho tới khi trả lời', async () => {
    const before = await count('board', 'APPEALS')
    const event = await newEvent('Buổi đã chốt', inDays(-3), { status: 'ENDED', audience: 'DEPARTMENT', attendanceFinalizedAt: inDays(-2) })
    const seat = await db.eventRegistration.create({ data: { eventId: event.id, userId: users.member.id, registrationCode: randomUUID(), attendanceStatus: 'ABSENT', appealAt: new Date(0), appealNote: 'Mình có tới' } })
    expect(await task('board', 'APPEALS')).toMatchObject({ count: before + 1, first: { id: event.id, title: 'Buổi đã chốt' }, names: expect.arrayContaining(['Người member']) })
    // Trưởng ban xem lời báo ở tab Điểm danh, quyết định là việc của Ban Chủ nhiệm.
    expect(await task('manager', 'APPEALS')).toBeUndefined()
    await db.eventRegistration.update({ where: { id: seat.id }, data: { appealResolvedAt: new Date() } })
    expect(await count('board', 'APPEALS')).toBe(before)
  })

  it('hỏi thăm: hẹn ngày xem lại chưa tới hoặc hỏi xong rồi thì không nhắc', async () => {
    const row = await db.memberFollowUp.create({ data: { userId: users.member.id, source: 'MANUAL', createdById: users.board.id, reviewAt: inDays(5) } })
    expect(await task('manager', 'FOLLOW_UPS')).toBeUndefined()
    await db.memberFollowUp.update({ where: { id: row.id }, data: { reviewAt: inDays(-1) } })
    expect(await task('manager', 'FOLLOW_UPS')).toMatchObject({ count: 1, names: ['Người member'] })
    expect(await task('neighbour', 'FOLLOW_UPS')).toBeUndefined()
    await db.memberFollowUp.update({ where: { id: row.id }, data: { closedAt: new Date() } })
    expect(await task('manager', 'FOLLOW_UPS')).toBeUndefined()
  })

  it('việc có hạn gần đứng trước, việc còn xa và việc không có hạn đứng sau', async () => {
    const { tasks } = await today('manager')
    const kinds = tasks.map((item: Task) => item.kind)
    // Đơn chờ từ hai hôm trước, phỏng vấn ngày mai, tờ trình cho sự kiện 7 ngày nữa, rồi tới việc không có hạn.
    expect(kinds).toEqual(['APPLICATIONS', 'INTERVIEWS', 'PROPOSALS', 'POSTS', 'NEVER_SIGNED_IN'])
  })

  it('một nguồn hỏng thì các việc khác vẫn hiện', async () => {
    const broken = vi.spyOn(db.post, 'findMany').mockRejectedValueOnce(new Error('hỏng'))
    const body = await today('manager')
    expect(body.failed).toEqual(['posts'])
    expect(body.tasks.length).toBeGreaterThan(0)
    broken.mockRestore()
  })

  it('đánh giá học kỳ: đếm bạn chưa được chọn mức, trừ chính mình; chốt rồi thì thôi nhắc', async () => {
    const running = await db.clubYear.findFirst({ where: { status: 'RUNNING' }, select: { startYear: true } })
    const year = running?.startYear ?? schoolYearOf(new Date())
    if (!running) await db.clubYear.create({ data: { startYear: year, status: 'RUNNING' } })
    const { semester2StartsAt, semester3StartsAt } = await db.clubYear.findUniqueOrThrow({ where: { startYear: year } })
    await db.clubYear.update({ where: { startYear: year }, data: { semester2StartsAt: null, semester3StartsAt: null } })
    const report = await db.semesterReport.findUnique({ where: { year_term: { year, term: 1 } } })
    await db.semesterReport.deleteMany({ where: { year, term: 1 } })
    try {
      await db.memberReview.create({ data: { year, term: 1, userId: users.member.id, level: 'STEADY', reviewerId: users.manager.id } })
      expect(await task('manager', 'REVIEWS')).toMatchObject({ count: 1, total: 2 })
      // Vào CLB sau khi kỳ đó kết thúc thì không có trong danh sách đánh giá, nên cũng không nhắc.
      await db.user.update({ where: { id: users.fresh.id }, data: { joinedAt: new Date(`${year + 1}-10-03T00:00:00Z`) } })
      expect(await task('manager', 'REVIEWS')).toBeUndefined()
      await db.semesterReport.create({ data: { year, term: 1, reviewsFinalizedAt: new Date() } })
      expect(await task('manager', 'REVIEWS')).toBeUndefined()
    } finally {
      await db.user.update({ where: { id: users.fresh.id }, data: { joinedAt: inDays(-1) } })
      await db.memberReview.deleteMany({ where: { userId: users.member.id } })
      await db.semesterReport.deleteMany({ where: { year, term: 1 } })
      if (report) await db.semesterReport.create({ data: report })
      if (running) await db.clubYear.update({ where: { startYear: year }, data: { semester2StartsAt, semester3StartsAt } })
      else await db.clubYear.delete({ where: { startYear: year } })
    }
  })
})
