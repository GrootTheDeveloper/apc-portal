import { randomUUID } from 'node:crypto'

import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { buildApp } from '../../app.js'
import { loadConfig } from '../../config.js'
import { db } from '../../db/client.js'
import type { AuthUser } from '../auth/rbac.js'

/** Test tích hợp trang Ban của tôi với Postgres thật; người dùng giả qua header x-test-user. */
const config = loadConfig({ NODE_ENV: 'test' })
const ORIGIN = 'http://localhost:5173'
const tag = randomUUID().slice(0, 8)

type Key = 'board' | 'managerA' | 'memberA' | 'memberB' | 'loner'
const users = {} as Record<Key, AuthUser>
const userIds: string[] = []
const departmentIds: string[] = []
let app: ReturnType<typeof buildApp>
let deptA = ''
let deptB = ''

const call = (user: Key | null, method: 'GET' | 'POST', url: string, payload?: unknown) =>
  app.inject({
    method,
    url,
    headers: { origin: ORIGIN, ...(user ? { 'x-test-user': user } : {}) },
    ...(payload === undefined ? {} : { payload: payload as object }),
  })

beforeAll(async () => {
  app = buildApp(config)
  app.addHook('onRequest', async (request) => {
    const key = request.headers['x-test-user'] as Key | undefined
    request.user = key && users[key] ? users[key] : null
  })
  await app.ready()
  const [a, b] = await Promise.all([
    db.department.create({ data: { name: `Ban A ${tag}`, code: `dep-a-${tag}`, description: 'Mô tả A', zaloGroupUrl: 'https://zalo.me/g/nhom-a', jobDescriptionUrl: 'https://example.com/mo-ta' } }),
    db.department.create({ data: { name: `Ban B ${tag}`, code: `dep-b-${tag}` } }),
  ])
  deptA = a.id
  deptB = b.id
  departmentIds.push(deptA, deptB)
  const base = (departmentId: string | null) => ({ role: 'MEMBER' as const, departmentId })
  const defs: [Key, string | null, AuthUser['roles']][] = [
    ['board', null, [base(null), { role: 'BOARD', departmentId: null }]],
    ['managerA', deptA, [base(deptA), { role: 'DEPARTMENT_MANAGER', departmentId: deptA }]],
    ['memberA', deptA, [base(deptA)]],
    ['memberB', deptB, [base(deptB)]],
    ['loner', null, [base(null)]],
  ]
  for (const [key, departmentId, roles] of defs) {
    const user = await db.user.create({
      data: {
        username: `dep-${key}-${tag}`,
        email: `dep-${key}-${tag}@test.local`,
        passwordHash: 'khong-dung',
        fullName: `Người ${key}`,
        departmentId,
        status: 'ACTIVE',
        skills: ['Thiết kế', 'Viết bài'],
      },
    })
    userIds.push(user.id)
    users[key] = { id: user.id, departmentId, roles }
    if (roles.length > 1) {
      await db.userRole.create({ data: { userId: user.id, role: roles[1]!.role, departmentId: roles[1]!.departmentId, status: 'ACTIVE', startsAt: new Date(Date.now() - 1000), reason: 'test' } })
    }
  }
})

afterAll(async () => {
  await db.departmentTask.deleteMany({ where: { departmentId: { in: departmentIds } } })
  await db.event.deleteMany({ where: { departmentId: { in: departmentIds } } })
  await db.userRole.deleteMany({ where: { userId: { in: userIds } } })
  await db.auditLog.deleteMany({ where: { actorId: { in: userIds } } })
  await db.user.deleteMany({ where: { id: { in: userIds } } })
  await db.department.deleteMany({ where: { id: { in: departmentIds } } })
  await app.close()
  await db.$disconnect()
})

