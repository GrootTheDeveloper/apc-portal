import { randomUUID } from 'node:crypto'

import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { buildApp } from '../../app.js'
import { loadConfig } from '../../config.js'
import { db } from '../../db/client.js'
import type { AuthUser } from '../auth/rbac.js'
import { LEFT_NAME } from './service.js'

/** Test tích hợp bảng tin (docs/09-feed.md) với Postgres thật; người dùng giả qua header x-test-user. */
const config = loadConfig({ NODE_ENV: 'test' })
const ORIGIN = 'http://localhost:5173'
const tag = randomUUID().slice(0, 8)

type Key = 'board' | 'managerA' | 'memberA' | 'memberB' | 'leaver'
const users = {} as Record<Key, AuthUser>
const ids = {} as Record<Key, string>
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
const newPost = async (user: Key, body: string, audience: 'ALL' | 'DEPARTMENT' = 'ALL', departmentId?: string) => {
  const response = await call(user, 'POST', '/portal/feed', { audience, body, ...(departmentId ? { departmentId } : {}) })
  expect(response.statusCode).toBe(201)
  return response.json().id as string
}

beforeAll(async () => {
  app = buildApp(config)
  app.addHook('onRequest', async (request) => {
    const key = request.headers['x-test-user'] as Key | undefined
    request.user = key && users[key] ? users[key] : null
  })
  await app.ready()
  const [a, b] = await Promise.all([
    db.department.create({ data: { name: `Ban A ${tag}`, code: `feed-a-${tag}` } }),
    db.department.create({ data: { name: `Ban B ${tag}`, code: `feed-b-${tag}` } }),
  ])
  deptA = a.id
  deptB = b.id
  departmentIds.push(deptA, deptB)
  const mk = async (key: Key, departmentId: string | null) => {
    const user = await db.user.create({
      data: {
        username: `feed-${key}-${tag}`,
        email: `feed-${key}-${tag}@test.local`,
        passwordHash: 'khong-dung',
        fullName: `Người ${key}`,
        departmentId,
        status: 'ACTIVE',
      },
    })
    userIds.push(user.id)
    ids[key] = user.id
    return user
  }
  const base = (departmentId: string | null) => ({ role: 'MEMBER' as const, departmentId })
  const keys: [Key, string | null, AuthUser['roles']][] = [
    ['board', null, [base(null), { role: 'BOARD', departmentId: null }]],
    ['managerA', deptA, [base(deptA), { role: 'DEPARTMENT_MANAGER', departmentId: deptA }]],
    ['memberA', deptA, [base(deptA)]],
    ['memberB', deptB, [base(deptB)]],
    ['leaver', deptA, [base(deptA)]],
  ]
  for (const [key, departmentId, roles] of keys) {
    const user = await mk(key, departmentId)
    users[key] = { id: user.id, departmentId, roles }
    if (roles.length > 1) {
      await db.userRole.create({ data: { userId: user.id, role: roles[1]!.role, departmentId: roles[1]!.departmentId, status: 'ACTIVE', startsAt: new Date(), reason: 'test' } })
    }
  }
})

afterAll(async () => {
  await db.feedCommentLike.deleteMany({ where: { userId: { in: userIds } } })
  await db.feedLike.deleteMany({ where: { userId: { in: userIds } } })
  await db.feedComment.updateMany({ where: { authorId: { in: userIds } }, data: { parentId: null } })
  await db.feedComment.deleteMany({ where: { authorId: { in: userIds } } })
  await db.feedPost.deleteMany({ where: { authorId: { in: userIds } } })
  await db.storedFile.deleteMany({ where: { uploadedById: { in: userIds } } })
  await db.dataRequest.deleteMany({ where: { requesterId: { in: userIds } } })
  await db.userRole.deleteMany({ where: { userId: { in: userIds } } })
  await db.auditLog.deleteMany({ where: { actorId: { in: userIds } } })
  await db.user.deleteMany({ where: { id: { in: userIds } } })
  await db.department.deleteMany({ where: { id: { in: departmentIds } } })
  await app.close()
  await db.$disconnect()
})

