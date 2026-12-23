import { randomUUID } from 'node:crypto'

import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { buildApp } from '../../app.js'
import { loadConfig } from '../../config.js'
import { db } from '../../db/client.js'
import { schoolYearOf } from '../../lib/clubYear.js'
import type { AuthUser } from '../auth/rbac.js'

/**
 * Test tích hợp cho /admin/content/posts (Task C3.1).
 * Dùng hook onRequest x-test-user để giả lập auth — tương tự files.test.ts.
 * Postgres thật; mỗi run dùng tag UUID riêng để tránh va chạm.
 */

const ORIGIN = 'http://localhost:5173'
const tag = randomUUID().slice(0, 8)
const config = loadConfig({ NODE_ENV: 'test' })

// ─── DỮ LIỆU NGƯỜI DÙNG TEST ─────────────────────────────────────────────────

type UserKey = 'board' | 'media' | 'manager' | 'otherManager' | 'member'

let dept1Id: string   // ban của manager
let dept2Id: string   // ban của otherManager
let mediaDeptId: string
const users = {} as Record<UserKey, AuthUser>
const createdUserIds: string[] = []
const createdDeptIds: string[] = []
const createdPostIds: string[] = []
const createdConsentIds: string[] = []

// ─── APP TEST (inject x-test-user) ───────────────────────────────────────────

const app = buildApp(config)
app.addHook('onRequest', async (request) => {
  const key = request.headers['x-test-user'] as UserKey | undefined
  if (key && users[key]) request.user = users[key]
})

// ─── HELPERS ─────────────────────────────────────────────────────────────────

/** Tạo user tối giản trong DB, trả AuthUser cho hook. */
async function createUser(
  suffix: string,
  departmentId: string | null,
): Promise<AuthUser> {
  const user = await db.user.create({
    data: {
      username: `admpost-${suffix}-${tag}`,
      email: `admpost-${suffix}-${tag}@test.local`,
      passwordHash: 'dummy',
      fullName: `Test ${suffix}`,
      mustChangePassword: false,
      status: 'ACTIVE',
      departmentId,
    },
  })
  createdUserIds.push(user.id)
  return { id: user.id, departmentId, roles: [] }
}

/** Tạo department tối giản. */
async function createDept(code: string) {
  const dept = await db.department.create({
    data: { name: `Dept ${code} ${tag}`, code: `${code}-${tag}` },
  })
  createdDeptIds.push(dept.id)
  return dept
}

/** Tạo bài viết trực tiếp qua DB. */
async function seedPost(opts: {
  authorId: string
  departmentId?: string | null
  status?: 'DRAFT' | 'PUBLISHED' | 'ARCHIVED'
  scope?: 'PUBLIC' | 'INTERNAL'
  audience?: 'ALL' | 'DEPARTMENT' | 'ROLES'
  audienceDepartmentId?: string | null
  audienceRoles?: ('MEMBER' | 'DEPARTMENT_MANAGER' | 'BOARD' | 'TECH_ADMIN')[]
}) {
  const suffix = randomUUID().slice(0, 6)
  const post = await db.post.create({
    data: {
      title: `Post ${suffix}`,
      slug: `post-${suffix}-${tag}`,
      summary: 'Tóm tắt test',
      content: 'Nội dung test',
      category: 'Kiểm thử',
      status: opts.status ?? 'DRAFT',
      scope: opts.scope ?? 'PUBLIC',
      audience: opts.audience ?? null,
      audienceDepartmentId: opts.audienceDepartmentId ?? null,
      audienceRoles: opts.audienceRoles ?? [],
      authorId: opts.authorId,
      departmentId: opts.departmentId ?? null,
      publishedAt: opts.status === 'PUBLISHED' ? new Date() : null,
    },
  })
  createdPostIds.push(post.id)
  return post
}

/** Inject helper dùng chung, tự gán origin và x-test-user. */
async function req(
  method: 'GET' | 'POST' | 'PATCH' | 'DELETE',
  url: string,
  user: UserKey | null,
  body?: unknown,
) {
  // Dùng any để tránh lỗi type phức tạp của Fastify inject overload (void & Promise & Chain)
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const res = await (app.inject as any)({
    method,
    url,
    ...(body !== undefined ? { payload: JSON.stringify(body) } : {}),
    headers: {
      origin: ORIGIN,
      'content-type': 'application/json',
      ...(user ? { 'x-test-user': user } : {}),
    },
  })
  return res as { statusCode: number; json: () => any }
}


// ─── SETUP / TEARDOWN ────────────────────────────────────────────────────────

beforeAll(async () => {
  await app.ready()

  // Tạo 2 ban
  const dept1 = await createDept('D1')
  const dept2 = await createDept('D2')
  dept1Id = dept1.id
  dept2Id = dept2.id

  // Tạo users
  const boardRaw = await createUser('board', null)
  const managerRaw = await createUser('manager', dept1Id)
  const otherManagerRaw = await createUser('other-mgr', dept2Id)
  const memberRaw = await createUser('member', dept1Id)

  // Gán roles (AuthUser dùng trong hook, không cần ghi DB cho test)
  users.board = {
    ...boardRaw,
    roles: [{ role: 'BOARD', departmentId: null }],
  }
  users.manager = {
    ...managerRaw,
    departmentId: dept1Id,
    roles: [
      { role: 'MEMBER', departmentId: dept1Id },
      { role: 'DEPARTMENT_MANAGER', departmentId: dept1Id },
    ],
  }
  users.otherManager = {
    ...otherManagerRaw,
    departmentId: dept2Id,
    roles: [
      { role: 'MEMBER', departmentId: dept2Id },
      { role: 'DEPARTMENT_MANAGER', departmentId: dept2Id },
    ],
  }
  // Trưởng ban Truyền thông: departmentCode là thứ mở quyền đăng bài công khai.
  const media = await createDept('MEDIA')
  mediaDeptId = media.id
  users.media = {
    ...(await createUser('media', media.id)),
    roles: [{ role: 'DEPARTMENT_MANAGER', departmentId: media.id, departmentCode: 'truyen-thong' }],
  }
  users.member = {
    ...memberRaw,
    departmentId: dept1Id,
    roles: [{ role: 'MEMBER', departmentId: dept1Id }],
  }
})

