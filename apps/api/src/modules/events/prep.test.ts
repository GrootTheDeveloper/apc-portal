import { randomUUID } from 'node:crypto'

import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { buildApp } from '../../app.js'
import { loadConfig } from '../../config.js'
import { db } from '../../db/client.js'
import type { Prisma } from '../../db/generated/client.js'
import { vnDay } from '../../lib/vnTime.js'
import type { AuthUser } from '../auth/rbac.js'
import { createMemoryStorage } from '../files/storage.js'

// Chuẩn bị và tổng kết buổi, chạy với Postgres thật; người dùng giả qua header x-test-user.
const ORIGIN = 'http://localhost:5173'
const tag = randomUUID().slice(0, 8)
const HOUR = 3_600_000
const DAY = 24 * HOUR

type UserKey = 'manager' | 'managerB' | 'board' | 'member'
type Method = 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE'
const users = {} as Record<UserKey, AuthUser>
const { storage } = createMemoryStorage()
let app: ReturnType<typeof buildApp>
let deptA = ''
let deptB = ''

const from = (ms: number) => new Date(Date.now() + ms)
const today = () => vnDay(new Date())

async function call(user: UserKey | null, method: Method, url: string, payload?: Record<string, unknown>) {
  return app.inject({ method, url: `/admin/events/${url}`, ...(payload && { payload }), headers: { origin: ORIGIN, ...(user ? { 'x-test-user': user } : {}) } })
}

async function makeEvent(data: Partial<Prisma.EventUncheckedCreateInput> = {}) {
  const startAt = (data.startAt as Date | undefined) ?? from(20 * DAY)
  return db.event.create({
    data: {
      title: `Workshop ${randomUUID().slice(0, 6)}`,
      slug: `prep-${randomUUID().slice(0, 8)}-${tag}`,
      description: 'Buổi thử.',
      eventType: `Workshop ${tag}`,
      status: 'PUBLISHED',
      audience: 'PUBLIC',
      departmentId: deptA,
      createdById: users.manager.id,
      startAt,
      endAt: new Date(startAt.getTime() + 2 * HOUR),
      ...data,
    },
  })
}

const seat = (eventId: string, data: Partial<Prisma.EventRegistrationUncheckedCreateInput> = {}) =>
  db.eventRegistration.create({ data: { eventId, registrationCode: randomUUID().slice(0, 12).toUpperCase(), attendanceStatus: 'PRESENT', ...data } })

const storeFile = async (uploadedById: string, data: Partial<Prisma.StoredFileUncheckedCreateInput> = {}) => {
  const storageKey = `files/${randomUUID()}`
  await storage.put(storageKey, Buffer.from('to trinh'), 'application/pdf')
  return db.storedFile.create({
    data: { storageKey, originalName: 'to-trinh.pdf', mimeType: 'application/pdf', size: 8, purpose: 'DOCUMENT', scanStatus: 'CLEAN', uploadedById, ...data },
  })
}

beforeAll(async () => {
  app = buildApp(loadConfig({ NODE_ENV: 'test' }), { storage })
  app.addHook('onRequest', async (request) => {
    const key = request.headers['x-test-user'] as UserKey | undefined
    request.user = key ? users[key] : null
  })
  await app.ready()
  deptA = (await db.department.create({ data: { name: `Ban A ${tag}`, code: `prep-a-${tag}` } })).id
  deptB = (await db.department.create({ data: { name: `Ban B ${tag}`, code: `prep-b-${tag}` } })).id
  const make = async (key: UserKey, departmentId: string | null, role?: 'DEPARTMENT_MANAGER' | 'BOARD') => {
    const { id } = await db.user.create({
      data: {
        username: `prep-${key}-${tag}`,
        email: `prep-${key}-${tag}@test.local`,
        passwordHash: 'khong-dung',
        fullName: `Người ${key}`,
        departmentId,
        phoneNumber: '0900000001',
        studentId: `${key}-${tag}`,
        mustChangePassword: false,
        memberStatus: 'ACTIVE',
        status: 'ACTIVE',
      },
    })
    users[key] = { id, departmentId, roles: [{ role: 'MEMBER', departmentId }, ...(role ? [{ role, departmentId: role === 'BOARD' ? null : departmentId }] : [])] }
  }
  await make('manager', deptA, 'DEPARTMENT_MANAGER')
  await make('managerB', deptB, 'DEPARTMENT_MANAGER')
  await make('board', null, 'BOARD')
  await make('member', deptB)
})

afterAll(async () => {
  await app.close()
  const userIds = Object.values(users).map((user) => user.id)
  const events = await db.event.findMany({ where: { createdById: { in: userIds } }, select: { id: true } })
  const eventIds = events.map((event) => event.id)
  await db.auditLog.deleteMany({ where: { actorId: { in: userIds } } })
  await db.consentRecord.deleteMany({ where: { subjectId: { in: userIds } } })
  await db.memberNotice.deleteMany({ where: { userId: { in: userIds } } })
  await db.exportFile.deleteMany({ where: { createdById: { in: userIds } } })
  await db.certificate.deleteMany({ where: { registration: { eventId: { in: eventIds } } } })
  await db.eventRegistration.deleteMany({ where: { eventId: { in: eventIds } } })
  await db.post.deleteMany({ where: { authorId: { in: userIds } } })
  await db.event.deleteMany({ where: { id: { in: eventIds } } })
  await db.storedFile.deleteMany({ where: { uploadedById: { in: userIds } } })
  await db.user.deleteMany({ where: { id: { in: userIds } } })
  await db.department.deleteMany({ where: { id: { in: [deptA, deptB] } } })
})

