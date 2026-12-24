import { randomUUID } from 'node:crypto'

import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { buildApp } from '../../app.js'
import { loadConfig } from '../../config.js'
import { db } from '../../db/client.js'
import type { AuthUser } from '../auth/rbac.js'
import { LEFT_NAME } from './visibility.js'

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

const call = (user: Key | null, method: 'GET' | 'POST' | 'PATCH', url: string, payload?: unknown) =>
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
  await db.event.deleteMany({ where: { createdById: { in: userIds } } })
  await db.memberNotice.deleteMany({ where: { userId: { in: userIds } } })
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

  it('ghim song song 5 bài cùng phạm vi: không bao giờ quá 3', async () => {
    const posts: string[] = []
    for (let i = 0; i < 5; i += 1) posts.push(await newPost('board', `song song ${i}`, 'DEPARTMENT', deptA))
    const codes = await Promise.all(posts.map(async (id) => (await call('board', 'POST', `/portal/feed/${id}/pin`)).statusCode))
    expect(codes.sort()).toEqual([200, 200, 200, 409, 409])
    expect(await db.feedPost.count({ where: { departmentId: deptA, pinned: true, status: 'ACTIVE' } })).toBe(3)
    for (const id of posts) await call('board', 'POST', `/portal/feed/${id}/unpin`)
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

  it('nói rõ muốn thích: mất câu trả lời rồi bấm lại, hay bấm hai lần liền, vẫn là thích', async () => {
    const id = await newPost('board', 'Mạng chập chờn')
    const commentId = (await call('memberB', 'POST', `/portal/feed/${id}/comments`, { body: 'Hay' })).json().id as string
    for (const url of [`/portal/feed/${id}/like`, `/portal/feed/comments/${commentId}/like`]) {
      const like = (liked: boolean) => call('memberA', 'POST', url, { liked })
      expect((await like(true)).json()).toEqual({ liked: true, likeCount: 1 })
      expect((await like(true)).json()).toEqual({ liked: true, likeCount: 1 })
      await Promise.all([like(false), like(false)])
      expect((await like(false)).json()).toEqual({ liked: false, likeCount: 0 })
      expect((await call('memberA', 'POST', url, { liked: 'có' })).statusCode).toBe(422)
    }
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
    // Người tự ẩn còn thấy một dòng để hiện lại, không kèm nội dung; người khác không thấy gì.
    const mine = (await call('memberA', 'GET', `/portal/feed/${id}/comments`)).json().items
    expect(mine).toHaveLength(1)
    expect(mine[0]).toMatchObject({ id: commentId, hidden: true, body: '' })
    expect((await call('managerA', 'GET', `/portal/feed/${id}/comments`)).json().total).toBe(0)
  })

  it('bảng tin kèm đúng 2 bình luận gốc mới nhất của từng bài, cũ trước, trả lời theo sau', async () => {
    const first = await newPost('board', 'Bài một')
    const second = await newPost('board', 'Bài hai')
    const comment = async (post: string, body: string, parentId?: string) =>
      (await call('memberA', 'POST', `/portal/feed/${post}/comments`, { body, ...(parentId ? { parentId } : {}) })).json().id as string
    const old = await comment(first, 'gốc 1')
    await comment(first, 'gốc 2')
    const latest = await comment(first, 'gốc 3')
    await comment(first, 'trả lời gốc 1', old)
    await comment(first, 'trả lời gốc 3', latest)
    await comment(second, 'chỉ một')
    const items = (await call('memberB', 'GET', '/portal/feed?pageSize=100')).json().items as { id: string; latestComments: { body: string }[] }[]
    const bodies = (id: string) => items.find((item) => item.id === id)!.latestComments.map((c) => c.body)
    expect(bodies(first)).toEqual(['gốc 2', 'gốc 3', 'trả lời gốc 3'])
    expect(bodies(second)).toEqual(['chỉ một'])
  })

  it('bình luận có nhiều trả lời: bảng tin chỉ kèm 3 trả lời mới nhất, số đếm vẫn đủ, GET comments trả hết', async () => {
    const id = await newPost('board', 'Bài hỏi đáp')
    const root = (await call('memberA', 'POST', `/portal/feed/${id}/comments`, { body: 'gốc' })).json().id as string
    const at = Date.now()
    await db.feedComment.createMany({ data: Array.from({ length: 12 }, (_, i) => ({ postId: id, authorId: ids.memberA, parentId: root, body: `trả lời ${i + 1}`, createdAt: new Date(at + i) })) })
    const post = (await call('memberB', 'GET', `/portal/feed?postId=${id}`)).json().items[0]
    expect(post.commentCount).toBe(13)
    expect(post.latestComments.map((c: { body: string }) => c.body)).toEqual(['gốc', 'trả lời 10', 'trả lời 11', 'trả lời 12'])
    expect((await call('memberB', 'GET', `/portal/feed/${id}/comments?pageSize=50`)).json().items).toHaveLength(13)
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
    expect(post.imageUrl).toBe(`/api/portal/feed/${id}/image?v=${mine.id}`)
    expect((await call(null, 'GET', `/portal/feed/${id}/image`)).statusCode).toBe(401)
    expect((await call('memberB', 'GET', `/portal/feed/${id}/image`)).statusCode).toBe(404)
  })

  it('đổi ảnh của bài thì địa chỉ ảnh đổi theo, trình duyệt không hiện lại ảnh cũ đang nhớ', async () => {
    const file = () =>
      db.storedFile.create({
        data: { storageKey: `feed-test/${randomUUID()}`, originalName: 'a.png', mimeType: 'image/png', size: 1, purpose: 'FEED_IMAGE', uploadedById: ids.board, scanStatus: 'CLEAN' },
      })
    const [before, after] = [await file(), await file()]
    const id = (await call('board', 'POST', '/portal/feed', { audience: 'ALL', body: 'Có ảnh', imageFileId: before.id })).json().id as string
    const imageUrl = async () => (await call('memberA', 'GET', `/portal/feed?postId=${id}`)).json().items[0].imageUrl as string
    const old = await imageUrl()
    expect((await call('board', 'PATCH', `/portal/feed/${id}`, { body: 'Có ảnh', imageFileId: after.id })).statusCode).toBe(200)
    expect(await imageUrl()).not.toBe(old)
  })
})