describe('GET /portal/department', () => {
  it('chưa đăng nhập 401', async () => {
    expect((await call(null, 'GET', '/portal/department')).statusCode).toBe(401)
  })

  it('thành viên thấy ban mình, không lộ MSSV/email/SĐT', async () => {
    const response = await call('memberA', 'GET', '/portal/department')
    expect(response.statusCode).toBe(200)
    const body = response.json()
    expect(body.department).toMatchObject({ id: deptA, description: 'Mô tả A', zaloGroupUrl: 'https://zalo.me/g/nhom-a' })
    expect(body.canManage).toBe(false)
    // Trưởng ban đứng đầu dù tên xếp sau.
    expect(body.members).toMatchObject([
      { fullName: 'Người managerA', isLeader: true, skill: 'Thiết kế', newSince: null },
      { fullName: 'Người memberA', isLeader: false },
    ])
    expect(body.departments).toHaveLength(1)
    expect(response.body).not.toMatch(/studentId|email|phone/i)
  })

  it('quản lý canManage; BOARD chọn được mọi ban', async () => {
    expect((await call('managerA', 'GET', '/portal/department')).json().canManage).toBe(true)
    const response = await call('board', 'GET', `/portal/department?departmentId=${deptB}`)
    expect(response.statusCode).toBe(200)
    expect(response.json().department.id).toBe(deptB)
    expect(response.json().departments.length).toBeGreaterThanOrEqual(2)
  })

  it('người trong ban khớp với danh bạ: có bạn đang tạm nghỉ, không có tài khoản bị khóa hay cựu thành viên', async () => {
    const names = async () => (await call('memberB', 'GET', '/portal/department')).json().members.map((member: { fullName: string }) => member.fullName)
    const before = await names()
    const states = [{ memberStatus: 'PAUSED' }, { status: 'LOCKED' }, { memberStatus: 'ALUMNI' }] as const
    const added = await Promise.all(
      states.map((state, index) =>
        db.user.create({ data: { username: `dep-st${index}-${tag}`, email: `dep-st${index}-${tag}@test.local`, passwordHash: 'x', fullName: `Trạng thái ${index}`, departmentId: deptB, status: 'ACTIVE', ...state } }),
      ),
    )
    userIds.push(...added.map((user) => user.id))
    expect((await names()).filter((name: string) => !before.includes(name))).toEqual(['Trạng thái 0'])
  })

  it('từ chối: thành viên ban khác hỏi ban ngoài phạm vi nhận 404', async () => {
    expect((await call('memberB', 'GET', `/portal/department?departmentId=${deptA}`)).statusCode).toBe(404)
    expect((await call('managerA', 'GET', `/portal/department?departmentId=${deptB}`)).statusCode).toBe(404)
  })

  it('chưa vào ban nào: department null', async () => {
    const response = await call('loner', 'GET', '/portal/department')
    expect(response.statusCode).toBe(200)
    expect(response.json()).toEqual({ department: null, departments: [] })
  })

  it('họp ban sắp tới là buổi nội bộ gần nhất chưa xong, không lấy buổi công khai, buổi nháp, buổi đang hoãn hay buổi đã qua', async () => {
    const mk = (key: string, hours: number, fields: { audience?: 'PUBLIC' | 'DEPARTMENT'; status?: 'PUBLISHED' | 'DRAFT'; postponedAt?: Date } = {}) =>
      db.event.create({
        data: {
          title: `Buổi ${key}`, slug: `ev-${key}-${tag}`, description: 'x', eventType: 'Khác', status: 'PUBLISHED', audience: 'DEPARTMENT',
          departmentId: deptA, createdById: users.board.id,
          startAt: new Date(Date.now() + hours * 3_600_000), endAt: new Date(Date.now() + (hours + 1) * 3_600_000), ...fields,
        },
      })
    expect((await call('memberA', 'GET', '/portal/department')).json().nextMeeting).toBeNull()
    await Promise.all([mk('qua', -48), mk('cong-khai', 1, { audience: 'PUBLIC' }), mk('nhap', 2, { status: 'DRAFT' }), mk('hoan', 3, { postponedAt: new Date() }), mk('xa', 72), mk('gan', 24)])
    expect((await call('memberA', 'GET', '/portal/department')).json().nextMeeting.title).toBe('Buổi gan')
    expect((await call('board', 'GET', `/portal/department?departmentId=${deptA}`)).json().nextMeeting.title).toBe('Buổi gan')
  })
})