afterAll(async () => {
  // Xóa theo thứ tự phụ thuộc
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const anyDb = db as any
  await anyDb.consentRecord?.deleteMany({ where: { id: { in: createdConsentIds } } })
  await anyDb.auditLog?.deleteMany({ where: { targetType: 'POST', targetId: { in: createdPostIds } } })
  await db.feedPost.deleteMany({ where: { newsPostId: { in: createdPostIds } } })
  await db.post.deleteMany({ where: { id: { in: createdPostIds } } })
  await db.event.deleteMany({ where: { createdById: { in: createdUserIds } } })
  await db.storedFile.deleteMany({ where: { uploadedById: { in: createdUserIds } } })
  await db.user.deleteMany({ where: { id: { in: createdUserIds } } })
  await db.department.deleteMany({ where: { id: { in: createdDeptIds } } })
  await app.close()
  await db.$disconnect()
})

// ─── GET /admin/content/posts ─────────────────────────────────────────────────

describe('GET /admin/content/posts', () => {
  it('401 khi không đăng nhập', async () => {
    const res = await req('GET', '/admin/content/posts', null)
    expect(res.statusCode).toBe(401)
    expect(res.json().error).toBe('unauthenticated')
  })

  it('403 khi MEMBER thường gọi', async () => {
    const res = await req('GET', '/admin/content/posts', 'member')
    expect(res.statusCode).toBe(403)
    expect(res.json().error).toBe('forbidden')
  })

  it('BOARD thấy tất cả bài (bao gồm bài của ban khác)', async () => {
    await seedPost({ authorId: users.board.id, departmentId: dept1Id })
    await seedPost({ authorId: users.manager.id, departmentId: dept1Id })

    const res = await req('GET', '/admin/content/posts', 'board')
    expect(res.statusCode).toBe(200)
    const body = res.json()
    expect(body).toMatchObject({ items: expect.any(Array), total: expect.any(Number), page: 1, pageSize: 20 })
    // Bài viết admin phải có trường status và scope
    if (body.items.length > 0) {
      expect(body.items[0]).toHaveProperty('status')
      expect(body.items[0]).toHaveProperty('scope')
      expect(body.items[0]).not.toHaveProperty('content') // content chỉ ở detail
    }
  })

  it('DEPARTMENT_MANAGER chỉ thấy bài của ban mình', async () => {
    const myPost = await seedPost({ authorId: users.manager.id, departmentId: dept1Id })
    const otherPost = await seedPost({ authorId: users.otherManager.id, departmentId: dept2Id })

    const res = await req('GET', '/admin/content/posts', 'manager')
    expect(res.statusCode).toBe(200)
    const slugs = res.json().items.map((i: { id: string }) => i.id)
    expect(slugs).toContain(myPost.id)
    expect(slugs).not.toContain(otherPost.id)
  })

  it('lọc đúng theo status', async () => {
    await seedPost({ authorId: users.board.id, departmentId: null, status: 'DRAFT' })
    const res = await req('GET', '/admin/content/posts?status=DRAFT', 'board')
    expect(res.statusCode).toBe(200)
    for (const item of res.json().items) {
      expect(item.status).toBe('DRAFT')
    }
  })
})

// ─── GET /admin/content/posts/:id ────────────────────────────────────────────

describe('GET /admin/content/posts/:id', () => {
  it('401 khi không đăng nhập', async () => {
    const post = await seedPost({ authorId: users.board.id })
    const res = await req('GET', `/admin/content/posts/${post.id}`, null)
    expect(res.statusCode).toBe(401)
  })

  it('404 khi DEPARTMENT_MANAGER xem bài ngoài phạm vi ban', async () => {
    // Bài của dept2, otherManager sở hữu; manager của dept1 không được xem
    const post = await seedPost({ authorId: users.otherManager.id, departmentId: dept2Id })
    const res = await req('GET', `/admin/content/posts/${post.id}`, 'manager')
    expect(res.statusCode).toBe(404)
    expect(res.json().error).toBe('not_found')
  })

  it('BOARD thấy bài của mọi ban', async () => {
    const post = await seedPost({ authorId: users.manager.id, departmentId: dept1Id })
    const res = await req('GET', `/admin/content/posts/${post.id}`, 'board')
    expect(res.statusCode).toBe(200)
    expect(res.json().id).toBe(post.id)
    // Detail có trường content
    expect(res.json()).toHaveProperty('content')
  })

  it('DEPARTMENT_MANAGER thấy bài của ban mình', async () => {
    const post = await seedPost({ authorId: users.manager.id, departmentId: dept1Id })
    const res = await req('GET', `/admin/content/posts/${post.id}`, 'manager')
    expect(res.statusCode).toBe(200)
    expect(res.json().id).toBe(post.id)
  })

  it('404 khi id không tồn tại', async () => {
    const res = await req('GET', `/admin/content/posts/non-existent-id`, 'board')
    expect(res.statusCode).toBe(404)
  })
})

// ─── POST /admin/content/posts ────────────────────────────────────────────────

describe('POST /admin/content/posts', () => {
  const validBody = {
    title: `Bài mới tạo ${tag}`,
    summary: 'Tóm tắt bài viết mới',
    content: 'Nội dung chi tiết bài viết mới.',
    category: 'Tin CLB',
    scope: 'PUBLIC',
  }

  it('401 khi không đăng nhập', async () => {
    const res = await req('POST', '/admin/content/posts', null, validBody)
    expect(res.statusCode).toBe(401)
  })

  it('403 khi MEMBER gọi', async () => {
    const res = await req('POST', '/admin/content/posts', 'member', validBody)
    expect(res.statusCode).toBe(403)
  })

  it('BOARD tạo bài mới thành công (status DRAFT, departmentId null)', async () => {
    const res = await req('POST', '/admin/content/posts', 'board', {
      ...validBody,
      title: `Board Post ${tag}`,
    })
    expect(res.statusCode).toBe(201)
    const body = res.json()
    expect(body.status).toBe('DRAFT')
    expect(body.departmentId).toBeNull()
    expect(body.authorName).toBe('Test board')
    expect(body).not.toHaveProperty('authorId')
    expect(body).toHaveProperty('slug')
    expect(body).toHaveProperty('updatedAt')
    createdPostIds.push(body.id)
  })

  it('DEPARTMENT_MANAGER tạo bài — departmentId tự gán theo ban mình', async () => {
    const res = await req('POST', '/admin/content/posts', 'manager', {
      ...validBody,
      title: `Manager Post ${tag}`,
    })
    expect(res.statusCode).toBe(201)
    const body = res.json()
    expect(body.status).toBe('DRAFT')
    expect(body.departmentId).toBe(dept1Id)
    createdPostIds.push(body.id)
  })

  it('422 khi thiếu trường bắt buộc (title)', async () => {
    const res = await req('POST', '/admin/content/posts', 'board', {
      summary: 'test',
      content: 'test',
      category: 'test',
    })
    expect(res.statusCode).toBe(422)
    expect(res.json().error).toBe('validation')
  })

  it('tự sinh slug từ title, trùng thì thêm hậu tố', async () => {
    // Tạo bài trùng title để test hậu tố
    const sameTitle = `Same Title For Slug Test ${tag}`
    const res1 = await req('POST', '/admin/content/posts', 'board', { ...validBody, title: sameTitle })
    const res2 = await req('POST', '/admin/content/posts', 'board', { ...validBody, title: sameTitle })
    expect(res1.statusCode).toBe(201)
    expect(res2.statusCode).toBe(201)
    // Hai slug phải khác nhau
    expect(res1.json().slug).not.toBe(res2.json().slug)
    createdPostIds.push(res1.json().id, res2.json().id)
  })
})