const feedOf = async (user: Key, query = '') =>
  (await call(user, 'GET', `/portal/feed?pageSize=100${query}`)).json().items as { id: string; body: string; hidden: boolean; pinned: boolean; event: Record<string, unknown> | null }[]

describe('PATCH /portal/feed/:id', () => {
  it('người viết sửa được nội dung, có ghi nhật ký', async () => {
    const id = await newPost('managerA', 'Bản nháp', 'DEPARTMENT', deptA)
    expect((await call('managerA', 'PATCH', `/portal/feed/${id}`, { body: 'Bản đã sửa' })).statusCode).toBe(200)
    expect((await feedOf('memberA', `&postId=${id}`)).map((post) => post.body)).toEqual(['Bản đã sửa'])
    expect(await db.auditLog.count({ where: { targetId: id, action: 'feed_post.update' } })).toBe(1)
  })

  it('từ chối: 401, BOARD sửa bài người khác 403, ngoài phạm vi 404, để trống hoặc đổi nơi nhận 422', async () => {
    const id = await newPost('managerA', 'Bài ban A', 'DEPARTMENT', deptA)
    expect((await call(null, 'PATCH', `/portal/feed/${id}`, { body: 'x' })).statusCode).toBe(401)
    expect((await call('board', 'PATCH', `/portal/feed/${id}`, { body: 'x' })).statusCode).toBe(403)
    expect((await call('memberB', 'PATCH', `/portal/feed/${id}`, { body: 'x' })).statusCode).toBe(404)
    expect((await call('managerA', 'PATCH', `/portal/feed/${id}`, { body: ' ' })).statusCode).toBe(422)
    expect((await call('managerA', 'PATCH', `/portal/feed/${id}`, { body: 'x', audience: 'ALL' })).statusCode).toBe(422)
  })
})

