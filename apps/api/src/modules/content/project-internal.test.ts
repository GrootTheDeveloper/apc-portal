import { randomUUID } from 'node:crypto'

import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { buildApp } from '../../app.js'
import { loadConfig } from '../../config.js'
import { db } from '../../db/client.js'
import type { AuthUser } from '../auth/rbac.js'

// Phần Nội bộ của dự án, trên Postgres thật. Người gọi giả lập bằng header x-test-user như admin-projects.test.ts.
const tag = randomUUID().slice(0, 8)
const app = buildApp(loadConfig({ NODE_ENV: 'test' }))

type UserKey = 'board' | 'manager' | 'otherManager' | 'worker' | 'stranger' | 'left'
const users = {} as Record<UserKey, AuthUser>
app.addHook('onRequest', async (request) => {
  const key = request.headers['x-test-user'] as UserKey | undefined
  if (key) request.user = users[key]
})

let departmentIds: string[] = []
let projectId: string
let archivedId: string

const createUser = async (name: string, departmentId: string | null, roles: AuthUser['roles'] = [], status: 'ACTIVE' | 'PENDING_ACTIVATION' = 'ACTIVE'): Promise<AuthUser> => {
  const { id } = await db.user.create({
    data: { username: `noibo-${name}-${tag}`, email: `noibo-${name}-${tag}@test.local`, passwordHash: 'x', fullName: `Nội bộ ${name}`, mustChangePassword: false, status, departmentId, phoneNumber: null },
  })
  return { id, departmentId, roles }
}

const call = async (user: UserKey | null, method: 'GET' | 'POST' | 'PATCH', url: string, body?: object) => {
  const response = await app.inject({ method, url, ...(body ? { payload: body } : {}), headers: { origin: 'http://localhost:5173', ...(user ? { 'x-test-user': user } : {}) } })
  return { status: response.statusCode, body: response.json() }
}
const admin = (path: string, id = projectId) => `/admin/content/projects/${id}/${path}`
const internal = async (user: UserKey = 'board') => (await call(user, 'GET', admin('internal'))).body

beforeAll(async () => {
  await app.ready()
  const departments = await Promise.all(['a', 'b'].map((code) => db.department.create({ data: { name: `Ban nội bộ ${code}`, code: `noibo-${code}-${tag}` } })))
  departmentIds = departments.map((row) => row.id)
  const [a, b] = departmentIds as [string, string]
  users.board = await createUser('board', null, [{ role: 'BOARD', departmentId: null }])
  users.manager = await createUser('manager', a, [{ role: 'DEPARTMENT_MANAGER', departmentId: a }])
  users.otherManager = await createUser('otherManager', b, [{ role: 'DEPARTMENT_MANAGER', departmentId: b }])
  users.worker = await createUser('worker', b)
  users.stranger = await createUser('stranger', a)
  users.left = await createUser('left', b)
  const create = (status: 'DRAFT' | 'ARCHIVED') =>
    db.project.create({ data: { title: 'Dự án nội bộ', slug: `noibo-${status}-${tag}`, description: 'x', status, departmentId: a, createdById: users.board.id } })
  projectId = (await create('DRAFT')).id
  archivedId = (await create('ARCHIVED')).id
  await db.projectMember.createMany({
    data: [
      { projectId, userId: users.worker.id, part: 'Máy chấm bài' },
      { projectId, userId: users.left.id, leftAt: new Date() },
      { projectId: archivedId, userId: users.worker.id },
    ],
  })
})

afterAll(async () => {
  const mine = { startsWith: 'noibo-', endsWith: tag }
  await db.auditLog.deleteMany({ where: { actor: { username: mine } } })
  await db.project.deleteMany({ where: { slug: mine } })
  await db.user.deleteMany({ where: { username: mine } })
  await db.department.deleteMany({ where: { id: { in: departmentIds } } })
  await app.close()
  await db.$disconnect()
})

describe('ai mở được phần Nội bộ', () => {
  it('Ban Chủ nhiệm và trưởng ban phụ trách mở được; ban khác 404; thành viên thường 403', async () => {
    expect((await call('board', 'GET', admin('internal'))).status).toBe(200)
    expect((await call('manager', 'GET', admin('internal'))).status).toBe(200)
    expect((await call('otherManager', 'GET', admin('internal'))).status).toBe(404)
    expect((await call('worker', 'GET', admin('internal'))).status).toBe(403)
    expect((await call(null, 'GET', admin('internal'))).status).toBe(401)
  })

  it('trang của người làm: đang làm thì xem được bản rút gọn; người lạ và người đã rời nhận 404', async () => {
    const mine = await call('worker', 'GET', `/portal/projects/${projectId}`)
    expect(mine.status).toBe(200)
    expect(mine.body).toMatchObject({ canLog: true, me: { part: 'Máy chấm bài' } })
    expect(mine.body).not.toHaveProperty('internal')
    expect(mine.body).not.toHaveProperty('departmentId')
    expect(mine.body.members).toHaveLength(1)
    for (const user of ['stranger', 'left', 'otherManager'] as const) expect((await call(user, 'GET', `/portal/projects/${projectId}`)).status).toBe(404)
    expect((await call(null, 'GET', `/portal/projects/${projectId}`)).status).toBe(401)
  })
})