describe('quyền của mọi route chuẩn bị và tổng kết', () => {
  it('chưa đăng nhập 401, thành viên 403, quản lý ban khác 404 như buổi không tồn tại', async () => {
    const event = await makeEvent()
    const routes: [Method, string][] = [
      ['GET', 'prep'], ['GET', 'prep/people'], ['POST', 'tasks'], ['POST', 'tasks/from-template'], ['PATCH', 'tasks/x'], ['PUT', 'organizers/x'], ['DELETE', 'organizers/x'],
      ['PUT', 'papers/PLAN'], ['GET', 'papers/PLAN/file'], ['GET', 'summary'], ['PATCH', 'wrap-up'], ['POST', 'recap'], ['POST', 'summary/export'],
    ]
    for (const [method, path] of routes) {
      const body = method === 'GET' || method === 'DELETE' ? undefined : {}
      expect((await call(null, method, `${event.id}/${path}`, body)).statusCode, path).toBe(401)
      expect((await call('member', method, `${event.id}/${path}`, body)).statusCode, path).toBe(403)
      const outside = await call('managerB', method, `${event.id}/${path}`, body)
      const missing = await call('managerB', method, `khong-co/${path}`, body)
      expect(outside.statusCode, path).toBe(404)
      expect(outside.json(), path).toEqual(missing.json())
    }
  })
})

describe('buổi nào còn sửa được', () => {
  const writes = (taskId: string): [Method, string, Record<string, unknown>?][] => [
    ['POST', 'tasks', { title: 'Việc mới', phase: 'BEFORE' }],
    ['POST', 'tasks/from-template', { template: 'WORKSHOP', keys: ['photo'] }],
    ['PATCH', `tasks/${taskId}`, { archived: true }],
    ['PUT', `organizers/${users.board.id}`, { isLead: false, label: 'Chụp ảnh' }],
    ['DELETE', `organizers/${users.member.id}`],
    ['PUT', 'papers/PLAN', { status: 'SUBMITTED', date: today() }],
    ['PATCH', 'wrap-up', { clubRole: 'SUPPORT' }],
  ]
  /** Buổi có sẵn một việc đã quá hạn và một người trong ban tổ chức. */
  const prepared = async (data: Partial<Prisma.EventUncheckedCreateInput>) => {
    const event = await makeEvent(data)
    await db.eventOrganizer.create({ data: { eventId: event.id, userId: users.member.id, label: 'Điểm danh' } })
    const task = await db.departmentTask.create({ data: { eventId: event.id, title: 'Việc', phase: 'BEFORE', dueAt: from(-DAY), createdById: users.manager.id } })
    return { event, task }
  }

  it.each(['CANCELLED', 'ARCHIVED'] as const)('%s: mọi lệnh ghi trả 409 và không đổi gì', async (status) => {
    const { event, task } = await prepared({ status })
    for (const [method, path, body] of writes(task.id)) expect((await call('manager', method, `${event.id}/${path}`, body)).statusCode, path).toBe(409)
    expect((await call('manager', 'GET', `${event.id}/prep`)).json()).toMatchObject({
      editable: false, clubRole: 'HOST', papers: [], tasks: [{ id: task.id, late: false }], organizers: [{ id: users.member.id }],
    })
  })

  it.each([['bản nháp', { status: 'DRAFT' }], ['đang hoãn', { postponedAt: new Date() }]] as const)('%s vẫn chuẩn bị được', async (_name, data) => {
    const { event, task } = await prepared(data)
    for (const [method, path, body] of writes(task.id)) expect([200, 201], path).toContain((await call('manager', method, `${event.id}/${path}`, body)).statusCode)
    expect((await call('manager', 'GET', `${event.id}/prep`)).json()).toMatchObject({ editable: true, clubRole: 'SUPPORT', organizers: [{ id: users.board.id }] })
  })

  it('trường gửi thừa bị bỏ: không đổi được buổi, người tạo, dấu tự đánh, trạng thái', async () => {
    const event = await makeEvent()
    const other = await makeEvent({ departmentId: deptB })
    const extra = { eventId: other.id, departmentId: deptB, createdById: users.board.id, status: 'ARCHIVED', title: 'Đổi tên', attendanceFinalizedAt: new Date().toISOString() }
    const { id } = (await call('manager', 'POST', `${event.id}/tasks`, { ...extra, title: 'Việc', phase: 'BEFORE', auto: 'FINALIZE', doneAt: new Date().toISOString() })).json() as { id: string }
    await call('manager', 'PATCH', `${event.id}/tasks/${id}`, { ...extra, title: 'Việc', auto: 'FINALIZE' })
    expect(await db.departmentTask.findUniqueOrThrow({ where: { id } })).toMatchObject({ eventId: event.id, departmentId: null, createdById: users.manager.id, auto: null, doneAt: null })
    await call('manager', 'PUT', `${event.id}/organizers/${users.member.id}`, { ...extra, isLead: false, label: 'Chụp ảnh', userId: users.board.id })
    await call('manager', 'PATCH', `${event.id}/wrap-up`, { ...extra, clubRole: 'CO_HOST' })
    expect(await db.event.findUniqueOrThrow({ where: { id: event.id }, include: { organizers: true } })).toMatchObject({
      title: event.title, status: 'PUBLISHED', departmentId: deptA, attendanceFinalizedAt: null, clubRole: 'CO_HOST', organizers: [{ userId: users.member.id }],
    })
    expect(await db.departmentTask.count({ where: { eventId: other.id } })).toBe(0)
  })
})

