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

describe('việc của buổi', () => {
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
    expect((await call('managerB', 'GET', `${event.id}/prep`)).statusCode).toBe(404)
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
  it('ưu tiên cùng chuỗi, không lộ buổi nội bộ của ban khác', async () => {
    const eventType = `Loại ${tag}`
    const past = { eventType, status: 'ENDED' as const, attendanceFinalizedAt: new Date(), handoverNote: 'Mượn thêm ổ điện.' }
    const series = await makeEvent({ ...past, startAt: from(-60 * DAY), seriesName: `Chuỗi ${tag}`, eventType: 'Training' })
    await seat(series.id, { userId: users.member.id })
    const sameType = await makeEvent({ ...past, startAt: from(-10 * DAY), title: 'Buổi cùng loại' })
    await seat(sameType.id, { userId: users.member.id })
    const secret = await makeEvent({ ...past, startAt: from(-5 * DAY), title: 'Buổi kín của ban B', audience: 'DEPARTMENT', departmentId: deptB })
    await seat(secret.id, { userId: users.member.id })
    await makeEvent({ ...past, startAt: from(-2 * DAY), title: 'Buổi cũ không có danh sách người tới' })

    const inSeries = await makeEvent({ seriesName: `Chuỗi ${tag}` })
    expect((await call('manager', 'GET', `${inSeries.id}/prep`)).json().previous).toEqual({ title: series.title, presentCount: 1, handoverNote: 'Mượn thêm ổ điện.' })
    const single = await makeEvent({ eventType })
    expect((await call('manager', 'GET', `${single.id}/prep`)).json().previous.title).toBe('Buổi cùng loại')
    expect((await call('board', 'GET', `${single.id}/prep`)).json().previous.title).toBe('Buổi kín của ban B')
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
    const file = await app.inject({ method: 'GET', url: `/portal/exports/${created.json().id}/download`, headers: { 'x-test-user': 'manager' } })
    const [header, ...lines] = file.body.replace('﻿', '').trim().split('\r\n')
    expect(header).toBe('Họ và tên,MSSV,Lớp,Trường,Giờ vào')
    expect(lines).toHaveLength(1)
    expect(lines[0]).toContain('Lê Hữu Phước,,K1,Trường khác,')
  })
})