describe('POST /portal/feed', () => {
  it('BOARD đăng cho toàn CLB, quản lý ban đăng cho ban mình', async () => {
    expect(await newPost('board', 'Chào cả CLB')).toBeTruthy()
    expect(await newPost('managerA', 'Họp ban A', 'DEPARTMENT', deptA)).toBeTruthy()
    const audit = await db.auditLog.count({ where: { actorId: ids.board, action: 'feed_post.create' } })
    expect(audit).toBe(1)
  })

  it('từ chối: chưa đăng nhập 401, thành viên thường 403, quản lý ban A không đăng cho ban B hay toàn CLB', async () => {
    expect((await call(null, 'POST', '/portal/feed', { audience: 'ALL', body: 'x' })).statusCode).toBe(401)
    expect((await call('memberA', 'POST', '/portal/feed', { audience: 'ALL', body: 'x' })).statusCode).toBe(403)
    expect((await call('managerA', 'POST', '/portal/feed', { audience: 'DEPARTMENT', departmentId: deptB, body: 'x' })).statusCode).toBe(403)
    expect((await call('managerA', 'POST', '/portal/feed', { audience: 'ALL', body: 'x' })).statusCode).toBe(403)
  })

  it('bài quá 2000 ký tự 422', async () => {
    const response = await call('board', 'POST', '/portal/feed', { audience: 'ALL', body: 'a'.repeat(2001) })
    expect(response.statusCode).toBe(422)
  })
})

describe('GET /portal/feed', () => {
  it('chưa đăng nhập 401', async () => {
    expect((await call(null, 'GET', '/portal/feed')).statusCode).toBe(401)
  })

  it('thành viên ban B không thấy bài ban A, thành viên ban A và BOARD thấy; bài ghim lên đầu', async () => {
    const aPost = await newPost('managerA', 'Riêng ban A', 'DEPARTMENT', deptA)
    const allPost = await newPost('board', 'Bài ghim toàn CLB')
    expect((await call('board', 'POST', `/portal/feed/${allPost}/pin`)).statusCode).toBe(200)

    const idsFor = async (key: Key) =>
      (await call(key, 'GET', '/portal/feed?pageSize=100')).json().items.map((p: { id: string }) => p.id) as string[]
    const b = await idsFor('memberB')
    expect(b).toContain(allPost)
    expect(b).not.toContain(aPost)
    expect(await idsFor('memberA')).toContain(aPost)
    const board = await idsFor('board')
    expect(board).toContain(aPost)
    expect(board[0]).toBe(allPost)
  })
})

describe('POST /portal/feed/:id/archive', () => {
  it('người đăng lưu trữ bài của mình; bài biến khỏi bảng tin', async () => {
    const id = await newPost('managerA', 'Sẽ lưu trữ', 'DEPARTMENT', deptA)
    expect((await call('managerA', 'POST', `/portal/feed/${id}/archive`)).statusCode).toBe(200)
    const list = (await call('memberA', 'GET', '/portal/feed?pageSize=100')).json().items as { id: string }[]
    expect(list.some((p) => p.id === id)).toBe(false)
    expect(await db.feedPost.findUnique({ where: { id }, select: { status: true } })).toEqual({ status: 'ARCHIVED' })
  })

  it('từ chối: 401, người xem được nhưng không phải tác giả 403, ngoài phạm vi 404', async () => {
    const id = await newPost('managerA', 'Bài ban A', 'DEPARTMENT', deptA)
    expect((await call(null, 'POST', `/portal/feed/${id}/archive`)).statusCode).toBe(401)
    expect((await call('memberA', 'POST', `/portal/feed/${id}/archive`)).statusCode).toBe(403)
    expect((await call('memberB', 'POST', `/portal/feed/${id}/archive`)).statusCode).toBe(404)
  })
})