describe('việc của buổi', () => {
  it('bấm Thêm việc hai lần cùng lúc chỉ ra một việc, một thông báo; việc cũ xong rồi thì thêm lại được', async () => {
    const event = await makeEvent()
    const body = { title: 'Mượn loa', phase: 'BEFORE', assigneeId: users.member.id, dueAt: from(DAY).toISOString() }
    const add = () => call('manager', 'POST', `${event.id}/tasks`, body)
    const [first, second] = await Promise.all([add(), add()])
    expect([first!.statusCode, second!.statusCode]).toEqual([201, 201])
    expect(first!.json()).toEqual(second!.json())
    const { id } = first!.json() as { id: string }
    expect(await db.departmentTask.count({ where: { eventId: event.id } })).toBe(1)
    expect(await db.memberNotice.count({ where: { userId: users.member.id, type: 'TASK_ASSIGNED', refId: id } })).toBe(1)
    await call('manager', 'PATCH', `${event.id}/tasks/${id}`, { done: true })
    expect((await add()).json().id).not.toBe(id)
  })

  it('thêm, giao, đánh dấu xong, bỏ rồi lấy lại; người được giao nhận thông báo', async () => {
    const event = await makeEvent()
    const created = await call('manager', 'POST', `${event.id}/tasks`, { title: ' Mượn loa ', phase: 'BEFORE', dueAt: from(-DAY).toISOString(), assigneeId: users.member.id })
    expect(created.statusCode).toBe(201)
    const { id } = created.json() as { id: string }
    expect(await db.memberNotice.count({ where: { userId: users.member.id, type: 'TASK_ASSIGNED', refId: id } })).toBe(1)

    const tasks = async (user: UserKey) => (await call(user, 'GET', `${event.id}/prep`)).json().tasks as { id: string; title: string; late: boolean; doneAt: string | null; assignee: { phone: string | null } }[]
    // Người được giao thuộc ban khác và chưa cho xem số: quản lý ban không thấy số, Ban Chủ nhiệm thì thấy để nhắc.
    expect(await tasks('manager')).toMatchObject([{ id, title: 'Mượn loa', late: true, assignee: { phone: null } }])
    expect(await tasks('board')).toMatchObject([{ id, assignee: { phone: '0900000001' } }])

    expect((await call('manager', 'PATCH', `${event.id}/tasks/${id}`, { done: true })).statusCode).toBe(200)
    // Việc đã xong thì không còn lý do để đưa số.
    expect(await tasks('board')).toMatchObject([{ late: false, doneAt: expect.any(String), assignee: { phone: null } }])

    expect((await call('manager', 'PATCH', `${event.id}/tasks/${id}`, { archived: true })).statusCode).toBe(200)
    expect(await tasks('manager')).toEqual([])
    expect((await call('manager', 'PATCH', `${event.id}/tasks/${id}`, { title: 'Khác' })).statusCode).toBe(404)
    expect((await call('manager', 'PATCH', `${event.id}/tasks/${id}`, { archived: false })).statusCode).toBe(200)
    expect(await tasks('manager')).toHaveLength(1)
  })

  it('từ chối thiếu tên, giao cho người đã rời, việc của buổi khác, buổi đã hủy', async () => {
    const event = await makeEvent()
    expect((await call('manager', 'POST', `${event.id}/tasks`, { title: ' ', phase: 'BEFORE' })).statusCode).toBe(422)

    const { id: goneId } = await db.user.create({
      data: { username: `prep-gone-${tag}`, email: `prep-gone-${tag}@test.local`, passwordHash: 'x', fullName: 'Người đã rời', memberStatus: 'LEFT', status: 'INACTIVE' },
    })
    const gone = await call('manager', 'POST', `${event.id}/tasks`, { title: 'Việc', phase: 'BEFORE', assigneeId: goneId })
    await db.user.delete({ where: { id: goneId } })
    expect(gone.statusCode).toBe(422)
    expect(gone.json().issues[0].path).toEqual(['assigneeId'])

    const other = await makeEvent()
    const task = (await call('manager', 'POST', `${other.id}/tasks`, { title: 'Việc', phase: 'AFTER' })).json() as { id: string }
    expect((await call('manager', 'PATCH', `${event.id}/tasks/${task.id}`, { done: true })).statusCode).toBe(404)

    await db.event.update({ where: { id: other.id }, data: { status: 'CANCELLED' } })
    expect((await call('manager', 'PATCH', `${other.id}/tasks/${task.id}`, { done: true })).statusCode).toBe(409)
    expect((await db.departmentTask.findUniqueOrThrow({ where: { id: task.id } })).doneAt).toBeNull()
  })

  it('chép từ mẫu hai lần cùng lúc không ra việc đôi, mốc đã qua thì để trống', async () => {
    const event = await makeEvent({ startAt: from(5 * DAY) })
    const keys = ['invite', 'guide', 'show-code', 'recap', 'khong-co']
    const copies = await Promise.all([1, 2].map(() => call('manager', 'POST', `${event.id}/tasks/from-template`, { template: 'WORKSHOP', keys })))
    expect(copies.map((response) => response.json().created).sort()).toEqual([0, 4])
    const rows = await db.departmentTask.findMany({ where: { eventId: event.id }, select: { title: true, auto: true, dueAt: true } })
    expect(rows).toHaveLength(4)
    expect(rows.find((row) => row.title.startsWith('Đăng bài'))!.dueAt).toBeNull()
    expect(rows.find((row) => row.auto === 'SHOW_CODE')!.dueAt!.getTime()).toBe(event.startAt.getTime() - 15 * 60_000)

    const prep = (await call('manager', 'GET', `${event.id}/prep`)).json()
    const workshop = prep.templates.find((template: { key: string }) => template.key === 'WORKSHOP')
    expect(workshop.tasks.filter((task: { taken: boolean }) => task.taken)).toHaveLength(4)
    expect((await call('manager', 'POST', `${event.id}/tasks/from-template`, { template: 'WORKSHOP', keys: [] })).statusCode).toBe(422)
  })

  it('dời buổi lui mấy ngày thì hạn việc chưa xong dời theo; đang hoãn thì chưa việc nào trễ', async () => {
    const event = await makeEvent({ startAt: from(DAY) })
    const task = (doneAt: Date | null) => db.departmentTask.create({ data: { eventId: event.id, title: 'Việc', phase: 'BEFORE', dueAt: from(-DAY), doneAt, createdById: users.manager.id } })
    const [open, done] = [await task(null), await task(new Date())]
    const late = async () => (await call('manager', 'GET', `${event.id}/prep`)).json().tasks.filter((row: { late: boolean }) => row.late).length
    expect(await late()).toBe(1)
    const { updatedAt } = await db.event.update({ where: { id: event.id }, data: { postponedAt: new Date() } })
    expect(await late()).toBe(0)

    const [startAt, endAt] = [event.startAt, event.endAt].map((at) => new Date(at.getTime() + 14 * DAY).toISOString())
    expect((await call('manager', 'PATCH', event.id, { startAt, endAt, updatedAt: updatedAt.toISOString() })).statusCode).toBe(200)
    const dueAt = async (id: string) => (await db.departmentTask.findUniqueOrThrow({ where: { id } })).dueAt!.getTime()
    expect(await dueAt(open.id)).toBe(open.dueAt!.getTime() + 14 * DAY)
    expect(await dueAt(done.id)).toBe(done.dueAt!.getTime())

    // Dời nhầm rồi sửa về ngày cũ: hạn cũng về như cũ.
    const { updatedAt: again } = await db.event.findUniqueOrThrow({ where: { id: event.id } })
    expect((await call('manager', 'PATCH', event.id, { startAt: event.startAt.toISOString(), endAt: event.endAt.toISOString(), updatedAt: again.toISOString() })).statusCode).toBe(200)
    expect(await dueAt(open.id)).toBe(open.dueAt!.getTime())
  })

  it('việc tự đánh dấu theo dữ liệu của buổi, không đánh dấu tay được', async () => {
    const event = await makeEvent({ startAt: from(-3 * HOUR) })
    await call('manager', 'POST', `${event.id}/tasks/from-template`, { template: 'WORKSHOP', keys: ['show-code', 'finalize', 'recap', 'report'] })
    const read = async () => {
      const { tasks } = (await call('manager', 'GET', `${event.id}/prep`)).json() as { tasks: { id: string; auto: string; doneAt: string | null }[] }
      return { ids: tasks.map((task) => task.id), done: tasks.filter((task) => task.doneAt).map((task) => task.auto).sort() }
    }
    const before = await read()
    expect(before.done).toEqual([])
    expect((await call('manager', 'PATCH', `${event.id}/tasks/${before.ids[0]}`, { done: true })).statusCode).toBe(409)

    await db.event.update({ where: { id: event.id }, data: { checkInOpenedAt: new Date(), attendanceFinalizedAt: new Date() } })
    await call('manager', 'PUT', `${event.id}/papers/REPORT`, { status: 'SUBMITTED', date: today() })
    const recap = (await call('manager', 'POST', `${event.id}/recap`)).json() as { id: string }
    expect((await read()).done).toEqual(['FINALIZE', 'SHOW_CODE', 'SUBMIT_REPORT'])
    await db.post.update({ where: { id: recap.id }, data: { status: 'PUBLISHED', publishedAt: new Date() } })
    expect((await read()).done).toHaveLength(4)
    // Báo cáo bị trả lại thì việc nộp báo cáo lại thành chưa xong.
    await call('manager', 'PUT', `${event.id}/papers/REPORT`, { status: 'RETURNED', date: today() })
    expect((await read()).done).not.toContain('SUBMIT_REPORT')
  })
})