// ─── PATCH /admin/content/posts/:id ──────────────────────────────────────────

describe('PATCH /admin/content/posts/:id', () => {
  it('401 khi không đăng nhập', async () => {
    const post = await seedPost({ authorId: users.board.id })
    const res = await req('PATCH', `/admin/content/posts/${post.id}`, null, {
      summary: 'mới',
      updatedAt: post.updatedAt.toISOString(),
    })
    expect(res.statusCode).toBe(401)
  })

  it('404 khi DEPARTMENT_MANAGER sửa bài ngoài phạm vi', async () => {
    const post = await seedPost({ authorId: users.otherManager.id, departmentId: dept2Id })
    const res = await req('PATCH', `/admin/content/posts/${post.id}`, 'manager', {
      summary: 'mới',
      updatedAt: post.updatedAt.toISOString(),
    })
    expect(res.statusCode).toBe(404)
  })

  it('403 khi DEPARTMENT_MANAGER sửa bài đã PUBLISHED', async () => {
    const post = await seedPost({ authorId: users.manager.id, departmentId: dept1Id, status: 'PUBLISHED' })
    const res = await req('PATCH', `/admin/content/posts/${post.id}`, 'manager', {
      summary: 'mới',
      updatedAt: post.updatedAt.toISOString(),
    })
    expect(res.statusCode).toBe(403)
    expect(res.json().error).toBe('forbidden')
  })

  it('409 khi updatedAt không khớp (OCC conflict)', async () => {
    const post = await seedPost({ authorId: users.board.id, departmentId: null })
    // Gửi updatedAt sai (timestamp cũ hơn)
    const staleTimestamp = new Date(post.updatedAt.getTime() - 5000).toISOString()
    const res = await req('PATCH', `/admin/content/posts/${post.id}`, 'board', {
      summary: 'cập nhật',
      updatedAt: staleTimestamp,
    })
    expect(res.statusCode).toBe(409)
    expect(res.json().error).toBe('conflict')
  })

  it('hai người lưu cùng lúc trên cùng một bản: một lượt được, một lượt 409', async () => {
    const post = await seedPost({ authorId: users.board.id, departmentId: null })
    const save = (summary: string) =>
      req('PATCH', `/admin/content/posts/${post.id}`, 'board', { summary, updatedAt: post.updatedAt.toISOString() })
    const results = await Promise.all([save('A'), save('B')])
    expect(results.map((res) => res.statusCode).sort()).toEqual([200, 409])
  })

  it('BOARD cập nhật bài thành công (bao gồm bài PUBLISHED)', async () => {
    const post = await seedPost({ authorId: users.board.id, status: 'PUBLISHED', departmentId: null })
    const res = await req('PATCH', `/admin/content/posts/${post.id}`, 'board', {
      summary: 'Tóm tắt đã sửa',
      updatedAt: post.updatedAt.toISOString(),
    })
    expect(res.statusCode).toBe(200)
    expect(res.json().summary).toBe('Tóm tắt đã sửa')
  })

  it('DEPARTMENT_MANAGER sửa bài DRAFT của ban mình thành công', async () => {
    const post = await seedPost({ authorId: users.manager.id, departmentId: dept1Id, status: 'DRAFT' })
    const res = await req('PATCH', `/admin/content/posts/${post.id}`, 'manager', {
      category: 'Tin mới',
      updatedAt: post.updatedAt.toISOString(),
    })
    expect(res.statusCode).toBe(200)
    expect(res.json().category).toBe('Tin mới')
  })
})

// ─── PATCH /admin/content/posts/:id/status ───────────────────────────────────