describe('POST /portal/feed/:id/pin và unpin', () => {
  it('BOARD ghim và bỏ ghim; ghim bài thứ 4 cùng phạm vi bị 409', async () => {
    const posts = [await newPost('board', 'g1', 'DEPARTMENT', deptB), await newPost('board', 'g2', 'DEPARTMENT', deptB), await newPost('board', 'g3', 'DEPARTMENT', deptB), await newPost('board', 'g4', 'DEPARTMENT', deptB)]
    for (const id of posts.slice(0, 3)) expect((await call('board', 'POST', `/portal/feed/${id}/pin`)).statusCode).toBe(200)
    expect((await call('board', 'POST', `/portal/feed/${posts[3]}/pin`)).statusCode).toBe(409)
    expect((await call('board', 'POST', `/portal/feed/${posts[0]}/unpin`)).statusCode).toBe(200)
    expect((await call('board', 'POST', `/portal/feed/${posts[3]}/pin`)).statusCode).toBe(200)
  })

  it('từ chối: 401, quản lý ban (không phải BOARD) 403', async () => {
    const id = await newPost('managerA', 'Không ghim được', 'DEPARTMENT', deptA)
    expect((await call(null, 'POST', `/portal/feed/${id}/pin`)).statusCode).toBe(401)
    expect((await call('managerA', 'POST', `/portal/feed/${id}/pin`)).statusCode).toBe(403)
    expect((await call('managerA', 'POST', `/portal/feed/${id}/unpin`)).statusCode).toBe(403)
  })
})

describe('POST /portal/feed/:id/like', () => {
  it('thích là bật/tắt: hai lần liên tiếp không nhân đôi, bấm lại thì bỏ thích', async () => {
    const id = await newPost('board', 'Để thích')
    const first = await call('memberA', 'POST', `/portal/feed/${id}/like`)
    expect(first.json()).toEqual({ liked: true, likeCount: 1 })
    expect(await db.feedLike.count({ where: { postId: id } })).toBe(1)
    // Chèn trực tiếp lần nữa phải vướng unique
    await expect(db.feedLike.create({ data: { postId: id, userId: ids.memberA } })).rejects.toThrow()
    const second = await call('memberA', 'POST', `/portal/feed/${id}/like`)
    expect(second.json()).toEqual({ liked: false, likeCount: 0 })
  })

  it('từ chối: 401, bài ngoài phạm vi 404', async () => {
    const id = await newPost('managerA', 'Riêng ban A', 'DEPARTMENT', deptA)
    expect((await call(null, 'POST', `/portal/feed/${id}/like`)).statusCode).toBe(401)
    expect((await call('memberB', 'POST', `/portal/feed/${id}/like`)).statusCode).toBe(404)
  })
})

describe('bình luận', () => {
  it('đăng, liệt kê, tác giả ẩn bình luận của mình; BOARD ẩn bình luận người khác', async () => {
    const id = await newPost('board', 'Bài có bình luận')
    const created = await call('memberA', 'POST', `/portal/feed/${id}/comments`, { body: 'Hay quá' })
    expect(created.statusCode).toBe(201)
    const commentId = created.json().id as string
    const list = await call('memberB', 'GET', `/portal/feed/${id}/comments`)
    expect(list.json().items.map((c: { body: string }) => c.body)).toEqual(['Hay quá'])
    const feed = (await call('memberB', 'GET', '/portal/feed?pageSize=100')).json().items.find((p: { id: string }) => p.id === id)
    expect(feed.commentCount).toBe(1)
    expect(feed.latestComments[0].canHide).toBe(false)

    expect((await call('memberA', 'POST', `/portal/feed/comments/${commentId}/hide`)).statusCode).toBe(200)
    const other = (await call('memberB', 'POST', `/portal/feed/${id}/comments`, { body: 'Của B' })).json().id as string
    expect((await call('board', 'POST', `/portal/feed/comments/${other}/hide`)).statusCode).toBe(200)
    expect((await call('memberA', 'GET', `/portal/feed/${id}/comments`)).json().total).toBe(0)
  })

  it('từ chối: 401, quá 500 ký tự 422, bài ngoài phạm vi 404, ẩn bình luận người khác 403', async () => {
    const id = await newPost('managerA', 'Bài ban A', 'DEPARTMENT', deptA)
    expect((await call(null, 'POST', `/portal/feed/${id}/comments`, { body: 'x' })).statusCode).toBe(401)
    expect((await call('memberA', 'POST', `/portal/feed/${id}/comments`, { body: 'a'.repeat(501) })).statusCode).toBe(422)
    expect((await call('memberB', 'POST', `/portal/feed/${id}/comments`, { body: 'x' })).statusCode).toBe(404)
    expect((await call('memberB', 'GET', `/portal/feed/${id}/comments`)).statusCode).toBe(404)
    const commentId = (await call('memberA', 'POST', `/portal/feed/${id}/comments`, { body: 'Của A' })).json().id as string
    expect((await call(null, 'POST', `/portal/feed/comments/${commentId}/hide`)).statusCode).toBe(401)
    const second = await newPost('board', 'Toàn CLB')
    const bComment = (await call('memberB', 'POST', `/portal/feed/${second}/comments`, { body: 'B' })).json().id as string
    expect((await call('memberA', 'POST', `/portal/feed/comments/${bComment}/hide`)).statusCode).toBe(403)
    expect((await call('memberB', 'POST', `/portal/feed/comments/${commentId}/hide`)).statusCode).toBe(404)
  })

  it('quản lý ban ẩn được bình luận trong bài ban mình', async () => {
    const id = await newPost('managerA', 'Bài ban A', 'DEPARTMENT', deptA)
    const commentId = (await call('memberA', 'POST', `/portal/feed/${id}/comments`, { body: 'Của A' })).json().id as string
    expect((await call('managerA', 'POST', `/portal/feed/comments/${commentId}/hide`)).statusCode).toBe(200)
  })
})

