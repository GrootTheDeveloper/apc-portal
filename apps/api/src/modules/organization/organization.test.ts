import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'

import { buildApp } from '../../app.js'
import { loadConfig } from '../../config.js'
import { db } from '../../db/client.js'
import type { AuthUser } from '../auth/rbac.js'
import { AUDIT_ACTIONS } from '../audit/service.js'
import { listAdminDepartments } from './service.js'

const config = loadConfig({ NODE_ENV: 'test' })
const ORIGIN = 'http://localhost:5173'
const tag = randomUUID().slice(0, 8)

type UserKey = 'board' | 'manager' | 'member'
const users = {} as Record<UserKey, AuthUser>
const userIds: string[] = []
const departmentIds: string[] = []
const postIds: string[] = []
const eventIds: string[] = []
const projectIds: string[] = []

let app: ReturnType<typeof buildApp>
let deptActive1 = ''
let deptActive2 = ''

async function get(user: UserKey | null, url: string) {
  return app.inject({
    method: 'GET',
    url,
    headers: user ? { 'x-test-user': user } : {},
  })
}

async function post(user: UserKey | null, url: string, payload?: Record<string, unknown>) {
  return app.inject({
    method: 'POST',
    url,
    ...(payload && { payload }),
    headers: { origin: ORIGIN, ...(user ? { 'x-test-user': user } : {}) },
  })
}

async function put(user: UserKey | null, url: string, payload?: Record<string, unknown>) {
  return app.inject({
    method: 'PUT',
    url,
    ...(payload && { payload }),
    headers: { origin: ORIGIN, ...(user ? { 'x-test-user': user } : {}) },
  })
}

async function patchReq(user: UserKey | null, url: string, payload?: Record<string, unknown>) {
  return app.inject({
    method: 'PATCH',
    url,
    ...(payload && { payload }),
    headers: { origin: ORIGIN, ...(user ? { 'x-test-user': user } : {}) },
  })
}

beforeAll(async () => {
  app = buildApp(config)
  app.addHook('onRequest', async (request) => {
    const key = request.headers['x-test-user'] as UserKey | undefined
    request.user = key && users[key] ? users[key] : null
  })
  await app.ready()

  // Đảm bảo SiteSetting singleton tồn tại với dữ liệu test
  await db.siteSetting.upsert({
    where: { id: 'singleton' },
    update: {
      info: {
        name: 'APC Test',
        description: 'Mô tả ban đầu',
        mission: 'Sứ mệnh ban đầu',
        contactEmail: 'contact@apc.test',
        fanpage: 'https://facebook.com/apc.test',
        officialLinks: [{ label: 'UMT', url: 'https://umt.edu.vn' }],
      },
      termEndsAt: new Date('2027-06-01T00:00:00Z'),
    },
    create: {
      id: 'singleton',
      info: {
        name: 'APC Test',
        description: 'Mô tả ban đầu',
        mission: 'Sứ mệnh ban đầu',
        contactEmail: 'contact@apc.test',
        fanpage: 'https://facebook.com/apc.test',
        officialLinks: [{ label: 'UMT', url: 'https://umt.edu.vn' }],
      },
      termEndsAt: new Date('2027-06-01T00:00:00Z'),
    },
  })

  // Tạo 2 ban mẫu
  const [d1, d2] = await Promise.all([
    db.department.create({
      data: {
        name: `Ban Chuyên Môn 1 ${tag}`,
        code: `bcm1-${tag}`,
        contactPoint: 'bcm1@test.local',
        status: 'ACTIVE',
        order: 10,
      },
    }),
    db.department.create({
      data: {
        name: `Ban Chuyên Môn 2 ${tag}`,
        code: `bcm2-${tag}`,
        contactPoint: 'bcm2@test.local',
        status: 'ACTIVE',
        order: 20,
      },
    }),
  ])
  deptActive1 = d1.id
  deptActive2 = d2.id
  departmentIds.push(d1.id, d2.id)

  // Tạo users
  const mkUser = async (key: UserKey, departmentId: string | null, roles: Array<{ role: any; departmentId: string | null }>) => {
    const user = await db.user.create({
      data: {
        username: `org-${key}-${tag}`,
        email: `org-${key}-${tag}@test.local`,
        passwordHash: 'khong-dung',
        fullName: `User ${key} ${tag}`,
        studentId: `SV${randomUUID().slice(0, 6)}`,
        departmentId,
        memberStatus: 'ACTIVE',
        mustChangePassword: false,
      },
    })
    userIds.push(user.id)
    users[key] = {
      id: user.id,
      departmentId,
      roles: [{ role: 'MEMBER', departmentId }, ...roles],
    }
    return user
  }

  await mkUser('board', null, [{ role: 'BOARD', departmentId: null }])
  await mkUser('manager', deptActive1, [{ role: 'DEPARTMENT_MANAGER', departmentId: deptActive1 }])
  await mkUser('member', deptActive1, [])
})