describe('mốc', () => {
  it('thêm, đánh dấu xong rồi bỏ đánh dấu', async () => {
    const added = await call('manager', 'POST', admin('milestones'), { title: 'Mở thử', date: '2026-11-01T00:00:00.000Z' })
    expect(added).toMatchObject({ status: 200, body: { title: 'Mở thử', doneAt: null } })
    const path = admin(`milestones/${added.body.id}`)
    expect((await call('manager', 'PATCH', path, { done: true })).body.doneAt).toEqual(expect.any(String))
    expect((await call('manager', 'PATCH', path, { done: false })).body.doneAt).toBeNull()
  })

  it('ban khác 404, thiếu tên 422, mốc của dự án khác 404, dự án đã cất 409', async () => {
    const body = { title: 'Mốc', date: '2026-11-01T00:00:00.000Z' }
    expect((await call('otherManager', 'POST', admin('milestones'), body)).status).toBe(404)
    expect((await call('board', 'POST', admin('milestones'), { ...body, title: ' ' })).status).toBe(422)
    expect((await call('board', 'POST', admin('milestones', archivedId), body)).status).toBe(409)
    const foreign = await db.projectMilestone.create({ data: { ...body, projectId: archivedId } })
    expect((await call('board', 'PATCH', admin(`milestones/${foreign.id}`), { done: true })).status).toBe(404)
  })
})

describe('người làm', () => {
  it('thêm người, sửa phần việc, rời nhóm rồi quay lại; mỗi bước có nhật ký hệ thống', async () => {
    const person = await createUser('moi', departmentIds[1]!)
    const path = admin(`members/${person.id}`)
    expect((await call('manager', 'POST', admin('members'), { userId: person.id, part: 'Giao diện' })).status).toBe(200)
    expect((await call('manager', 'POST', admin('members'), { userId: person.id })).status).toBe(409)
    expect((await call('manager', 'PATCH', path, { leftAt: '2026-12-01T00:00:00.000Z', doneItems: ['Trang đề bài'] })).status).toBe(200)
    expect((await internal()).members.find((member: { userId: string }) => member.userId === person.id)).toMatchObject({ part: 'Giao diện', doneItems: ['Trang đề bài'], leftAt: '2026-12-01T00:00:00.000Z' })
    expect((await call('manager', 'PATCH', path, { leftAt: null })).status).toBe(200)
    const changes = await db.auditLog.findMany({ where: { action: 'project.update_members', targetId: projectId }, orderBy: { createdAt: 'asc' }, select: { metadata: true } })
    expect(changes.map((row) => (row.metadata as { change: string }).change)).toEqual(['ADD', 'LEAVE', 'RETURN'])
  })

  it('không trả email, số điện thoại', async () => {
    const [member] = (await internal('manager')).members
    expect(Object.keys(member).sort()).toEqual(['avatarUrl', 'doneItems', 'fullName', 'isAlumnus', 'isMentor', 'leftAt', 'part', 'since', 'userId', 'web'])
  })

  it('từ chối: ban khác 404, tài khoản chưa dùng được 422, rời trước khi vào 422, người không ở trong nhóm 404', async () => {
    const pending = await createUser('cho', null, [], 'PENDING_ACTIVATION')
    expect((await call('otherManager', 'POST', admin('members'), { userId: users.stranger.id })).status).toBe(404)
    expect((await call('board', 'POST', admin('members'), { userId: pending.id })).status).toBe(422)
    expect((await call('board', 'PATCH', admin(`members/${users.worker.id}`), { since: '2026-11-01T00:00:00.000Z', leftAt: '2026-10-01T00:00:00.000Z' })).status).toBe(422)
    expect((await call('board', 'PATCH', admin(`members/${users.stranger.id}`), { part: 'x' })).status).toBe(404)
  })
})