describe('PATCH /admin/content/posts/:id/status', () => {
  it('401 khi không đăng nhập', async () => {
    const post = await seedPost({ authorId: users.board.id })
    const res = await req('PATCH', `/admin/content/posts/${post.id}/status`, null, { action: 'PUBLISH' })
    expect(res.statusCode).toBe(401)
  })

  it('403 khi MEMBER gọi', async () => {
    const post = await seedPost({ authorId: users.board.id })
    const res = await setStatus(post.id, 'member', 'PUBLISH')
    expect(res.statusCode).toBe(403)
  })

  it('404 khi DEPARTMENT_MANAGER thao tác bài ngoài phạm vi', async () => {
    const post = await seedPost({ authorId: users.otherManager.id, departmentId: dept2Id })
    const res = await setStatus(post.id, 'manager', 'PUBLISH')
    expect(res.statusCode).toBe(404)
  })

  // ── State machine ───────────────────────────────────────────────────────────

  it('BOARD publish bài DRAFT → PUBLISHED thành công', async () => {
    const post = await seedPost({ authorId: users.board.id, status: 'DRAFT', departmentId: null })
    const res = await setStatus(post.id, 'board', 'PUBLISH')
    expect(res.statusCode).toBe(200)
    expect(res.json().status).toBe('PUBLISHED')
    // Kiểm tra DB: publishedAt và publishedById được gán
    const updated = await db.post.findUnique({ where: { id: post.id }, select: { publishedAt: true, publishedById: true, status: true } })
    expect(updated?.status).toBe('PUBLISHED')
    expect(updated?.publishedAt).not.toBeNull()
    expect(updated?.publishedById).toBe(users.board.id)
  })

  it('bấm công bố hai lần cùng lúc: một lượt được, một lượt 409, nhật ký chỉ một dòng', async () => {
    const post = await seedPost({ authorId: users.board.id, status: 'DRAFT', departmentId: null })
    const publish = () => setStatus(post.id, 'board', 'PUBLISH')
    const results = await Promise.all([publish(), publish()])
    expect(results.map((res) => res.statusCode).sort()).toEqual([200, 409])
    expect(await db.auditLog.count({ where: { targetId: post.id, action: 'post.publish' } })).toBe(1)
  })

  it('409 khi PUBLISH bài đã PUBLISHED (state machine sai bước)', async () => {
    const post = await seedPost({ authorId: users.board.id, status: 'PUBLISHED', departmentId: null })
    const res = await setStatus(post.id, 'board', 'PUBLISH')
    expect(res.statusCode).toBe(409)
    expect(res.json().error).toBe('conflict')
  })

  it('BOARD unpublish PUBLISHED → DRAFT thành công', async () => {
    const post = await seedPost({ authorId: users.board.id, status: 'PUBLISHED', departmentId: null })
    const res = await setStatus(post.id, 'board', 'UNPUBLISH')
    expect(res.statusCode).toBe(200)
    expect(res.json().status).toBe('DRAFT')
  })

  it('409 khi UNPUBLISH bài DRAFT (sai bước chuyển)', async () => {
    const post = await seedPost({ authorId: users.board.id, status: 'DRAFT', departmentId: null })
    const res = await setStatus(post.id, 'board', 'UNPUBLISH')
    expect(res.statusCode).toBe(409)
  })

  it('BOARD archive bài DRAFT → ARCHIVED thành công', async () => {
    const post = await seedPost({ authorId: users.board.id, status: 'DRAFT', departmentId: null })
    const res = await setStatus(post.id, 'board', 'ARCHIVE')
    expect(res.statusCode).toBe(200)
    expect(res.json().status).toBe('ARCHIVED')
  })

  it('409 khi ARCHIVE bài đã ARCHIVED', async () => {
    const post = await seedPost({ authorId: users.board.id, status: 'ARCHIVED', departmentId: null })
    const res = await setStatus(post.id, 'board', 'ARCHIVE')
    expect(res.statusCode).toBe(409)
  })

  // ── RBAC cho trạng thái ─────────────────────────────────────────────────────

  it('403 khi DEPARTMENT_MANAGER publish bài PUBLIC (cần quyền đăng web)', async () => {
    const post = await seedPost({
      authorId: users.manager.id,
      departmentId: dept1Id,
      status: 'DRAFT',
      scope: 'PUBLIC',
    })
    const res = await setStatus(post.id, 'manager', 'PUBLISH')
    expect(res.statusCode).toBe(403)
    expect(res.json().error).toBe('forbidden')
  })

  it('DEPARTMENT_MANAGER publish bài INTERNAL của ban mình thành công', async () => {
    const post = await seedPost({
      authorId: users.manager.id,
      departmentId: dept1Id,
      status: 'DRAFT',
      scope: 'INTERNAL',
      audience: 'DEPARTMENT',
      audienceDepartmentId: dept1Id,
    })
    const res = await setStatus(post.id, 'manager', 'PUBLISH')
    expect(res.statusCode).toBe(200)
    expect(res.json().status).toBe('PUBLISHED')
  })

  it('403 khi DEPARTMENT_MANAGER publish thông báo toàn CLB mang departmentId ban mình', async () => {
    const post = await seedPost({
      authorId: users.board.id,
      departmentId: dept1Id,
      status: 'DRAFT',
      scope: 'INTERNAL',
      audience: 'ALL',
    })
    const res = await setStatus(post.id, 'manager', 'PUBLISH')
    expect(res.statusCode).toBe(403)
  })

  it('403 khi DEPARTMENT_MANAGER đưa lên phần BOARD đang sửa để gửi cả CLB', async () => {
    const post = await seedPost({ authorId: users.manager.id, departmentId: dept1Id, status: 'PUBLISHED', scope: 'INTERNAL', audience: 'DEPARTMENT', audienceDepartmentId: dept1Id })
    expect((await edit(post.id, 'board', { audience: 'ALL' })).json()).toMatchObject({ audience: 'ALL', live: { audience: 'DEPARTMENT' } })
    expect((await setStatus(post.id, 'manager', 'PUBLISH')).statusCode).toBe(403)
    expect(await db.post.findUniqueOrThrow({ where: { id: post.id } })).toMatchObject({ audience: 'DEPARTMENT', audienceDepartmentId: dept1Id })
    expect((await setStatus(post.id, 'board', 'PUBLISH')).json()).toMatchObject({ audience: 'ALL' })
  })

  it('422 khi publish bài INTERNAL chưa có đối tượng nhận', async () => {
    const post = await seedPost({ authorId: users.board.id, status: 'DRAFT', scope: 'INTERNAL', departmentId: null })
    const res = await setStatus(post.id, 'board', 'PUBLISH')
    expect(res.statusCode).toBe(422)
  })

  it('403 khi DEPARTMENT_MANAGER archive bài PUBLIC', async () => {
    const post = await seedPost({
      authorId: users.manager.id,
      departmentId: dept1Id,
      status: 'PUBLISHED',
      scope: 'PUBLIC',
    })
    const res = await setStatus(post.id, 'manager', 'ARCHIVE')
    expect(res.statusCode).toBe(403)
  })

  // ── Consent check ───────────────────────────────────────────────────────────

  it('422 kèm danh sách người thiếu khi PUBLISH với mentionedUserId chưa có consent', async () => {
    const post = await seedPost({ authorId: users.board.id, status: 'DRAFT', departmentId: null })
    // userId ngẫu nhiên, không có consent
    const fakeUserId = randomUUID()
    const res = await setStatus(post.id, 'board', 'PUBLISH', { mentionedUserIds: [fakeUserId] })
    expect(res.statusCode).toBe(422)
    expect(res.json().error).toBe('validation')
    expect(res.json().issues[0].path).toEqual(['mentionedUserIds'])
    expect(res.json().missingConsentUserIds).toContain(fakeUserId)
    // Bài không được publish
    const dbPost = await db.post.findUnique({ where: { id: post.id }, select: { status: true } })
    expect(dbPost?.status).toBe('DRAFT')
  })

  it('PUBLISH thành công khi tất cả mentionedUserIds đều có consent PUBLIC_NAME', async () => {
    // Tạo user thật và gắn consent PUBLIC_NAME
    const consentUser = await db.user.create({
      data: {
        username: `consent-user-${tag}`,
        email: `consent-user-${tag}@test.local`,
        passwordHash: 'dummy',
        fullName: 'Consent User',
        mustChangePassword: false,
        status: 'ACTIVE',
      },
    })
    createdUserIds.push(consentUser.id)

    const consentRecord = await (db as any).consentRecord.create({
      data: {
        subjectType: 'USER',
        subjectId: consentUser.id,
        purpose: 'PUBLIC_NAME',
        policyVersion: '2026-10',
      },
    })
    createdConsentIds.push(consentRecord.id)

    const post = await seedPost({ authorId: users.board.id, status: 'DRAFT', departmentId: null })
    const res = await setStatus(post.id, 'board', 'PUBLISH', { mentionedUserIds: [consentUser.id] })
    expect(res.statusCode).toBe(200)
    expect(res.json().status).toBe('PUBLISHED')
  })

  it('PUBLISH không có mentionedUserIds thành công (consent skip)', async () => {
    const post = await seedPost({ authorId: users.board.id, status: 'DRAFT', departmentId: null })
    const res = await setStatus(post.id, 'board', 'PUBLISH')
    expect(res.statusCode).toBe(200)
    expect(res.json().status).toBe('PUBLISHED')
  })

  it('kiểm tra audit log được ghi khi PUBLISH', async () => {
    const post = await seedPost({ authorId: users.board.id, status: 'DRAFT', departmentId: null })
    await setStatus(post.id, 'board', 'PUBLISH')
    // Audit log phải tồn tại
    const auditEntry = await (db as any).auditLog?.findFirst({
      where: { targetType: 'POST', targetId: post.id, action: 'post.publish' },
    })
    expect(auditEntry).not.toBeNull()
    expect(auditEntry?.result).toBe('SUCCESS')
  })
})