afterAll(async () => {
  if (postIds.length) await db.post.deleteMany({ where: { id: { in: postIds } } })
  if (eventIds.length) await db.event.deleteMany({ where: { id: { in: eventIds } } })
  if (projectIds.length) await db.project.deleteMany({ where: { id: { in: projectIds } } })
  if (userIds.length) {
    await db.auditLog.deleteMany({ where: { actorId: { in: userIds } } })
    await db.user.deleteMany({ where: { id: { in: userIds } } })
  }
  await db.auditLog.deleteMany({ where: { targetId: 'singleton' } })
  if (departmentIds.length) await db.department.deleteMany({ where: { id: { in: departmentIds } } })
  await app.close()
})

describe('T4 - Phân quyền quản trị thông tin APC', () => {
  it('Chưa đăng nhập gọi API admin nhận 401 unauthenticated', async () => {
    const res = await get(null, '/admin/organization/profile')
    expect(res.statusCode).toBe(401)
    expect(res.json().error).toBe('unauthenticated')
  })

  it('manager.a gọi API admin nhận 403 forbidden', async () => {
    const res = await get('manager', '/admin/organization/profile')
    expect(res.statusCode).toBe(403)
    expect(res.json().error).toBe('forbidden')

    const resDept = await get('manager', '/admin/organization/departments')
    expect(resDept.statusCode).toBe(403)

    const resFeatured = await get('manager', '/admin/organization/featured-content')
    expect(resFeatured.statusCode).toBe(403)
  })

  it('Mọi route BOARD: chưa đăng nhập 401, manager.a 403', async () => {
    const routes: [string, string][] = [
      ['GET', '/admin/organization/profile'],
      ['PUT', '/admin/organization/profile'],
      ['GET', '/admin/organization/departments'],
      ['POST', '/admin/organization/departments'],
      ['PUT', '/admin/organization/departments/order'],
      ['GET', `/admin/organization/departments/${deptActive1}`],
      ['PATCH', `/admin/organization/departments/${deptActive1}`],
      ['GET', '/admin/organization/featured-content'],
      ['PUT', '/admin/organization/featured-content'],
      ['POST', '/admin/organization/featured-content/preview'],
    ]
    for (const [method, url] of routes) {
      const send = (user: UserKey | null) =>
        method === 'GET' ? get(user, url) : method === 'POST' ? post(user, url, {}) : method === 'PUT' ? put(user, url, {}) : patchReq(user, url, {})
      expect((await send(null)).statusCode, `${method} ${url} chưa đăng nhập`).toBe(401)
      expect((await send('manager')).statusCode, `${method} ${url} manager`).toBe(403)
    }
  })
})