describe('người rời CLB hoặc đã ẩn danh', () => {
  it('tên thành "Thành viên đã rời CLB", bài và bình luận vẫn giữ, lượt thích không tính', async () => {
    const id = await newPost('board', 'Bài của board')
    await call('leaver', 'POST', `/portal/feed/${id}/like`)
    await call('memberA', 'POST', `/portal/feed/${id}/like`)
    await call('leaver', 'POST', `/portal/feed/${id}/comments`, { body: 'Mình đi nhé' })
    const find = async () =>
      (await call('memberA', 'GET', '/portal/feed?pageSize=100')).json().items.find((p: { id: string }) => p.id === id)

    let post = await find()
    expect(post.likeCount).toBe(2)
    expect(post.latestComments[0].author.name).toBe('Người leaver')

    // Yêu cầu xóa dữ liệu đã hoàn thành (ẩn danh)
    await db.dataRequest.create({
      data: { requesterId: ids.leaver, type: 'DELETION', reason: 'test', status: 'COMPLETED', result: 'ok', scopes: [] },
    })
    post = await find()
    expect(post.likeCount).toBe(1)
    expect(post.commentCount).toBe(1)
    expect(post.latestComments[0].author).toEqual({ name: LEFT_NAME, avatarUrl: null, role: null, roleLabel: null })

    // Rời CLB (INACTIVE) cũng vậy
    await db.dataRequest.deleteMany({ where: { requesterId: ids.leaver } })
    await db.user.update({ where: { id: ids.leaver }, data: { status: 'INACTIVE', memberStatus: 'LEFT' } })
    post = await find()
    expect(post.latestComments[0].author.name).toBe(LEFT_NAME)
    expect(post.likeCount).toBe(1)
  })
})