// ─── AUDIENCE (C5) ─────────────────────────────────────────────────────────────

describe('audience của bài viết (C5)', () => {
  const internalBody = (extra: Record<string, unknown> = {}) => ({
    title: `Thông báo nội bộ ${randomUUID().slice(0, 6)}`,
    summary: 'Tóm tắt thông báo',
    content: 'Nội dung thông báo.',
    category: 'Tin CLB',
    scope: 'INTERNAL',
    ...extra,
  })

  it('manager tạo INTERNAL không gửi audience → ép DEPARTMENT ban mình', async () => {
    const res = await req('POST', '/admin/content/posts', 'manager', internalBody())
    expect(res.statusCode).toBe(201)
    const post = await db.post.findUnique({ where: { id: res.json().id } })
    expect(post?.audience).toBe('DEPARTMENT')
    expect(post?.audienceDepartmentId).toBe(dept1Id)
    expect(post?.audienceRoles).toEqual([])
    createdPostIds.push(res.json().id)
  })

  it('manager chọn audience=ALL → 403', async () => {
    const res = await req('POST', '/admin/content/posts', 'manager', internalBody({ audience: 'ALL' }))
    expect(res.statusCode).toBe(403)
  })

  it('manager chọn ban khác → 403', async () => {
    const res = await req('POST', '/admin/content/posts', 'manager', internalBody({ audienceDepartmentId: dept2Id }))
    expect(res.statusCode).toBe(403)
  })

  it('board tạo INTERNAL audience=DEPARTMENT thiếu ban → 422', async () => {
    const res = await req('POST', '/admin/content/posts', 'board', internalBody({ audience: 'DEPARTMENT' }))
    expect(res.statusCode).toBe(422)
    expect(res.json().error).toBe('validation')
  })

  it('board tạo INTERNAL audience=ROLES thiếu roles → 422', async () => {
    const res = await req('POST', '/admin/content/posts', 'board', internalBody({ audience: 'ROLES' }))
    expect(res.statusCode).toBe(422)
    expect(res.json().error).toBe('validation')
  })

  it('board tạo INTERNAL audience=ROLES với roles cụ thể → lưu đúng', async () => {
    const res = await req('POST', '/admin/content/posts', 'board', internalBody({
      audience: 'ROLES',
      audienceRoles: ['BOARD', 'TECH_ADMIN'],
    }))
    expect(res.statusCode).toBe(201)
    const post = await db.post.findUnique({ where: { id: res.json().id } })
    expect(post?.audience).toBe('ROLES')
    expect(post?.audienceRoles).toEqual(['BOARD', 'TECH_ADMIN'])
    expect(post?.audienceDepartmentId).toBeNull()
    createdPostIds.push(res.json().id)
  })

  it('board tạo PUBLIC kèm audience → chuẩn hóa null/null/[]', async () => {
    const res = await req('POST', '/admin/content/posts', 'board', {
      ...internalBody(),
      scope: 'PUBLIC',
      audience: 'DEPARTMENT',
      audienceDepartmentId: dept1Id,
    })
    expect(res.statusCode).toBe(201)
    const post = await db.post.findUnique({ where: { id: res.json().id } })
    expect(post?.audience).toBeNull()
    expect(post?.audienceDepartmentId).toBeNull()
    expect(post?.audienceRoles).toEqual([])
    createdPostIds.push(res.json().id)
  })

  it('PATCH đổi scope INTERNAL→PUBLIC → audience về null/null/[]', async () => {
    const post = await seedPost({ authorId: users.board.id, scope: 'INTERNAL', audience: 'ALL' })
    const res = await req('PATCH', `/admin/content/posts/${post.id}`, 'board', {
      scope: 'PUBLIC',
      updatedAt: post.updatedAt.toISOString(),
    })
    expect(res.statusCode).toBe(200)
    const updated = await db.post.findUnique({ where: { id: post.id } })
    expect(updated?.scope).toBe('PUBLIC')
    expect(updated?.audience).toBeNull()
    expect(updated?.audienceDepartmentId).toBeNull()
    expect(updated?.audienceRoles).toEqual([])
  })

  it('PATCH đổi scope PUBLIC→INTERNAL → audience mặc định ALL', async () => {
    const post = await seedPost({ authorId: users.board.id, scope: 'PUBLIC' })
    const res = await req('PATCH', `/admin/content/posts/${post.id}`, 'board', {
      scope: 'INTERNAL',
      updatedAt: post.updatedAt.toISOString(),
    })
    expect(res.statusCode).toBe(200)
    const updated = await db.post.findUnique({ where: { id: post.id } })
    expect(updated?.audience).toBe('ALL')
    expect(updated?.audienceDepartmentId).toBeNull()
    expect(updated?.audienceRoles).toEqual([])
  })

  it('PATCH chỉ sửa title (INTERNAL, không gửi audience) → audience giữ nguyên', async () => {
    const post = await seedPost({
      authorId: users.board.id,
      scope: 'INTERNAL',
      audience: 'DEPARTMENT',
      audienceDepartmentId: dept1Id,
    })
    const res = await req('PATCH', `/admin/content/posts/${post.id}`, 'board', {
      title: `Đổi tiêu đề ${randomUUID().slice(0, 6)}`,
      updatedAt: post.updatedAt.toISOString(),
    })
    expect(res.statusCode).toBe(200)
    const updated = await db.post.findUnique({ where: { id: post.id } })
    expect(updated?.audience).toBe('DEPARTMENT')
    expect(updated?.audienceDepartmentId).toBe(dept1Id)
  })

  it('PATCH title + audience=ROLES trên bài INTERNAL → cập nhật audience, xóa ban', async () => {
    const post = await seedPost({
      authorId: users.board.id,
      scope: 'INTERNAL',
      audience: 'DEPARTMENT',
      audienceDepartmentId: dept1Id,
    })
    const res = await req('PATCH', `/admin/content/posts/${post.id}`, 'board', {
      title: `Đổi sang roles ${randomUUID().slice(0, 6)}`,
      audience: 'ROLES',
      audienceRoles: ['MEMBER'],
      updatedAt: post.updatedAt.toISOString(),
    })
    expect(res.statusCode).toBe(200)
    const updated = await db.post.findUnique({ where: { id: post.id } })
    expect(updated?.audience).toBe('ROLES')
    expect(updated?.audienceRoles).toEqual(['MEMBER'])
    expect(updated?.audienceDepartmentId).toBeNull()
  })
})