describe('ban tổ chức', () => {
  it('mỗi buổi một trưởng ban, đổi người thì người cũ ở lại; gỡ được từng người', async () => {
    const event = await makeEvent()
    const put = (userId: string, body: Record<string, unknown>) => call('manager', 'PUT', `${event.id}/organizers/${userId}`, body)
    expect((await put(users.member.id, { isLead: true })).statusCode).toBe(200)
    expect((await put(users.board.id, { isLead: false, label: 'Chụp ảnh' })).statusCode).toBe(200)
    expect((await put(users.board.id, { isLead: true })).statusCode).toBe(200)
    const prep = (await call('manager', 'GET', `${event.id}/prep`)).json()
    expect(prep.organizers).toMatchObject([
      { id: users.board.id, isLead: true, label: 'Trưởng ban tổ chức' },
      { id: users.member.id, isLead: false, label: 'Thành viên ban tổ chức' },
    ])
    expect((await put(users.member.id, { isLead: false, label: '' })).statusCode).toBe(422)
    expect((await call('manager', 'DELETE', `${event.id}/organizers/${users.member.id}`)).statusCode).toBe(200)
    expect((await call('manager', 'DELETE', `${event.id}/organizers/${users.member.id}`)).statusCode).toBe(404)
    // Có tên trong ban tổ chức không mở thêm quyền.
    await put(users.managerB.id, { isLead: true })
    await put(users.member.id, { isLead: false, label: 'Chụp ảnh' })
    expect((await call('managerB', 'GET', `${event.id}/prep`)).statusCode).toBe(404)
    expect((await call('member', 'GET', `${event.id}/prep`)).statusCode).toBe(403)
    // Người trong ban tổ chức của buổi này không gỡ được qua đường dẫn của buổi khác.
    const other = await makeEvent()
    expect((await call('manager', 'DELETE', `${other.id}/organizers/${users.member.id}`)).statusCode).toBe(404)
    expect(await db.eventOrganizer.count({ where: { eventId: event.id, userId: users.member.id } })).toBe(1)
  })
})