describe('ẩn và hiện lại bài', () => {
  it('ẩn thì chỉ người ẩn và BOARD còn thấy; hiện lại thì ban thấy lại, không còn ghim', async () => {
    const id = await newPost('managerA', 'Tạm ẩn', 'DEPARTMENT', deptA)
    expect((await call('board', 'POST', `/portal/feed/${id}/pin`)).statusCode).toBe(200)
    expect((await call('managerA', 'POST', `/portal/feed/${id}/hide`)).statusCode).toBe(200)
    expect(await feedOf('memberA', `&postId=${id}`)).toEqual([])
    expect((await feedOf('managerA', `&postId=${id}`))[0]).toMatchObject({ hidden: true })
    expect((await feedOf('board', `&postId=${id}`))[0]).toMatchObject({ hidden: true })
    expect((await call('memberA', 'POST', `/portal/feed/${id}/like`)).statusCode).toBe(404)
    expect((await call('managerA', 'POST', `/portal/feed/${id}/restore`)).statusCode).toBe(200)
    expect((await feedOf('memberA', `&postId=${id}`))[0]).toMatchObject({ hidden: false, pinned: false })
  })

  it('bước sai 409; BOARD ẩn thì người viết không tự hiện lại được (404)', async () => {
    const id = await newPost('managerA', 'Bị ẩn', 'DEPARTMENT', deptA)
    expect((await call('managerA', 'POST', `/portal/feed/${id}/restore`)).statusCode).toBe(409)
    expect((await call('board', 'POST', `/portal/feed/${id}/hide`)).statusCode).toBe(200)
    expect((await call('board', 'POST', `/portal/feed/${id}/hide`)).statusCode).toBe(409)
    expect((await call('managerA', 'POST', `/portal/feed/${id}/restore`)).statusCode).toBe(404)
    expect((await call('board', 'POST', `/portal/feed/${id}/restore`)).statusCode).toBe(200)
  })

  it('từ chối: 401, người xem 403, ngoài phạm vi 404', async () => {
    const id = await newPost('managerA', 'Bài ban A', 'DEPARTMENT', deptA)
    for (const action of ['hide', 'restore']) {
      expect((await call(null, 'POST', `/portal/feed/${id}/${action}`)).statusCode).toBe(401)
      expect((await call('memberA', 'POST', `/portal/feed/${id}/${action}`)).statusCode).toBe(403)
      expect((await call('memberB', 'POST', `/portal/feed/${id}/${action}`)).statusCode).toBe(404)
    }
  })
})

describe('POST /portal/feed/comments/:id/restore', () => {
  it('trưởng ban hiện lại được bình luận trong bài ban mình; hiện lần nữa 409', async () => {
    const id = await newPost('managerA', 'Bài ban A', 'DEPARTMENT', deptA)
    const comment = (await call('memberA', 'POST', `/portal/feed/${id}/comments`, { body: 'Của A' })).json().id as string
    await call('managerA', 'POST', `/portal/feed/comments/${comment}/hide`)
    // Người viết không thấy dòng này và không tự hiện lại được vì người khác đã ẩn.
    expect((await call('memberA', 'GET', `/portal/feed/${id}/comments`)).json().total).toBe(0)
    expect((await call(null, 'POST', `/portal/feed/comments/${comment}/restore`)).statusCode).toBe(401)
    expect((await call('memberA', 'POST', `/portal/feed/comments/${comment}/restore`)).statusCode).toBe(404)
    expect((await call('managerA', 'POST', `/portal/feed/comments/${comment}/restore`)).statusCode).toBe(200)
    expect((await call('managerA', 'POST', `/portal/feed/comments/${comment}/restore`)).statusCode).toBe(409)
    expect((await call('memberA', 'GET', `/portal/feed/${id}/comments`)).json().items[0]).toMatchObject({ hidden: false, body: 'Của A' })
  })
})