// ─── PHẠM VI VÀ BỘ LỌC ───────────────────────────────────────────────────────

const ids = (res: { json: () => any }) => res.json().items.map((item: { id: string }) => item.id)
/** Gửi kèm `updatedAt` đang có trong database như trang web, trừ khi `extra` nói khác. */
const setStatus = async (id: string, user: UserKey, action: string, extra: Record<string, unknown> = {}) => {
  const { updatedAt } = await db.post.findUniqueOrThrow({ where: { id }, select: { updatedAt: true } })
  return req('PATCH', `/admin/content/posts/${id}/status`, user, { action, updatedAt: updatedAt.toISOString(), ...extra })
}
const edit = async (id: string, user: UserKey, fields: Record<string, unknown>) => {
  const { updatedAt } = await db.post.findUniqueOrThrow({ where: { id }, select: { updatedAt: true } })
  return req('PATCH', `/admin/content/posts/${id}`, user, { ...fields, updatedAt: updatedAt.toISOString() })
}

describe('phạm vi và bộ lọc danh sách', () => {
  it('?departmentId= của ban khác không mở được bài ban khác', async () => {
    const other = await seedPost({ authorId: users.otherManager.id, departmentId: dept2Id })
    const res = await req('GET', `/admin/content/posts?departmentId=${dept2Id}`, 'manager')
    expect(res.statusCode).toBe(200)
    expect(ids(res)).not.toContain(other.id)
    expect(res.json().total).toBe(0)
  })

  it('trưởng ban Truyền thông không thấy bài ban khác, kể cả bài đang chờ duyệt', async () => {
    const post = await seedPost({ authorId: users.otherManager.id, departmentId: dept2Id })
    expect((await setStatus(post.id, 'otherManager', 'SUBMIT')).statusCode).toBe(200)
    expect((await req('GET', `/admin/content/posts/${post.id}`, 'media')).statusCode).toBe(404)
    expect((await setStatus(post.id, 'media', 'PUBLISH')).statusCode).toBe(404)
    expect(ids(await req('GET', '/admin/content/posts?view=review&pageSize=100', 'media'))).not.toContain(post.id)
  })

  it('tìm theo tiêu đề, lọc theo nhóm và đếm đúng từng nhóm; "Tất cả" không gồm bài đã cất', async () => {
    const marker = randomUUID().slice(0, 8)
    const make = async (data: Record<string, unknown>) => {
      const post = await seedPost({ authorId: users.board.id })
      return db.post.update({ where: { id: post.id }, data: { title: `Lọc ${marker}`, ...data } })
    }
    const draft = await make({})
    const review = await make({ submittedAt: new Date() })
    const live = await make({ status: 'PUBLISHED', publishedAt: new Date() })
    const archived = await make({ status: 'ARCHIVED', archivedAt: new Date() })

    const all = await req('GET', `/admin/content/posts?view=all&q=${marker}`, 'board')
    expect(ids(all).sort()).toEqual([draft.id, review.id, live.id].sort())
    expect(all.json().counts).toEqual({ all: 3, published: 1, draft: 1, review: 1, archived: 1 })
    expect(ids(await req('GET', `/admin/content/posts?view=review&q=${marker}`, 'board'))).toEqual([review.id])
    expect(ids(await req('GET', `/admin/content/posts?view=archived&q=${marker}`, 'board'))).toEqual([archived.id])
    expect((await req('GET', '/admin/content/posts?view=la', 'board')).statusCode).toBe(422)
  })

  it('theo năm học: bài đăng nằm ở năm đăng, bài nháp luôn ở năm hiện tại', async () => {
    const marker = randomUUID().slice(0, 8)
    const old = new Date(Date.now() - 800 * 86_400_000)
    const draft = await seedPost({ authorId: users.board.id })
    await db.post.update({ where: { id: draft.id }, data: { title: `Năm ${marker}`, createdAt: old } })
    const live = await seedPost({ authorId: users.board.id, status: 'PUBLISHED' })
    await db.post.update({ where: { id: live.id }, data: { title: `Năm ${marker}`, publishedAt: old } })
    const inYear = async (year: number) => ids(await req('GET', `/admin/content/posts?year=${year}&q=${marker}`, 'board'))
    expect(await inYear(schoolYearOf(new Date()))).toEqual([draft.id])
    expect(await inYear(schoolYearOf(old))).toEqual([live.id])
  })
})

// ─── DUYỆT, NHÁP CỦA BÀI ĐÃ ĐĂNG, GHIM, CẤT ──────────────────────────────────