describe('ban tổ chức trên trang khách', () => {
  const agree = (userId: string) => db.consentRecord.create({ data: { subjectType: 'USER', subjectId: userId, purpose: 'PUBLIC_NAME', policyVersion: 'thu' } })
  const publicPage = (slug: string) => app.inject({ method: 'GET', url: `/public/events/${slug}` })
  const shown = async (slug: string) => (await publicPage(slug)).json().organizers as { fullName: string }[]

  it('chỉ hiện người đang đồng ý và còn trong CLB, không lộ id hay liên lạc; rút đồng ý là mất ngay', async () => {
    const event = await makeEvent()
    await db.eventOrganizer.createMany({
      data: [
        { eventId: event.id, userId: users.member.id, label: 'Đứng lớp' },
        { eventId: event.id, userId: users.board.id, label: 'Trưởng ban tổ chức', isLead: true },
      ],
    })
    expect(await shown(event.slug)).toEqual([])
    const web = async () => Object.fromEntries((await call('manager', 'GET', `${event.id}/prep`)).json().organizers.map((row: { id: string; web: string }) => [row.id, row.web]))
    expect(await web()).toEqual({ [users.member.id]: 'NO_CONSENT', [users.board.id]: 'NO_CONSENT' })

    await agree(users.member.id)
    const list = await shown(event.slug)
    expect(list).toEqual([{ shareCode: expect.any(String), fullName: 'Người member', avatarUrl: null, label: 'Đứng lớp' }])
    expect((await publicPage(event.slug)).body).not.toContain(users.member.id)
    expect((await publicPage(event.slug)).body).not.toContain('@test.local')
    expect(await web()).toEqual({ [users.member.id]: 'SHOWN', [users.board.id]: 'NO_CONSENT' })
    expect((await call('manager', 'GET', event.id)).json().organizers).toEqual(list)

    for (const data of [{ memberStatus: 'LEFT' as const }, { status: 'INACTIVE' as const }]) {
      await db.user.update({ where: { id: users.member.id }, data })
      expect(await shown(event.slug)).toEqual([])
      expect((await web())[users.member.id]).toBe('AWAY')
      await db.user.update({ where: { id: users.member.id }, data: { memberStatus: 'ACTIVE', status: 'ACTIVE' } })
    }
    await db.consentRecord.updateMany({ where: { subjectId: users.member.id }, data: { revokedAt: new Date() } })
    expect(await shown(event.slug)).toEqual([])
  })

  it('buổi nội bộ không có trang công khai dù ban tổ chức đã đồng ý', async () => {
    const event = await makeEvent({ audience: 'CLUB' })
    await db.eventOrganizer.create({ data: { eventId: event.id, userId: users.managerB.id, label: 'Chụp ảnh' } })
    await agree(users.managerB.id)
    const response = await publicPage(event.slug)
    expect(response.statusCode).toBe(404)
    expect(response.body).not.toContain('Người managerB')
  })
})