describe('T4 - Quản lý thông tin APC & termEndsAt (/admin/organization/profile)', () => {
  it('BOARD xem thông tin APC và termEndsAt', async () => {
    const res = await get('board', '/admin/organization/profile')
    expect(res.statusCode).toBe(200)
    const data = res.json()
    expect(data.name).toBe('APC Test')
    expect(data.termEndsAt).toBeTruthy()
  })

  it('Link javascript:... bị từ chối lưu (422 validation)', async () => {
    const res = await put('board', '/admin/organization/profile', {
      name: 'APC Hack',
      description: 'Mô tả',
      mission: 'Sứ mệnh',
      contactEmail: 'contact@apc.test',
      fanpage: 'javascript:alert(1)',
      officialLinks: [],
    })
    expect(res.statusCode).toBe(422)
  })

  it('Cập nhật thông tin APC & termEndsAt thành công, có ghi audit log và GET /public/about không lộ termEndsAt', async () => {
    const newTerm = new Date('2028-01-01T00:00:00.000Z').toISOString()
    const updateRes = await put('board', '/admin/organization/profile', {
      name: `APC Đổi Tên ${tag}`,
      description: 'Mô tả mới',
      mission: 'Sứ mệnh mới',
      contactEmail: 'new-contact@apc.test',
      fanpage: 'https://facebook.com/apc.updated',
      officialLinks: [{ label: 'Trang chủ UMT', url: 'https://umt.edu.vn' }],
      termEndsAt: newTerm,
    })
    expect(updateRes.statusCode).toBe(200)
    expect(updateRes.json().name).toBe(`APC Đổi Tên ${tag}`)
    // Người dùng chọn ngày 01/01/2028: nhiệm kỳ còn hiệu lực tới 23:59:59 ngày đó, giờ Việt Nam.
    expect(updateRes.json().termEndsAt).toBe('2028-01-01T16:59:59.000Z')

    // Kiểm tra dòng audit log được ghi
    const auditLog = await db.auditLog.findFirst({
      where: {
        action: AUDIT_ACTIONS.ORG_UPDATE_INFO,
        targetType: 'SITE_SETTING',
        targetId: 'singleton',
      },
      orderBy: { createdAt: 'desc' },
    })
    expect(auditLog).toBeTruthy()
    expect(auditLog?.actorId).toBe(users.board.id)

    // Kiểm tra GET /public/about không trả termEndsAt
    const aboutRes = await app.inject({ method: 'GET', url: '/public/about' })
    expect(aboutRes.statusCode).toBe(200)
    expect(aboutRes.json()).not.toHaveProperty('termEndsAt')
    expect(aboutRes.json().name).toBe(`APC Đổi Tên ${tag}`)
  })
})

describe('Năm bắt đầu, văn phòng, người phụ trách dữ liệu', () => {
  const base = { name: 'APC Test', description: 'Mô tả', mission: 'Sứ mệnh', contactEmail: 'contact@apc.test', fanpage: 'https://facebook.com/apc.test', officialLinks: [] }
  const about = async () => (await app.inject({ method: 'GET', url: '/public/about' })).json()

  it('lưu xong thì hiện ở /public/about; lần lưu không gửi các mục này thì giữ nguyên', async () => {
    const office = { name: 'Phòng thử', address: 'Tòa nhà thử' }
    const saved = await put('board', '/admin/organization/profile', {
      ...base,
      foundedYear: 2020,
      office,
      privacyContacts: [{ userId: users.member.id, label: 'Người phụ trách' }],
    })
    expect(saved.statusCode).toBe(200)
    expect(saved.json()).toMatchObject({ foundedYear: 2020, office, privacyContacts: [{ userId: users.member.id, label: 'Người phụ trách' }] })
    expect((await put('board', '/admin/organization/profile', base)).statusCode).toBe(200)

    // Chưa đồng ý công khai tên thì chỉ hiện vai, không lộ id.
    expect(await about()).toMatchObject({ foundedYear: 2020, office })
    expect((await about()).privacyContacts).toEqual([{ label: 'Người phụ trách', name: null }])
    const consent = await db.consentRecord.create({
      data: { subjectType: 'USER', subjectId: users.member.id, purpose: 'PUBLIC_NAME', policyVersion: 'test' },
    })
    expect((await about()).privacyContacts).toEqual([{ label: 'Người phụ trách', name: `User member ${tag}` }])
    await db.consentRecord.delete({ where: { id: consent.id } })
  })

  it('năm sai hoặc người không có trong CLB: 422', async () => {
    expect((await put('board', '/admin/organization/profile', { ...base, foundedYear: 99 })).statusCode).toBe(422)
    const res = await put('board', '/admin/organization/profile', { ...base, privacyContacts: [{ userId: 'khong-ton-tai', label: 'Người phụ trách' }] })
    expect(res.statusCode).toBe(422)
  })

  it('người phụ trách tạm nghỉ không làm kẹt các ô khác; chọn mới người tạm nghỉ thì vẫn 422; nhật ký ghi ai thay ai', async () => {
    const url = '/admin/organization/profile'
    const owner = [{ userId: users.member.id, label: 'Người phụ trách' }]
    const next = [{ userId: users.manager.id, label: 'Người phụ trách' }]
    await put('board', url, { ...base, privacyContacts: owner })
    await db.user.update({ where: { id: users.member.id }, data: { memberStatus: 'PAUSED' } })
    try {
      expect((await put('board', url, { ...base, description: 'Mô tả khác', privacyContacts: owner })).statusCode).toBe(200)
      expect((await put('board', url, { ...base, privacyContacts: next })).statusCode).toBe(200)
      const log = await db.auditLog.findFirstOrThrow({ where: { action: AUDIT_ACTIONS.ORG_UPDATE_INFO, actorId: users.board.id }, orderBy: { createdAt: 'desc' } })
      expect(log.metadata).toMatchObject({ privacyContacts: { before: owner, after: next } })
      expect((await put('board', url, { ...base, privacyContacts: owner })).statusCode).toBe(422)
    } finally {
      await db.user.update({ where: { id: users.member.id }, data: { memberStatus: 'ACTIVE' } })
    }
  })

  it('hai người cùng sửa: người lưu sau dựa trên bản cũ nhận 409, bản của người trước còn nguyên', async () => {
    const url = '/admin/organization/profile'
    const { updatedAt } = (await get('board', url)).json()
    const first = await put('board', url, { ...base, description: 'Bản của người trước', updatedAt })
    expect(first.statusCode).toBe(200)
    const late = await put('board', url, { ...base, description: 'Bản của người sau', updatedAt })
    expect(late.statusCode).toBe(409)
    expect((await get('board', url)).json().description).toBe('Bản của người trước')
    // Lưu tiếp bằng mốc vừa nhận thì được.
    expect((await put('board', url, { ...base, updatedAt: first.json().updatedAt })).statusCode).toBe(200)
  })

  it('dòng "Hợp với bạn" của ban hiện ở /public/about', async () => {
    const res = await patchReq('board', `/admin/organization/departments/${deptActive1}`, { fitFor: '  Hợp với bạn thích thử.  ' })
    expect(res.json().fitFor).toBe('Hợp với bạn thích thử.')
    expect((await about()).departments.find((dept: { id: string }) => dept.id === deptActive1)).toMatchObject({ fitFor: 'Hợp với bạn thích thử.', memberCount: 2 })
  })
})