describe('thông tin vận hành', () => {
  it('hai ô lưu riêng không xóa mất của nhau, không đổi updatedAt của phần web', async () => {
    const before = await db.project.findUniqueOrThrow({ where: { id: projectId }, select: { updatedAt: true } })
    const results = await Promise.all([
      call('manager', 'PATCH', admin('internal'), { repository: 'github.com/apc/du-an' }),
      call('board', 'PATCH', admin('internal'), { keeperId: users.worker.id, host: 'Máy chủ của CLB' }),
    ])
    expect(results.map((result) => result.status)).toEqual([200, 200])
    expect((await internal()).operations).toMatchObject({ repository: 'https://github.com/apc/du-an', host: 'Máy chủ của CLB', keeper: { id: users.worker.id }, backupKeeper: null })
    expect((await db.project.findUniqueOrThrow({ where: { id: projectId }, select: { updatedAt: true } })).updatedAt).toEqual(before.updatedAt)
  })

  it('người thay trùng người giữ hoặc link sai thì 422; ban khác 404', async () => {
    await call('board', 'PATCH', admin('internal'), { keeperId: users.worker.id })
    expect((await call('board', 'PATCH', admin('internal'), { backupKeeperId: users.worker.id })).status).toBe(422)
    expect((await call('board', 'PATCH', admin('internal'), { repository: 'javascript:alert(1)' })).status).toBe(422)
    expect((await call('otherManager', 'PATCH', admin('internal'), { host: 'x' })).status).toBe(404)
  })
})

describe('nhật ký', () => {
  const write = (user: UserKey | null, id = projectId, body = 'Tuần này nhóm sửa xong trang nộp bài.') => call(user, 'POST', `/portal/projects/${id}/logs`, { body })

  it('người đang làm và Ban Chủ nhiệm ghi được, dòng mới nằm trên', async () => {
    expect((await write('worker')).status).toBe(200)
    expect((await write('board', projectId, 'Ban Chủ nhiệm ghi thêm.')).status).toBe(200)
    const { logs } = await internal()
    expect(logs[0]).toMatchObject({ body: 'Ban Chủ nhiệm ghi thêm.', author: { fullName: 'Nội bộ board' } })
  })

  it('trưởng ban không ở trong nhóm 403; người lạ, người đã rời 404; chưa đăng nhập 401; để trống 422; dự án đã cất 404', async () => {
    expect((await write('manager')).status).toBe(403)
    expect((await write('stranger')).status).toBe(404)
    expect((await write('left')).status).toBe(404)
    expect((await write(null)).status).toBe(401)
    expect((await write('worker', projectId, '  ')).status).toBe(422)
    expect((await write('worker', archivedId)).status).toBe(404)
  })
})

describe('thêm người vô là hiện ra', () => {
  it('mới thêm thì chưa hiện; đồng ý riêng cho dự án là lên trang công khai, rút hay rời CLB thì mất', async () => {
    const newcomer = await createUser('newcomer', departmentIds[0]!)
    const slug = `noibo-web-${tag}`
    const { id } = await db.project.create({ data: { title: 'Dự án lên web', slug, description: 'x', status: 'PUBLISHED', publishedAt: new Date(), createdById: users.board.id } })
    expect((await call('board', 'POST', admin('members', id), { userId: newcomer.id })).status).toBeLessThan(300)
    const web = async () => (await call('board', 'GET', admin('internal', id))).body.members[0].web
    const names = async () => (await call(null, 'GET', `/public/projects/${slug}`)).body.members.map((member: { name: string }) => member.name)
    expect(await web()).toBe('NO_CONSENT')
    expect(await names()).toEqual([])

    await db.consentRecord.create({ data: { subjectType: 'USER', subjectId: newcomer.id, purpose: 'PUBLIC_NAME', targetType: 'PROJECT', targetId: id, policyVersion: 'thu' } })
    expect(await web()).toBe('SHOWN')
    expect(await names()).toEqual(['Nội bộ newcomer'])

    await db.user.update({ where: { id: newcomer.id }, data: { memberStatus: 'LEFT' } })
    expect(await web()).toBe('AWAY')
    expect(await names()).toEqual([])
    await db.user.update({ where: { id: newcomer.id }, data: { memberStatus: 'ACTIVE' } })
    await db.consentRecord.updateMany({ where: { subjectId: newcomer.id }, data: { revokedAt: new Date() } })
    expect(await web()).toBe('NO_CONSENT')
    expect(await names()).toEqual([])
    await db.consentRecord.deleteMany({ where: { subjectId: newcomer.id } })
    await db.project.delete({ where: { id } })
    await db.auditLog.deleteMany({ where: { targetId: id } })
    await db.user.delete({ where: { id: newcomer.id } })
  })
})