describe('giấy tờ với trường', () => {
  it('đính tệp, duyệt, tải lại đúng tệp; tờ trình tới đâu hiện ở chi tiết buổi', async () => {
    const event = await makeEvent()
    const detail = async () => (await call('manager', 'GET', event.id)).json()
    expect((await detail()).proposalStatus).toBeNull()
    const file = await storeFile(users.manager.id)
    const saved = await call('manager', 'PUT', `${event.id}/papers/PROPOSAL`, { status: 'SUBMITTED', date: today(), place: 'Văn phòng Khoa', storedFileId: file.id })
    expect(saved.statusCode).toBe(200)
    expect((await detail()).proposalStatus).toBe('SUBMITTED')

    // Không gửi storedFileId thì tệp đang có được giữ.
    await call('board', 'PUT', `${event.id}/papers/PROPOSAL`, { status: 'APPROVED', date: today() })
    expect(await detail()).toMatchObject({ proposalStatus: 'APPROVED', returnedPapers: [] })
    const prep = (await call('manager', 'GET', `${event.id}/prep`)).json()
    expect(prep.papers).toMatchObject([{ kind: 'PROPOSAL', status: 'APPROVED', fileName: 'to-trinh.pdf' }])
    expect(JSON.stringify(prep)).not.toContain(file.id)

    const download = await call('manager', 'GET', `${event.id}/papers/PROPOSAL/file`)
    expect(download.statusCode).toBe(200)
    expect(download.body).toBe('to trinh')
    expect(download.headers['cache-control']).toBe('private, no-store')
    expect((await call('manager', 'GET', `${event.id}/papers/PLAN/file`)).statusCode).toBe(404)
    expect(await db.auditLog.count({ where: { action: 'event.paper', targetId: event.id } })).toBe(2)
  })

  it('đính bản mới thì chỉ còn tải được bản mới; giấy của buổi khác không tải được qua buổi này', async () => {
    const event = await makeEvent()
    const put = (storedFileId: string | null) => call('manager', 'PUT', `${event.id}/papers/PLAN`, { status: 'SUBMITTED', date: today(), storedFileId })
    const download = (id = event.id) => call('manager', 'GET', `${id}/papers/PLAN/file`)
    const first = await storeFile(users.manager.id, { originalName: 'ban-1.pdf' })
    const second = await storeFile(users.manager.id, { originalName: 'ban-2.pdf' })
    await put(first.id)
    expect((await put(second.id)).statusCode).toBe(200)
    const { headers } = await download()
    expect(headers['content-disposition']).toContain('ban-2.pdf')
    expect(JSON.stringify(headers)).not.toContain(second.storageKey)
    expect(await db.eventPaper.count({ where: { storedFileId: first.id } })).toBe(0)
    expect((await download((await makeEvent()).id)).statusCode).toBe(404)
    await put(null)
    expect((await download()).statusCode).toBe(404)
  })

  it('không nhận tệp của người khác, tệp chưa quét, tệp đã gắn chỗ khác, ngày chưa tới, loại giấy lạ', async () => {
    const event = await makeEvent()
    const put = (body: Record<string, unknown>, kind = 'PLAN') => call('manager', 'PUT', `${event.id}/papers/${kind}`, { status: 'SUBMITTED', date: today(), ...body })
    const theirs = await storeFile(users.board.id)
    const pending = await storeFile(users.manager.id, { scanStatus: 'PENDING' })
    const image = await storeFile(users.manager.id, { purpose: 'CONTENT_IMAGE' })
    const used = await storeFile(users.manager.id)
    expect((await put({ storedFileId: used.id }, 'BUDGET')).statusCode).toBe(200)
    for (const file of [theirs, pending, image, used]) expect((await put({ storedFileId: file.id })).statusCode).toBe(422)
    expect((await put({ date: vnDay(from(2 * DAY)) })).statusCode).toBe(422)
    expect((await put({}, 'THE_LE')).statusCode).toBe(404)
    expect(await db.eventPaper.count({ where: { eventId: event.id, kind: 'PLAN' } })).toBe(0)
  })
})

describe('lần trước', () => {
  it('ưu tiên cùng chuỗi, không lộ buổi của ban khác', async () => {
    const eventType = `Loại ${tag}`
    const past = { eventType, status: 'ENDED' as const, attendanceFinalizedAt: new Date(), handoverNote: 'Mượn thêm ổ điện.' }
    const series = await makeEvent({ ...past, startAt: from(-60 * DAY), seriesName: `Chuỗi ${tag}`, eventType: 'Training' })
    await seat(series.id, { userId: users.member.id })
    const sameType = await makeEvent({ ...past, startAt: from(-10 * DAY), title: 'Buổi cùng loại' })
    await seat(sameType.id, { userId: users.member.id })
    const secret = await makeEvent({ ...past, startAt: from(-5 * DAY), title: 'Buổi kín của ban B', audience: 'DEPARTMENT', departmentId: deptB })
    await seat(secret.id, { userId: users.member.id })
    const open = await makeEvent({ ...past, startAt: from(-4 * DAY), title: 'Buổi công khai của ban B', handoverNote: 'Lời dặn của ban B.', departmentId: deptB })
    await seat(open.id, { userId: users.member.id })
    await makeEvent({ ...past, startAt: from(-2 * DAY), title: 'Buổi cũ không có danh sách người tới' })

    const inSeries = await makeEvent({ seriesName: `Chuỗi ${tag}` })
    expect((await call('manager', 'GET', `${inSeries.id}/prep`)).json().previous).toEqual({ title: series.title, presentCount: 1, handoverNote: 'Mượn thêm ổ điện.' })
    const single = await makeEvent({ eventType })
    const mine = await call('manager', 'GET', `${single.id}/prep`)
    expect(mine.json().previous.title).toBe('Buổi cùng loại')
    expect(mine.body).not.toContain('của ban B')
    expect((await call('board', 'GET', `${single.id}/prep`)).json().previous.title).toBe('Buổi công khai của ban B')
  })
})