describe('gửi duyệt', () => {
  it('gửi, trả lại rồi gửi lại; người gửi không tự trả lại hay đăng được', async () => {
    const post = await seedPost({ authorId: users.manager.id, departmentId: dept1Id })
    const sent = await setStatus(post.id, 'manager', 'SUBMIT')
    expect(sent.statusCode).toBe(200)
    expect(sent.json().submittedAt).not.toBeNull()
    expect((await setStatus(post.id, 'manager', 'SUBMIT')).statusCode).toBe(409)
    expect((await setStatus(post.id, 'manager', 'RETURN')).statusCode).toBe(403)
    expect((await setStatus(post.id, 'manager', 'PUBLISH')).statusCode).toBe(403)
    expect((await setStatus(post.id, 'board', 'RETURN')).json().submittedAt).toBeNull()
    expect((await setStatus(post.id, 'board', 'RETURN')).statusCode).toBe(409)
    expect((await setStatus(post.id, 'manager', 'SUBMIT')).statusCode).toBe(200)
    expect((await setStatus(post.id, 'board', 'PUBLISH')).json().status).toBe('PUBLISHED')
  })

  it('trưởng ban Truyền thông tự đăng bài của ban mình, nhưng không trả lại hay ghim bài', async () => {
    const post = await seedPost({ authorId: users.member.id, departmentId: mediaDeptId })
    expect((await req('GET', `/admin/content/posts/${post.id}`, 'media')).json().canPublish).toBe(true)
    await setStatus(post.id, 'media', 'SUBMIT')
    expect((await setStatus(post.id, 'media', 'RETURN')).statusCode).toBe(403)
    expect((await edit(post.id, 'media', { pinned: true })).statusCode).toBe(403)
    expect((await setStatus(post.id, 'media', 'PUBLISH')).json().status).toBe('PUBLISHED')
    expect((await setStatus(post.id, 'media', 'PIN')).statusCode).toBe(403)
  })

  it('422 khi gửi bài chưa có câu mở đầu hoặc nội dung', async () => {
    const res = await req('POST', '/admin/content/posts', 'manager', { title: `Mới có tiêu đề ${tag}`, category: 'Tin CLB' })
    expect(res.statusCode).toBe(201)
    createdPostIds.push(res.json().id)
    const sent = await setStatus(res.json().id, 'manager', 'SUBMIT')
    expect(sent.statusCode).toBe(422)
    expect(sent.json().issues[0].path).toEqual(['summary'])
  })

  it('409 khi đăng theo bản cũ: người viết vừa sửa sau lúc người duyệt mở bài', async () => {
    const post = await seedPost({ authorId: users.manager.id, departmentId: dept1Id })
    await setStatus(post.id, 'manager', 'SUBMIT')
    expect((await edit(post.id, 'manager', { content: 'Đoạn chưa ai duyệt' })).statusCode).toBe(200)
    expect((await setStatus(post.id, 'board', 'PUBLISH', { updatedAt: post.updatedAt.toISOString() })).statusCode).toBe(409)
    const missing = await setStatus(post.id, 'board', 'PUBLISH', { updatedAt: undefined })
    expect(missing.statusCode).toBe(422)
    expect(missing.json().issues[0].path).toEqual(['updatedAt'])
    expect((await db.post.findUniqueOrThrow({ where: { id: post.id } })).status).toBe('DRAFT')
  })

  it('gửi thừa trường thì bỏ qua: không tự đăng, không đổi ban hay người viết', async () => {
    const extra = { status: 'PUBLISHED', publishedAt: new Date().toISOString(), authorId: users.board.id, departmentId: dept2Id, slug: `tu-dat-${tag}`, submittedAt: null }
    const created = await req('POST', '/admin/content/posts', 'manager', { title: `Thừa trường ${tag}`, category: 'Tin CLB', ...extra })
    expect(created.statusCode).toBe(201)
    const { id } = created.json()
    createdPostIds.push(id)
    expect((await edit(id, 'manager', { summary: 'Câu mới', ...extra })).statusCode).toBe(200)
    expect(await db.post.findUniqueOrThrow({ where: { id } })).toMatchObject({
      status: 'DRAFT', publishedAt: null, authorId: users.manager.id, departmentId: dept1Id, slug: `thua-truong-${tag}`, summary: 'Câu mới',
    })
  })

  it('bấm gửi duyệt hai lần cùng lúc: một lượt được, một lượt 409', async () => {
    const post = await seedPost({ authorId: users.manager.id, departmentId: dept1Id })
    const results = await Promise.all([setStatus(post.id, 'manager', 'SUBMIT'), setStatus(post.id, 'manager', 'SUBMIT')])
    expect(results.map((res) => res.statusCode).sort()).toEqual([200, 409])
  })
})

describe('sửa bài đã đăng', () => {
  it('khách vẫn đọc bản cũ tới khi bấm cập nhật; link và ngày đăng giữ nguyên', async () => {
    const post = await seedPost({ authorId: users.media.id, departmentId: mediaDeptId, status: 'PUBLISHED' })
    const publicTitle = async () => (await req('GET', `/public/news/${post.slug}`, null)).json().title
    const edited = await edit(post.id, 'media', { title: 'Tiêu đề mới' })
    expect(edited.statusCode).toBe(200)
    expect(edited.json()).toMatchObject({ title: 'Tiêu đề mới', live: { title: post.title }, slug: post.slug })
    expect(await publicTitle()).toBe(post.title)

    const updated = await setStatus(post.id, 'media', 'PUBLISH')
    expect(updated.statusCode).toBe(200)
    expect(updated.json()).toMatchObject({ slug: post.slug, publishedAt: post.publishedAt!.toISOString() })
    expect(await publicTitle()).toBe('Tiêu đề mới')
    expect((await setStatus(post.id, 'media', 'PUBLISH')).statusCode).toBe(409)
  })

  it('sửa rồi sửa lại như cũ thì không còn gì để cập nhật', async () => {
    const post = await seedPost({ authorId: users.board.id, status: 'PUBLISHED' })
    await edit(post.id, 'board', { summary: 'Khác' })
    await edit(post.id, 'board', { summary: post.summary })
    expect((await db.post.findUniqueOrThrow({ where: { id: post.id } })).draft).toBeNull()
  })

  it('422 khi đổi bài đã đăng từ công khai sang nội bộ', async () => {
    const post = await seedPost({ authorId: users.board.id, status: 'PUBLISHED' })
    expect((await edit(post.id, 'board', { scope: 'INTERNAL' })).statusCode).toBe(422)
  })
})

describe('link của bài nháp', () => {
  it('đổi theo tiêu đề khi chưa đăng lần nào, lưu lại cùng tiêu đề thì không đổi', async () => {
    const created = await req('POST', '/admin/content/posts', 'board', { title: `Tên một ${tag}`, category: 'Tin CLB' })
    createdPostIds.push(created.json().id)
    const same = await edit(created.json().id, 'board', { title: `Tên một ${tag}` })
    expect(same.json().slug).toBe(created.json().slug)
    const renamed = await edit(created.json().id, 'board', { title: `Tên hai ${tag}` })
    expect(renamed.json().slug).toBe(`ten-hai-${tag}`)
  })
})