describe('T4 - Trưởng ban (/admin/organization/departments)', () => {
  it('Ban không tồn tại trả 404; đổi thứ tự với id lạ hoặc trùng trả 422', async () => {
    expect((await get('board', '/admin/organization/departments/khong-ton-tai')).statusCode).toBe(404)
    expect((await patchReq('board', '/admin/organization/departments/khong-ton-tai', { name: 'Ban X' })).statusCode).toBe(404)
    expect((await put('board', '/admin/organization/departments/order', { departmentIds: [deptActive1, 'khong-ton-tai'] })).statusCode).toBe(422)
    expect((await put('board', '/admin/organization/departments/order', { departmentIds: [deptActive1, deptActive1] })).statusCode).toBe(422)
  })

  it('Khôi phục ban đã lưu trữ trùng tên ban đang hoạt động trả 409; tên được trim', async () => {
    const active = await db.department.findUniqueOrThrow({ where: { id: deptActive1 } })
    const archived = await db.department.create({ data: { name: active.name, code: `arch-${tag}`, status: 'ARCHIVED' } })
    departmentIds.push(archived.id)
    expect((await patchReq('board', `/admin/organization/departments/${archived.id}`, { status: 'ACTIVE' })).statusCode).toBe(409)
    expect((await patchReq('board', `/admin/organization/departments/${deptActive2}`, { name: `${active.name}  ` })).statusCode).toBe(409)
  })

  it('Tạo ban trùng tên một ban đang hoạt động bị từ chối (409 Conflict)', async () => {
    const res = await post('board', '/admin/organization/departments', {
      name: `Ban Chuyên Môn 1 ${tag}`, // Trùng với deptActive1
      contactPoint: 'test@dup.com',
    })
    expect(res.statusCode).toBe(409)
    expect(res.json().error).toBe('conflict')
  })

  it('Tạo ban mới thành công có ghi audit log', async () => {
    const res = await post('board', '/admin/organization/departments', {
      name: `Ban Mới ${tag}`,
      description: 'Mô tả ban mới',
      contactPoint: 'newdept@test.local',
    })
    expect(res.statusCode).toBe(200)
    const dept = res.json()
    departmentIds.push(dept.id)
    expect(dept.name).toBe(`Ban Mới ${tag}`)

    const auditLog = await db.auditLog.findFirst({
      where: {
        action: AUDIT_ACTIONS.ORG_UPDATE_DEPARTMENTS,
        targetType: 'DEPARTMENT',
        targetId: dept.id,
      },
      orderBy: { createdAt: 'desc' },
    })
    expect(auditLog).toBeTruthy()
  })

  it('link nhóm Zalo và mô tả công việc: tự thêm https, sai thì 422, không ra trang công khai, nhật ký không chép link', async () => {
    const url = `/admin/organization/departments/${deptActive1}`
    const saved = await patchReq('board', url, { zaloGroupUrl: `zalo.me/g/${tag}`, jobDescriptionUrl: 'https://drive.example.com/mo-ta' })
    expect(saved.json()).toMatchObject({ zaloGroupUrl: `https://zalo.me/g/${tag}`, jobDescriptionUrl: 'https://drive.example.com/mo-ta' })
    for (const zaloGroupUrl of ['javascript:alert(1)', 'chua co link']) {
      const bad = await patchReq('board', url, { zaloGroupUrl })
      expect(bad.statusCode, zaloGroupUrl).toBe(422)
      expect(bad.json().issues[0].path).toEqual(['zaloGroupUrl'])
    }
    expect((await patchReq('board', url, { description: 'a'.repeat(121) })).statusCode).toBe(422)
    expect((await app.inject({ method: 'GET', url: '/public/about' })).body).not.toContain(`zalo.me/g/${tag}`)
    expect(JSON.stringify(await db.auditLog.findMany({ where: { targetId: deptActive1 } }))).not.toContain(`zalo.me/g/${tag}`)
    expect((await patchReq('board', url, { zaloGroupUrl: '' })).json().zaloGroupUrl).toBeNull()
  })

  it('danh sách kèm trưởng ban đang giữ vai và Ban Chủ nhiệm; vai đã thu hồi thì không hiện', async () => {
    const role = (userId: string, name: 'DEPARTMENT_MANAGER' | 'BOARD', departmentId: string | null, status: 'ACTIVE' | 'REVOKED' = 'ACTIVE') =>
      db.userRole.create({ data: { userId, role: name, departmentId, status, startsAt: new Date(Date.now() - 1000), reason: 'Thử', grantedById: users.board.id } })
    await db.user.updateMany({ where: { id: { in: userIds } }, data: { status: 'ACTIVE' } })
    await role(users.manager.id, 'DEPARTMENT_MANAGER', deptActive1)
    await role(users.member.id, 'DEPARTMENT_MANAGER', deptActive1, 'REVOKED')
    await role(users.board.id, 'BOARD', null)

    const data = (await get('board', '/admin/organization/departments')).json()
    expect(data.year).toBe(data.current)
    const dept = data.departments.find((item: { id: string }) => item.id === deptActive1)
    expect(dept).toMatchObject({ activeMemberCount: 2, leaders: [{ id: users.manager.id, fullName: `User manager ${tag}`, avatarUrl: null }] })
    expect(data.board.map((person: { id: string }) => person.id)).toContain(users.board.id)
    expect(JSON.stringify(data)).not.toContain(`org-manager-${tag}@test.local`)
    expect((await get('board', `/admin/organization/departments/${deptActive1}`)).json().leaders).toHaveLength(1)
    await db.userRole.deleteMany({ where: { userId: { in: userIds } } })
  })

  it('năm cũ lấy người của năm đó, không lấy người đang giữ vai; năm sai dạng 422', async () => {
    const year = 2001 // không năm nào khác dùng
    await db.clubYear.create({ data: { startYear: year, isManual: true } })
    await db.clubYearOfficer.createMany({
      data: [
        { year, position: 'DEPARTMENT_HEAD', departmentId: deptActive1, fullName: `Trưởng cũ ${tag}` },
        { year, position: 'CHAIR', fullName: `Chủ nhiệm cũ ${tag}` },
      ],
    })
    await db.clubYearMember.create({ data: { year, userId: users.member.id, departmentId: deptActive1 } })
    try {
      const data = (await get('board', `/admin/organization/departments?year=${year}`)).json()
      expect(data.departments).toHaveLength(1)
      expect(data.departments[0]).toMatchObject({ id: deptActive1, activeMemberCount: 1, leaders: [{ fullName: `Trưởng cũ ${tag}` }] })
      expect(data.board).toMatchObject([{ fullName: `Chủ nhiệm cũ ${tag}` }])
    } finally {
      await db.clubYearMember.deleteMany({ where: { year } })
      await db.clubYearOfficer.deleteMany({ where: { year } })
      await db.clubYear.delete({ where: { startYear: year } })
    }
    expect((await get('board', '/admin/organization/departments?year=abc')).statusCode).toBe(422)
  })

  it('qua 01/09 mà chưa sang năm: năm đang chạy vẫn hiện người đang có, không thành trang năm cũ trống', async () => {
    const { startYear: year } = await db.clubYear.findFirstOrThrow({ where: { status: 'RUNNING' } })
    vi.useFakeTimers({ now: new Date(`${year + 1}-09-15T00:00:00Z`), toFake: ['Date'] })
    try {
      const data = await listAdminDepartments({ year })
      expect(data).toMatchObject({ year, current: year })
      expect(data.departments.map((item) => item.id)).toContain(deptActive1)
    } finally {
      vi.useRealTimers()
    }
  })

  it('Đổi thứ tự ban thì /about hiện đúng thứ tự mới', async () => {
    // Đảo thứ tự: deptActive2 lên trước deptActive1
    const res = await put('board', '/admin/organization/departments/order', {
      departmentIds: [deptActive2, deptActive1],
    })
    expect(res.statusCode).toBe(200)

    const aboutRes = await app.inject({ method: 'GET', url: '/public/about' })
    const depts = aboutRes.json().departments as Array<{ id: string; order: number }>
    const index1 = depts.findIndex((d) => d.id === deptActive1)
    const index2 = depts.findIndex((d) => d.id === deptActive2)
    expect(index2).toBeLessThan(index1)
  })

  it('Không lưu trữ được ban còn thành viên đang hoạt động; thông báo trả 409 kèm danh sách thành viên (FLOW-24)', async () => {
    // deptActive1 có thành viên users.member (memberStatus = 'ACTIVE')
    const res = await patchReq('board', `/admin/organization/departments/${deptActive1}`, {
      status: 'ARCHIVED',
    })
    expect(res.statusCode).toBe(409)
    const body = res.json()
    expect(body.error).toBe('conflict')
    expect(body.message).toContain('bạn đang hoạt động')
    expect(Array.isArray(body.members)).toBe(true)
    expect(body.members.some((m: { id: string }) => m.id === users.member.id)).toBe(true)
    expect(Object.keys(body.members[0]).sort()).toEqual(['fullName', 'id'])
  })

  it('Lưu trữ ban không có thành viên hoạt động thành công', async () => {
    // deptActive2 không có thành viên
    const res = await patchReq('board', `/admin/organization/departments/${deptActive2}`, {
      status: 'ARCHIVED',
    })
    expect(res.statusCode).toBe(200)
    expect(res.json().status).toBe('ARCHIVED')
  })
})