describe('GET /portal/feed/audiences', () => {
  it('trưởng ban chỉ thấy ban mình kèm số bạn sẽ đọc; BOARD thấy cả CLB', async () => {
    const mine = (await call('managerA', 'GET', '/portal/feed/audiences')).json().items
    const readers = await db.user.count({ where: { departmentId: deptA, status: 'ACTIVE', id: { not: ids.managerA } } })
    expect(mine).toEqual([{ departmentId: deptA, name: `Ban A ${tag}`, readers }])
    const all = (await call('board', 'GET', '/portal/feed/audiences')).json().items
    expect(all[0]).toMatchObject({ departmentId: null, name: 'Cả CLB' })
    expect(all.some((item: { departmentId: string }) => item.departmentId === deptB)).toBe(true)
  })

  it('từ chối: 401, thành viên 403', async () => {
    expect((await call(null, 'GET', '/portal/feed/audiences')).statusCode).toBe(401)
    expect((await call('memberA', 'GET', '/portal/feed/audiences')).statusCode).toBe(403)
  })
})

describe('đăng bài kèm ghim hoặc sự kiện', () => {
  it('trưởng ban không ghim được; BOARD ghim lúc đăng cũng theo trần 3 bài, kể cả khi bấm cùng lúc', async () => {
    const pinnedPost = { audience: 'DEPARTMENT', departmentId: deptA, body: 'Quan trọng', pinned: true }
    expect((await call('managerA', 'POST', '/portal/feed', pinnedPost)).statusCode).toBe(403)
    await db.feedPost.updateMany({ where: { departmentId: deptA }, data: { pinned: false } })
    const codes = (await Promise.all([1, 2, 3, 4].map(() => call('board', 'POST', '/portal/feed', pinnedPost)))).map((r) => r.statusCode)
    expect(codes.sort()).toEqual([201, 201, 201, 409])
  })

  it('khối sự kiện cho biết tình trạng chỗ, không lộ link họp; người ngoài ban không thấy sự kiện nội bộ', async () => {
    const startAt = new Date(Date.now() + 86_400_000)
    const event = await db.event.create({
      data: { title: 'Họp kín', slug: `hop-kin-${tag}`, description: 'x', eventType: 'Workshop', status: 'PUBLISHED', audience: 'DEPARTMENT', departmentId: deptA, createdById: ids.board, startAt, endAt: new Date(startAt.getTime() + 3_600_000), capacity: 5, onlineUrl: 'https://meet.test/kin' },
    })
    const id = (await call('board', 'POST', '/portal/feed', { audience: 'ALL', body: 'Mời ban A', eventId: event.id })).json()
    // BOARD không thuộc ban A nên không gắn được sự kiện của ban A.
    expect(id.error).toBe('not_found')
    const post = await db.feedPost.create({ data: { authorId: ids.board, audience: 'ALL', body: 'Mời ban A', eventId: event.id } })
    const seen = (await feedOf('memberA', `&postId=${post.id}`))[0]!
    expect(seen.event).toMatchObject({ id: event.id, state: 'open', seatsLeft: 5 })
    expect(JSON.stringify(seen)).not.toContain('meet.test')
    expect((await feedOf('memberB', `&postId=${post.id}`))[0]!.event).toBeNull()
  })
})

describe('giới hạn lượt bấm', () => {
  it('đếm theo từng người: một bạn bấm quá nhiều không chặn bạn khác cùng mạng', async () => {
    const id = await newPost('board', 'Bấm liên tục')
    const like = async (key: Key) => (await call(key, 'POST', `/portal/feed/${id}/like`)).statusCode
    let last = 0
    for (let i = 0; i < 31; i += 1) last = await like('memberB')
    expect(last).toBe(429)
    expect(await like('managerA')).toBe(200)
  })
})