describe('ghim và Bảng tin', () => {
  it('chỉ một bài được ghim, trang tin trả bài đó riêng và không lặp trong danh sách', async () => {
    const first = await seedPost({ authorId: users.board.id, status: 'PUBLISHED' })
    const second = await seedPost({ authorId: users.board.id, status: 'PUBLISHED' })
    expect((await setStatus(first.id, 'board', 'PIN')).json().pinned).toBe(true)
    const { updatedAt } = await db.post.findUniqueOrThrow({ where: { id: first.id } })
    expect((await setStatus(second.id, 'board', 'PIN')).statusCode).toBe(200)
    const unpinned = await db.post.findUniqueOrThrow({ where: { id: first.id } })
    expect(unpinned.pinnedAt).toBeNull()
    expect(unpinned.updatedAt).toEqual(updatedAt)

    const news = (await req('GET', '/public/news?pageSize=100', null)).json()
    expect(news.pinned.id).toBe(second.id)
    expect(news.items.map((item: { id: string }) => item.id)).not.toContain(second.id)
    expect((await setStatus(second.id, 'board', 'UNPIN')).json().pinned).toBe(false)
  })

  it('409 khi ghim bài chưa đăng, 403 khi trưởng ban khác ghim', async () => {
    const draft = await seedPost({ authorId: users.manager.id, departmentId: dept1Id })
    expect((await setStatus(draft.id, 'board', 'PIN')).statusCode).toBe(409)
    expect((await setStatus(draft.id, 'manager', 'PIN')).statusCode).toBe(403)
    expect((await edit(draft.id, 'manager', { pinned: true })).statusCode).toBe(403)
    expect((await edit(draft.id, 'manager', { toFeed: false })).statusCode).toBe(403)
  })

  it('đăng bài thì có thẻ trên Bảng tin, tắt đi thì ẩn, cất rồi đăng lại vẫn là thẻ cũ', async () => {
    const card = (id: string) => db.feedPost.findUnique({ where: { newsPostId: id }, select: { id: true, status: true } })
    const post = await seedPost({ authorId: users.board.id })
    await setStatus(post.id, 'board', 'PUBLISH')
    const first = await card(post.id)
    expect(first?.status).toBe('ACTIVE')
    await setStatus(post.id, 'board', 'ARCHIVE')
    expect((await card(post.id))?.status).toBe('HIDDEN')
    await setStatus(post.id, 'board', 'RESTORE')
    await setStatus(post.id, 'board', 'PUBLISH')
    expect(await card(post.id)).toEqual(first)
    await edit(post.id, 'board', { toFeed: false })
    await setStatus(post.id, 'board', 'PUBLISH')
    expect((await card(post.id))?.status).toBe('HIDDEN')

    const quiet = await seedPost({ authorId: users.board.id })
    await edit(quiet.id, 'board', { toFeed: false })
    await setStatus(quiet.id, 'board', 'PUBLISH')
    expect(await card(quiet.id)).toBeNull()
  })
})

describe('cất và khôi phục', () => {
  it('bài chuyển sang nội bộ thì hiện lại thẻ cũ cũng không lộ tên bài cho cả CLB', async () => {
    const post = await seedPost({ authorId: users.media.id, departmentId: mediaDeptId })
    await setStatus(post.id, 'media', 'PUBLISH')
    const card = await db.feedPost.findUniqueOrThrow({ where: { newsPostId: post.id } })
    const seen = async () => (await req('GET', `/portal/feed?postId=${card.id}`, 'member')).json().total
    expect(await seen()).toBe(1)

    await setStatus(post.id, 'media', 'UNPUBLISH')
    expect((await edit(post.id, 'media', { scope: 'INTERNAL', audience: 'DEPARTMENT', audienceDepartmentId: mediaDeptId, title: `Chuyện riêng ${tag}` })).statusCode).toBe(200)
    expect((await setStatus(post.id, 'media', 'PUBLISH')).statusCode).toBe(200)
    // Bài không còn trên web thì hiện lại thẻ cũng không ai thấy: nói rõ, đừng báo là xong.
    expect((await req('POST', `/portal/feed/${card.id}/restore`, 'media', {})).statusCode).toBe(409)
    expect(await seen()).toBe(0)
  })

  it('khôi phục về nháp trong 30 ngày, quá hạn thì 409; bài đang cất không sửa được', async () => {
    const post = await seedPost({ authorId: users.media.id, departmentId: mediaDeptId, status: 'PUBLISHED' })
    expect((await setStatus(post.id, 'media', 'ARCHIVE')).json().archivedAt).not.toBeNull()
    expect((await edit(post.id, 'media', { summary: 'x' })).statusCode).toBe(409)
    expect((await setStatus(post.id, 'media', 'RESTORE')).json()).toMatchObject({ status: 'DRAFT', archivedAt: null })
    expect((await setStatus(post.id, 'media', 'RESTORE')).statusCode).toBe(409)

    await setStatus(post.id, 'media', 'ARCHIVE')
    await db.post.update({ where: { id: post.id }, data: { archivedAt: new Date(Date.now() - 31 * 86_400_000) } })
    expect((await setStatus(post.id, 'media', 'RESTORE')).statusCode).toBe(409)
  })
})

describe('buổi và ảnh của bài', () => {
  const makeEvent = (audience: 'PUBLIC' | 'CLUB') =>
    db.event.create({
      data: { title: `Buổi ${randomUUID().slice(0, 6)}`, slug: `buoi-${randomUUID()}`, description: 'x', eventType: 'Workshop', status: 'PUBLISHED', audience, createdById: users.board.id, startAt: new Date(Date.now() + 86_400_000), endAt: new Date(Date.now() + 90_000_000) },
    })

  it('chọn được buổi công khai, 422 với buổi nội bộ; danh sách buổi cần quyền quản trị', async () => {
    const [open, closed] = await Promise.all([makeEvent('PUBLIC'), makeEvent('CLUB')])
    const list = await req('GET', '/admin/content/posts/events', 'manager')
    expect(list.statusCode).toBe(200)
    const listed = list.json().map((event: { id: string }) => event.id)
    expect(listed).toContain(open.id)
    expect(listed).not.toContain(closed.id)
    expect((await req('GET', '/admin/content/posts/events', 'member')).statusCode).toBe(403)

    const post = await seedPost({ authorId: users.media.id, departmentId: mediaDeptId })
    expect((await edit(post.id, 'media', { eventId: open.id })).json().event).toMatchObject({ id: open.id, title: open.title })
    expect((await edit(post.id, 'media', { eventId: closed.id })).statusCode).toBe(422)
  })

  it('ảnh bìa phải là ảnh nội dung công khai', async () => {
    const makeFile = (purpose: 'CONTENT_IMAGE' | 'AVATAR', visibility: 'PUBLIC' | 'INTERNAL') =>
      db.storedFile.create({ data: { storageKey: `files/${randomUUID()}`, originalName: 'a.png', mimeType: 'image/png', size: 1, purpose, visibility, scanStatus: 'CLEAN', uploadedById: users.board.id } })
    const [image, avatar] = await Promise.all([makeFile('CONTENT_IMAGE', 'PUBLIC'), makeFile('AVATAR', 'INTERNAL')])
    const post = await seedPost({ authorId: users.board.id })
    expect((await edit(post.id, 'board', { thumbnailUrl: image.id })).json().thumbnailUrl).toBe(image.id)
    expect((await edit(post.id, 'board', { thumbnailUrl: avatar.id })).statusCode).toBe(422)
  })
})