describe('việc của ban', () => {
  it('quản lý tạo, đánh dấu xong, lưu trữ; có audit', async () => {
    const created = await call('managerA', 'POST', '/portal/department/tasks', { departmentId: deptA, title: 'Poster Hackathon', dueAt: new Date(Date.now() + 86_400_000).toISOString() })
    expect(created.statusCode).toBe(201)
    const id = created.json().id as string
    expect((await call('memberA', 'GET', '/portal/department')).json().tasks.map((t: { id: string }) => t.id)).toContain(id)

    const done = await call('managerA', 'POST', `/portal/department/tasks/${id}/done`, { done: true })
    expect(done.statusCode).toBe(200)
    expect(done.json().doneAt).toBeTruthy()
    expect((await call('board', 'POST', `/portal/department/tasks/${id}/done`, { done: false })).json().doneAt).toBeNull()

    expect((await call('managerA', 'POST', `/portal/department/tasks/${id}/archive`)).statusCode).toBe(200)
    expect((await call('memberA', 'GET', '/portal/department')).json().tasks).toHaveLength(0)
    expect(await db.auditLog.count({ where: { actorId: users.managerA.id, action: { startsWith: 'department_task.' } } })).toBe(3)
  })

  it('từ chối tạo: 401, thành viên ban 403, ban khác 404, tiêu đề quá dài 422', async () => {
    const body = { departmentId: deptA, title: 'Việc' }
    expect((await call(null, 'POST', '/portal/department/tasks', body)).statusCode).toBe(401)
    expect((await call('memberA', 'POST', '/portal/department/tasks', body)).statusCode).toBe(403)
    expect((await call('memberB', 'POST', '/portal/department/tasks', body)).statusCode).toBe(404)
    expect((await call('managerA', 'POST', '/portal/department/tasks', { ...body, title: 'a'.repeat(201) })).statusCode).toBe(422)
  })

  it('việc của một buổi không sửa được qua đường việc của ban (404)', async () => {
    const startAt = new Date(Date.now() + 86_400_000)
    const event = await db.event.create({
      data: { title: 'Buổi', slug: `dep-task-${tag}`, description: '', eventType: 'Workshop', startAt, endAt: startAt, departmentId: deptA, createdById: users.board.id, tasks: { create: { title: 'Mượn ổ điện', createdById: users.board.id } } },
      include: { tasks: true },
    })
    const id = event.tasks[0]!.id
    expect((await call('managerA', 'POST', `/portal/department/tasks/${id}/done`, { done: true })).statusCode).toBe(404)
    expect((await call('board', 'POST', `/portal/department/tasks/${id}/archive`)).statusCode).toBe(404)
    expect(await db.departmentTask.findUniqueOrThrow({ where: { id } })).toMatchObject({ doneAt: null, archivedAt: null })
  })

  it('từ chối done/archive: thành viên ban 403, ban khác 404, việc đã lưu trữ 404', async () => {
    const id = (await call('managerA', 'POST', '/portal/department/tasks', { departmentId: deptA, title: 'Việc 2' })).json().id as string
    expect((await call('memberA', 'POST', `/portal/department/tasks/${id}/done`, { done: true })).statusCode).toBe(403)
    expect((await call('memberA', 'POST', `/portal/department/tasks/${id}/archive`)).statusCode).toBe(403)
    expect((await call('memberB', 'POST', `/portal/department/tasks/${id}/done`, { done: true })).statusCode).toBe(404)
    expect((await call('memberB', 'POST', `/portal/department/tasks/${id}/archive`)).statusCode).toBe(404)
    // Cùng một câu với mã không tồn tại, để không dò được việc của ban khác.
    for (const step of ['done', 'archive']) {
      const theirs = await call('memberB', 'POST', `/portal/department/tasks/${id}/${step}`, { done: true })
      const missing = await call('memberB', 'POST', `/portal/department/tasks/khong-co/${step}`, { done: true })
      expect(theirs.json()).toEqual(missing.json())
    }
    await call('managerA', 'POST', `/portal/department/tasks/${id}/archive`)
    expect((await call('managerA', 'POST', `/portal/department/tasks/${id}/archive`)).statusCode).toBe(404)
  })
})