describe('tổng kết', () => {
  it('đếm người có mặt, bạn lần đầu tới, từng mức cảm nhận; góp ý không kèm mã hay người gửi', async () => {
    const email = `lan-${tag}@example.com`
    const earlier = await makeEvent({ startAt: from(-40 * DAY), status: 'ENDED' })
    await seat(earlier.id, { guestFullName: 'Trần Lan', guestEmail: email })
    await seat(earlier.id, { userId: users.member.id })
    await seat(earlier.id, { guestFullName: 'Vắng lần trước', guestEmail: `vang-${tag}@example.com`, attendanceStatus: 'ABSENT' })

    const event = await makeEvent({ startAt: from(-DAY), status: 'ENDED', attendanceFinalizedAt: new Date() })
    await seat(event.id, { guestFullName: 'Trần Lan', guestEmail: email.toUpperCase() })
    await seat(event.id, { guestFullName: 'Vắng lần trước', guestEmail: `vang-${tag}@example.com` })
    const member = await seat(event.id, { userId: users.member.id })
    await seat(event.id, { guestFullName: 'Không tới', guestEmail: `khong-${tag}@example.com`, attendanceStatus: 'ABSENT' })
    await db.surveyResponse.createMany({ data: [{ eventId: event.id, rating: 5, comment: 'Vui lắm.' }, { eventId: event.id, rating: 4 }] })
    await db.certificate.create({
      data: { code: randomUUID().slice(0, 12), kind: 'ATTENDANCE', userId: users.member.id, registrationId: member.id, recipientName: 'Người member', content: {} },
    })

    const response = await call('manager', 'GET', `${event.id}/summary`)
    expect(response.statusCode).toBe(200)
    const summary = response.json()
    // Chỉ bạn vắng lần trước là lần đầu tới; email viết hoa vẫn nhận ra người cũ.
    expect(summary).toMatchObject({ registered: 4, present: 3, presentMembers: 1, firstTimers: 1, ratings: [1, 1, 0, 0, 0], comments: ['Vui lắm.'], certificates: { members: 1, guests: 0 }, recap: null })
    expect(response.body).not.toContain('@example.com')
  })

  it('nhận ra thành viên cũ dù lần này giữ chỗ như khách', async () => {
    const earlier = await makeEvent({ startAt: from(-30 * DAY), status: 'ENDED' })
    await seat(earlier.id, { userId: users.managerB.id })
    const event = await makeEvent({ startAt: from(-DAY), status: 'ENDED' })
    await seat(event.id, { guestFullName: 'Người managerB', guestEmail: `prep-managerB-${tag}@test.local` })
    expect((await call('manager', 'GET', `${event.id}/summary`)).json()).toMatchObject({ present: 1, presentMembers: 0, firstTimers: 0 })
  })

  it('bản nháp quá ngày, đang hoãn, đã hủy thì không có tổng kết và không mở được tin (409)', async () => {
    const past = { startAt: from(-DAY) }
    for (const [data, state] of [
      [{ status: 'DRAFT' }, 'UPCOMING'],
      [{ postponedAt: new Date() }, 'UPCOMING'],
      [{ status: 'CANCELLED', cancelledAt: new Date() }, 'CANCELLED'],
      [{ status: 'ARCHIVED', cancelledAt: new Date() }, 'CANCELLED'],
    ] as [Partial<Prisma.EventUncheckedCreateInput>, string][]) {
      const event = await makeEvent({ ...past, ...data })
      expect((await call('manager', 'GET', `${event.id}/summary`)).json().state).toBe(state)
      expect((await call('manager', 'POST', `${event.id}/recap`)).statusCode).toBe(409)
      expect(await db.post.count({ where: { eventId: event.id } })).toBe(0)
    }
    expect((await call('manager', 'GET', `${(await makeEvent(past)).id}/summary`)).json().state).toBe('HELD')
  })

  it('lời dặn người khác vừa viết thì không bị ghi đè (409); gửi lại bản đã tới nơi thì được', async () => {
    const event = await makeEvent({ startAt: from(-DAY), status: 'ENDED' })
    const save = (user: UserKey, handoverNote: string, knownNotes: string[]) => call(user, 'PATCH', `${event.id}/wrap-up`, { handoverNote, knownNotes })
    expect((await save('manager', 'Mượn loa.', ['', 'Mượn loa.'])).statusCode).toBe(200)
    expect((await save('manager', 'Mượn loa sớm.', ['', 'Mượn loa.', 'Mượn loa sớm.'])).statusCode).toBe(200)
    expect((await save('board', 'Tới sớm.', ['', 'Tới sớm.'])).statusCode).toBe(409)
    expect((await db.event.findUniqueOrThrow({ where: { id: event.id } })).handoverNote).toBe('Mượn loa sớm.')
  })

  it('ghi dự trù chi của buổi, xóa được, số sai thì 422; mỗi lần đổi có nhật ký kèm số cũ và mới', async () => {
    const event = await makeEvent()
    const save = (user: UserKey, budget: unknown, knownBudget: number | null = 2_600_000) => call(user, 'PATCH', `${event.id}/wrap-up`, { budget, knownBudget })
    const budget = async () => ((await call('manager', 'GET', `${event.id}/prep`)).json() as { budget: number | null }).budget
    expect(await budget()).toBeNull()
    expect((await save('manager', 2_600_000, null)).statusCode).toBe(200)
    // Gửi lại đúng số đã lưu thì không tính là đổi.
    expect((await save('manager', 2_600_000, null)).statusCode).toBe(200)
    expect(await budget()).toBe(2_600_000)
    for (const wrong of [-1, 1.5, '2600000', 2_000_000_000]) expect((await save('manager', wrong)).statusCode).toBe(422)
    expect((await save('member', 1)).statusCode).toBe(403)
    expect(await budget()).toBe(2_600_000)
    expect((await save('manager', null)).statusCode).toBe(200)
    expect(await budget()).toBeNull()
    const logs = await db.auditLog.findMany({ where: { action: 'event.budget', targetId: event.id }, orderBy: { createdAt: 'asc' }, select: { actorId: true, metadata: true } })
    expect(logs).toEqual([
      { actorId: users.manager.id, metadata: { before: { amount: null }, after: { amount: '2.600.000 đ' } } },
      { actorId: users.manager.id, metadata: { before: { amount: '2.600.000 đ' }, after: { amount: null } } },
    ])
  })

  it('dự trù người khác vừa sửa thì không bị ghi đè (409)', async () => {
    const event = await makeEvent()
    const save = (user: UserKey, body: Record<string, unknown>) => call(user, 'PATCH', `${event.id}/wrap-up`, body)
    expect((await save('manager', { budget: 2_600_000, knownBudget: null })).statusCode).toBe(200)
    expect((await save('board', { budget: 3_000_000, knownBudget: null })).statusCode).toBe(409)
    // Không nói đang thấy số nào thì cũng không được đè.
    expect((await save('board', { budget: 3_000_000 })).statusCode).toBe(409)
    expect((await db.event.findUniqueOrThrow({ where: { id: event.id } })).budget).toBe(2_600_000)
  })

  it('lời dặn và link lưu được sau khi buổi đã xong, không đổi dấu phiên bản; link lạ và buổi đã hủy thì từ chối', async () => {
    const event = await makeEvent({ startAt: from(-DAY), status: 'ENDED' })
    const save = (body: Record<string, unknown>) => call('manager', 'PATCH', `${event.id}/wrap-up`, body)
    expect((await save({ handoverNote: 'Mượn loa sớm.', albumUrl: 'https://example.com/anh' })).statusCode).toBe(200)
    expect((await save({ clubRole: 'SUPPORT' })).json()).toEqual({ handoverNote: 'Mượn loa sớm.', albumUrl: 'https://example.com/anh', dossierUrl: null, clubRole: 'SUPPORT' })
    expect((await db.event.findUniqueOrThrow({ where: { id: event.id } })).updatedAt).toEqual(event.updatedAt)
    expect((await save({ albumUrl: 'javascript:alert(1)' })).statusCode).toBe(422)
    await db.event.update({ where: { id: event.id }, data: { status: 'CANCELLED' } })
    expect((await save({ handoverNote: 'Khác' })).statusCode).toBe(409)
  })

  it('tin tổng kết: bấm hai lần vẫn một bản nháp gắn với buổi; buổi chưa diễn ra thì 409', async () => {
    const event = await makeEvent({ startAt: from(-DAY), status: 'ENDED' })
    const opened = await Promise.all([1, 2].map(() => call('manager', 'POST', `${event.id}/recap`)))
    expect(opened.map((response) => response.statusCode)).toEqual([200, 200])
    const [post, ...more] = await db.post.findMany({ where: { eventId: event.id } })
    expect(more).toEqual([])
    expect(opened.map((response) => response.json().id)).toEqual([post!.id, post!.id])
    expect(post).toMatchObject({ title: `Tổng kết ${event.title}`, status: 'DRAFT', departmentId: deptA })
    expect((await call('manager', 'GET', `${event.id}/summary`)).json().recap).toEqual({ id: post!.id, published: false, slug: null, canOpen: true })

    const future = await makeEvent()
    expect((await call('manager', 'POST', `${future.id}/recap`)).statusCode).toBe(409)
    expect(await db.post.count({ where: { eventId: future.id } })).toBe(0)
  })

  it('danh sách có mặt chỉ có năm cột và chỉ người có mặt; chưa ai có mặt thì 409', async () => {
    const event = await makeEvent({ startAt: from(-DAY), status: 'ENDED' })
    expect((await call('manager', 'POST', `${event.id}/summary/export`)).statusCode).toBe(409)
    await seat(event.id, { guestFullName: 'Lê Hữu Phước', guestEmail: `phuoc-${tag}@example.com`, guestKind: 'OTHER_SCHOOL', guestSchool: 'Trường khác', guestClass: 'K1', checkedInAt: new Date() })
    await seat(event.id, { guestFullName: 'Bạn vắng', guestEmail: `ban-vang-${tag}@example.com`, attendanceStatus: 'ABSENT' })
    const created = await call('manager', 'POST', `${event.id}/summary/export`)
    expect(created.statusCode).toBe(200)
    expect(await db.auditLog.count({ where: { action: 'event.export', targetId: created.json().id, actorId: users.manager.id } })).toBe(1)
    const file = await app.inject({ method: 'GET', url: `/portal/exports/${created.json().id}/download`, headers: { 'x-test-user': 'manager' } })
    const [header, ...lines] = file.body.replace('﻿', '').trim().split('\r\n')
    expect(header).toBe('Họ và tên,MSSV,Lớp,Trường,Giờ vào')
    expect(lines).toHaveLength(1)
    expect(lines[0]).toContain('Lê Hữu Phước,,K1,Trường khác,')
  })
})