describe('bảng tin kiểu mạng xã hội', () => {
  it('nhãn chức vụ, lọc theo người đăng và ban, trả lời một cấp, thích bình luận', async () => {
    const id = await newPost('managerA', 'Bài của trưởng ban A', 'DEPARTMENT', deptA)
    const root = (await call('memberA', 'POST', `/portal/feed/${id}/comments`, { body: 'Gốc' })).json().id as string
    const reply = (await call('board', 'POST', `/portal/feed/${id}/comments`, { body: 'Trả lời', parentId: root })).json()
    expect(reply.parentId).toBe(root)
    // Trả lời một trả lời: gắn vào bình luận gốc
    const nested = (await call('memberA', 'POST', `/portal/feed/${id}/comments`, { body: 'Lồng', parentId: reply.id })).json()
    expect(nested.parentId).toBe(root)
    // parentId không thuộc bài: 404
    const other = await newPost('board', 'Bài khác')
    expect((await call('memberA', 'POST', `/portal/feed/${other}/comments`, { body: 'x', parentId: root })).statusCode).toBe(404)

    const liked = await call('board', 'POST', `/portal/feed/comments/${root}/like`)
    expect(liked.json()).toEqual({ liked: true, likeCount: 1 })

    const feed = (await call('board', 'GET', `/portal/feed?authorId=${ids.managerA}&departmentId=${deptA}&pageSize=100`)).json()
    const post = feed.items.find((p: { id: string }) => p.id === id)
    expect(feed.items.every((p: { author: { name: string } }) => p.author.name === 'Người managerA')).toBe(true)
    expect(post.author.roleLabel).toBe(`Trưởng ban A ${tag}`)
    expect(post.imageUrl).toBeNull()
    const rootOut = post.latestComments.find((c: { id: string }) => c.id === root)
    expect(rootOut).toMatchObject({ likeCount: 1, likedByMe: true, parentId: null })
    expect(post.latestComments).toHaveLength(3)
    const boardPost = (await call('memberA', 'GET', '/portal/feed?pageSize=100')).json().items.find((p: { author: { role: string } }) => p.author.role === 'BOARD')
    expect(boardPost.author.roleLabel).toBe('Ban Chủ nhiệm')
    // Ẩn bình luận gốc thì các trả lời của nó cũng không hiện và không được đếm.
    expect((await call('managerA', 'POST', `/portal/feed/comments/${root}/hide`)).statusCode).toBe(200)
    const left = (await call('memberA', 'GET', `/portal/feed/${id}/comments`)).json()
    expect(left.items.every((c: { id: string; parentId: string | null }) => c.id !== root && c.parentId !== root)).toBe(true)
    const pinned = async (value: boolean) => (await call('memberA', 'GET', `/portal/feed?departmentId=${deptA}&pinned=${value}&pageSize=100`)).json().items as { id: string; pinned: boolean }[]
    expect((await pinned(false)).some((p) => p.id === id)).toBe(true)
    expect((await pinned(true)).every((p) => p.pinned)).toBe(true)
    const off = (await call('memberA', 'GET', `/portal/feed?departmentId=${deptB}`)).json()
    expect(off.items).toEqual([])
  })

  it('thích bình luận bị từ chối: 401, bài ngoài phạm vi 404', async () => {
    const id = await newPost('managerA', 'Riêng ban A', 'DEPARTMENT', deptA)
    const commentId = (await call('memberA', 'POST', `/portal/feed/${id}/comments`, { body: 'A' })).json().id as string
    expect((await call(null, 'POST', `/portal/feed/comments/${commentId}/like`)).statusCode).toBe(401)
    expect((await call('memberB', 'POST', `/portal/feed/comments/${commentId}/like`)).statusCode).toBe(404)
  })

  it('ảnh đính kèm: chỉ dùng tệp FEED_IMAGE của chính mình; ngoài phạm vi 404', async () => {
    const file = (purpose: 'FEED_IMAGE' | 'AVATAR', uploadedById: string) =>
      db.storedFile.create({
        data: { storageKey: `feed-test/${randomUUID()}`, originalName: 'a.png', mimeType: 'image/png', size: 1, purpose, uploadedById, scanStatus: 'CLEAN' },
      })
    const mine = await file('FEED_IMAGE', ids.board)
    const foreign = await file('FEED_IMAGE', ids.managerA)
    const wrongPurpose = await file('AVATAR', ids.board)
    for (const f of [foreign, wrongPurpose]) {
      expect((await call('board', 'POST', '/portal/feed', { audience: 'ALL', body: 'x', imageFileId: f.id })).statusCode).toBe(422)
    }
    const created = await call('managerA', 'POST', '/portal/feed', { audience: 'DEPARTMENT', departmentId: deptA, body: 'Có ảnh', imageFileId: mine.id })
    expect(created.statusCode).toBe(422)
    const ok = await call('board', 'POST', '/portal/feed', { audience: 'DEPARTMENT', departmentId: deptA, body: 'Có ảnh', imageFileId: mine.id })
    expect(ok.statusCode).toBe(201)
    const id = ok.json().id as string
    const post = (await call('memberA', 'GET', '/portal/feed?pageSize=100')).json().items.find((p: { id: string }) => p.id === id)
    expect(post.imageUrl).toBe(`/api/portal/feed/${id}/image`)
    expect((await call(null, 'GET', `/portal/feed/${id}/image`)).statusCode).toBe(401)
    expect((await call('memberB', 'GET', `/portal/feed/${id}/image`)).statusCode).toBe(404)
  })
})