describe('T4 - API GET /public/home & QĐ-4, BR-11', () => {
  let post1Id: string
  let event1Id: string
  let project1Id: string

  beforeAll(async () => {
    // Tạo 2 bài viết công khai
    const post1 = await db.post.create({
      data: {
        title: `Bài viết A ${tag}`,
        slug: `post-a-${tag}`,
        summary: 'Tóm tắt bài A',
        content: 'Nội dung bài A',
        category: 'Tin CLB',
        status: 'PUBLISHED',
        scope: 'PUBLIC',
        authorId: users.board.id,
        publishedAt: new Date(Date.now() - 3600000),
      },
    })
    const post2 = await db.post.create({
      data: {
        title: `Bài viết B ${tag}`,
        slug: `post-b-${tag}`,
        summary: 'Tóm tắt bài B',
        content: 'Nội dung bài B',
        category: 'Tin tức',
        status: 'PUBLISHED',
        scope: 'PUBLIC',
        authorId: users.board.id,
        publishedAt: new Date(),
      },
    })
    post1Id = post1.id
    postIds.push(post1.id, post2.id)

    // Tạo sự kiện sắp diễn ra
    const event1 = await db.event.create({
      data: {
        title: `Sự kiện Sắp tới ${tag}`,
        slug: `evt-upcoming-${tag}`,
        description: 'Mô tả sự kiện',
        eventType: 'Workshop',
        status: 'PUBLISHED',
        audience: 'PUBLIC',
        startAt: new Date(Date.now() + 86400000),
        endAt: new Date(Date.now() + 90000000),
        createdById: users.board.id,
      },
    })
    event1Id = event1.id
    eventIds.push(event1.id)

    // Tạo dự án công khai
    const project1 = await db.project.create({
      data: {
        title: `Dự án A ${tag}`,
        slug: `project-a-${tag}`,
        description: 'Mô tả dự án',
        status: 'PUBLISHED',
        publishedAt: new Date(),
        createdById: users.board.id,
      },
    })
    project1Id = project1.id
    projectIds.push(project1.id)
  })

  it('Chưa chọn nội dung nổi bật: trang chủ hiện các mục mới nhất đang công khai (QĐ-4)', async () => {
    // Xóa cấu hình featured trong siteSetting
    const current = await db.siteSetting.findUnique({ where: { id: 'singleton' } })
    const info = (current?.info as Record<string, unknown>) ?? {}
    delete info.featured
    await db.siteSetting.update({ where: { id: 'singleton' }, data: { info: info as any } })

    const res = await app.inject({ method: 'GET', url: '/public/home' })
    expect(res.statusCode).toBe(200)
    const data = res.json()
    expect(data.news.length).toBeGreaterThanOrEqual(1)
    expect(data.events.length).toBeGreaterThanOrEqual(1)
    expect(data.projects.length).toBeGreaterThanOrEqual(1)
  })

  it('Chọn một bài nổi bật thì bài đó hiện trên trang chủ; gỡ bài đó thì quay về mục mới nhất (BR-11, QĐ-4)', async () => {
    // 1. Board chọn post1 làm nổi bật (dù post2 mới hơn)
    const selectRes = await put('board', '/admin/organization/featured-content', {
      postIds: [post1Id],
      eventIds: [event1Id],
      projectIds: [project1Id],
    })
    expect(selectRes.statusCode).toBe(200)

    // Trang chủ phải trả post1 ở vị trí đầu tiên
    const homeRes1 = await app.inject({ method: 'GET', url: '/public/home' })
    expect(homeRes1.statusCode).toBe(200)
    const data1 = homeRes1.json()
    expect(data1.news[0].id).toBe(post1Id)

    // 2. Chuyển post1 sang DRAFT (bị gỡ khỏi công khai)
    await db.post.update({ where: { id: post1Id }, data: { status: 'DRAFT' } })

    // Trang chủ tự động bỏ qua post1 và quay về mục mới nhất đang công khai (post2)
    const homeRes2 = await app.inject({ method: 'GET', url: '/public/home' })
    expect(homeRes2.statusCode).toBe(200)
    const data2 = homeRes2.json()
    // Chạy cả bộ test thì có thể có bài công khai khác mới hơn post2, nên chỉ kiểm post1 đã bị bỏ.
    expect(data2.news.map((n: { id: string }) => n.id)).not.toContain(post1Id)
    expect(data2.news.length).toBeGreaterThan(0)
  })

  it('sự kiện kèm sức chứa và số chỗ đã giữ, không tính lượt đã hủy, không lộ phần nội bộ', async () => {
    const registrationOpensAt = new Date(Date.now() - 3_600_000)
    const registrationClosesAt = new Date(Date.now() - 60_000)
    await db.event.update({
      where: { id: event1Id },
      data: { capacity: 10, groupUrl: 'https://zalo.me/g/noi-bo', onlineUrl: 'https://meet.test/phong-kin', allowGuestRegistration: true, registrationOpensAt, registrationClosesAt },
    })
    await put('board', '/admin/organization/featured-content', { postIds: [], eventIds: [event1Id], projectIds: [] })
    await db.eventRegistration.createMany({
      data: [
        { eventId: event1Id, userId: users.member.id, registrationCode: `a-${tag}` },
        { eventId: event1Id, userId: users.manager.id, registrationCode: `b-${tag}`, status: 'CANCELLED' },
      ],
    })
    const res = await app.inject({ method: 'GET', url: '/public/home' })
    expect(res.json().events[0]).toMatchObject({
      id: event1Id,
      capacity: 10,
      registeredCount: 1,
      isOnline: true,
      allowGuestRegistration: true,
      registrationOpensAt: registrationOpensAt.toISOString(),
      registrationClosesAt: registrationClosesAt.toISOString(),
    })
    expect(res.body).not.toContain('meet.test')
    expect(res.body).not.toContain('zalo.me/g/noi-bo')
    expect(res.json().events[0]).not.toHaveProperty('_count')
    await db.eventRegistration.deleteMany({ where: { eventId: event1Id } })
  })

  it('sự kiện nổi bật đã qua, tạm hoãn hay đã hủy thì nhường chỗ, và không chọn lại được', async () => {
    const home = async () => (await app.inject({ method: 'GET', url: '/public/home' })).json().events.map((event: { id: string }) => event.id)
    const running = await db.event.findUniqueOrThrow({ where: { id: event1Id } })
    const selection = { postIds: [], eventIds: [event1Id], projectIds: [] }
    expect((await put('board', '/admin/organization/featured-content', selection)).statusCode).toBe(200)
    expect((await home())[0]).toBe(event1Id)
    try {
      for (const data of [
        { startAt: new Date(Date.now() - 7_200_000), endAt: new Date(Date.now() - 3_600_000) },
        { postponedAt: new Date() },
        { status: 'CANCELLED' as const },
      ]) {
        await db.event.update({ where: { id: event1Id }, data })
        expect(await home()).not.toContain(event1Id)
        expect((await get('board', '/admin/organization/featured-content')).json().selected.eventIds).toEqual([])
        expect((await put('board', '/admin/organization/featured-content', selection)).statusCode).toBe(409)
        await db.event.update({ where: { id: event1Id }, data: { startAt: running.startAt, endAt: running.endAt, postponedAt: null, status: 'PUBLISHED' } })
      }
    } finally {
      await db.event.update({ where: { id: event1Id }, data: { startAt: running.startAt, endAt: running.endAt, postponedAt: null, status: 'PUBLISHED' } })
    }
  })

  it('xem trước hiện lựa chọn đang đánh dấu, không lưu gì; mục không công khai thì bỏ qua', async () => {
    const send = (user: 'board' | 'member', selection: Record<string, unknown>) => post(user, '/admin/organization/featured-content/preview', selection)
    const other = await db.project.create({
      data: { title: `Dự án B ${tag}`, slug: `project-b-${tag}`, description: 'Mô tả', status: 'PUBLISHED', publishedAt: new Date(0), order: -9999, createdById: users.board.id },
    })
    projectIds.push(other.id)
    const addPost = (suffix: string, status: 'PUBLISHED' | 'DRAFT') =>
      db.post.create({ data: { title: `Bài ${suffix} ${tag}`, slug: `preview-${suffix}-${tag}`, content: 'x', summary: 'x', category: 'Tin CLB', scope: 'PUBLIC', status, publishedAt: new Date(0), authorId: users.board.id } })
    const latest = postIds[1]!
    const [chosen, hidden] = [await addPost('chon', 'PUBLISHED'), await addPost('nhap', 'DRAFT')]
    postIds.push(chosen.id, hidden.id)
    await put('board', '/admin/organization/featured-content', { postIds: [latest], eventIds: [event1Id] })

    expect((await send('member', { postIds: [chosen.id] })).statusCode).toBe(403)
    const preview = await send('board', { postIds: [hidden.id, chosen.id] })
    expect(preview.statusCode).toBe(200)
    expect(preview.json().news.map((item: { id: string }) => item.id)).toEqual([chosen.id])
    expect(preview.body).not.toContain(hidden.id)
    const home = (await app.inject({ method: 'GET', url: '/public/home' })).json()
    expect(home.news.map((item: { id: string }) => item.id)).toEqual([latest])
    // Dự án theo thứ tự xếp ở trang Dự án, không theo lựa chọn nào.
    for (const { projects } of [preview.json(), home]) expect(projects[0].id).toBe(other.id)
    await db.project.update({ where: { id: other.id }, data: { order: 0 } })
  })

  it('Mục đã chọn bị gỡ công khai không còn trong selected, lưu lại không bị 409 (BR-11)', async () => {
    // post1 đã bị gỡ ở test trước nhưng vẫn nằm trong cấu hình đã lưu.
    await db.post.update({ where: { id: post1Id }, data: { status: 'DRAFT' } })
    const res = await get('board', '/admin/organization/featured-content')
    expect(res.statusCode).toBe(200)
    const { selected } = res.json()
    expect(selected.postIds).not.toContain(post1Id)
    expect(selected.eventIds).toContain(event1Id)

    const save = await put('board', '/admin/organization/featured-content', selected)
    expect(save.statusCode).toBe(200)
  })

  it('Từ chối chọn nội dung không công khai vào featured-content (409 Conflict)', async () => {
    // Đảm bảo post1 đang ở trạng thái DRAFT
    await db.post.update({ where: { id: post1Id }, data: { status: 'DRAFT' } })

    const res = await put('board', '/admin/organization/featured-content', {
      postIds: [post1Id],
      eventIds: [],
      projectIds: [],
    })
    expect(res.statusCode).toBe(409)
    expect(res.json().message).toContain('Có bài viết không còn công khai')
  })
})
