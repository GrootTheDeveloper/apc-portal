import type { FastifyReply, FastifyRequest } from 'fastify'
import { z } from 'zod'

import { db } from '../../db/client.js'
import { Prisma } from '../../db/generated/client.js'
import { AppError, conflict, forbidden, notFound } from '../../lib/errors.js'
import { pageArgs, pageQuery, toPage } from '../../lib/pagination.js'
import { AUDIT_ACTIONS, audit, type AuditActionName, AuditCategory, AuditResult } from '../audit/service.js'
import { sendStoredFile, type FilesContext } from '../files/service.js'
import { type AuthUser, canAccessDepartment, currentUser, hasRole } from '../auth/rbac.js'

// Bảng tin (docs/09-feed.md): bài của Ban Chủ nhiệm/trưởng ban, thành viên thích và bình luận.

export const MAX_PINNED = 3
export const LEFT_NAME = 'Thành viên đã rời CLB'

const feedQuery = pageQuery.extend({
  authorId: z.string().min(1).max(64).optional(),
  departmentId: z.string().min(1).max(64).optional(),
  pinned: z.enum(['true', 'false']).optional(),
})

export const createPostSchema = z.strictObject({
  audience: z.enum(['ALL', 'DEPARTMENT']),
  departmentId: z.string().min(1).optional(),
  body: z.string({ error: 'Nhập nội dung bài.' }).trim().min(1, 'Nhập nội dung bài.').max(2000, 'Tối đa 2000 ký tự.'),
  imageFileId: z.string().min(1).max(64).optional(),
})
export const createCommentSchema = z.strictObject({
  body: z.string({ error: 'Nhập nội dung bình luận.' }).trim().min(1, 'Nhập nội dung bình luận.').max(500, 'Tối đa 500 ký tự.'),
  parentId: z.string().min(1).max(64).optional(),
})

/** Người còn hoạt động: lượt thích của người khác không tính. Ẩn danh (yêu cầu xóa đã hoàn thành) cũng coi như đã rời. */
const ACTIVE_USER: Prisma.UserWhereInput = {
  status: 'ACTIVE',
  memberStatus: { not: 'LEFT' },
  dataRequests: { none: { type: 'DELETION', status: 'COMPLETED' } },
}

const authorSelect = {
  fullName: true,
  avatarUrl: true,
  status: true,
  memberStatus: true,
  roles: { where: { status: 'ACTIVE' }, select: { role: true, department: { select: { name: true } } } },
  dataRequests: { where: { type: 'DELETION', status: 'COMPLETED' }, select: { id: true }, take: 1 },
} satisfies Prisma.UserSelect
type AuthorRow = Prisma.UserGetPayload<{ select: typeof authorSelect }>

function toAuthor(author: AuthorRow) {
  const left = author.status !== 'ACTIVE' || author.memberStatus === 'LEFT' || author.dataRequests.length > 0
  if (left) return { name: LEFT_NAME, avatarUrl: null, role: null, roleLabel: null }
  const board = author.roles.some((r) => r.role === 'BOARD')
  const manager = author.roles.find((r) => r.role === 'DEPARTMENT_MANAGER')
  const role = board ? 'BOARD' : manager ? 'DEPARTMENT_MANAGER' : null
  // Tên ban đã có sẵn chữ "Ban" (Ban Truyền thông) nên bỏ đi, tránh "Trưởng ban Ban Truyền thông".
  const roleLabel = board ? 'Ban Chủ nhiệm' : manager ? `Trưởng ban ${manager.department?.name.replace(/^Ban\s+/i, '') ?? ''}`.trim() : null
  return { name: author.fullName, avatarUrl: author.avatarUrl, role, roleLabel }
}

const postSelect = {
  id: true,
  audience: true,
  departmentId: true,
  department: { select: { id: true, name: true } },
  body: true,
  imageFileId: true,
  pinned: true,
  createdAt: true,
  authorId: true,
  author: { select: authorSelect },
} satisfies Prisma.FeedPostSelect

const commentSelect = {
  id: true,
  body: true,
  parentId: true,
  createdAt: true,
  authorId: true,
  author: { select: authorSelect },
} satisfies Prisma.FeedCommentSelect

type CommentRow = Prisma.FeedCommentGetPayload<{ select: typeof commentSelect }>

/** Ai xem được bài nào: Toàn CLB cho mọi thành viên; bài một ban cho thành viên ban đó, quản lý ban đó và BOARD. */
function visibleWhere(user: AuthUser): Prisma.FeedPostWhereInput {
  if (hasRole(user, 'BOARD')) return { status: 'ACTIVE' }
  const departments = new Set<string>()
  if (user.departmentId) departments.add(user.departmentId)
  for (const grant of user.roles) {
    if (grant.role === 'DEPARTMENT_MANAGER' && grant.departmentId) departments.add(grant.departmentId)
  }
  return { status: 'ACTIVE', OR: [{ audience: 'ALL' }, { departmentId: { in: [...departments] } }] }
}

/** BOARD hoặc quản lý ban của bài (bài Toàn CLB chỉ BOARD). */
const canModerate = (user: AuthUser, post: { departmentId: string | null }) =>
  hasRole(user, 'BOARD') || (post.departmentId !== null && canAccessDepartment(user, post.departmentId))

/** Tải bài xem được, không thì 404 (không lộ bài ngoài phạm vi). */
async function loadVisible(user: AuthUser, id: string) {
  const post = await db.feedPost.findFirst({ where: { id, ...visibleWhere(user) }, select: postSelect })
  if (!post) throw notFound()
  return post
}

/** Bình luận còn hiện: trả lời của một bình luận gốc đã ẩn thì ẩn theo. */
const VISIBLE_COMMENT = {
  status: 'ACTIVE',
  OR: [{ parentId: null }, { parent: { status: 'ACTIVE' } }],
} satisfies Prisma.FeedCommentWhereInput

type CommentMeta = { counts: Map<string, number>; mine: Set<string> }

/** Số lượt thích (chỉ người còn hoạt động) và các bình luận mà người xem đã thích. */
async function commentMeta(userId: string, commentIds: string[]): Promise<CommentMeta> {
  const [counts, mine] = await Promise.all([
    db.feedCommentLike.groupBy({ by: ['commentId'], where: { commentId: { in: commentIds }, user: ACTIVE_USER }, _count: true }),
    db.feedCommentLike.findMany({ where: { commentId: { in: commentIds }, userId }, select: { commentId: true } }),
  ])
  return { counts: new Map(counts.map((r) => [r.commentId, r._count])), mine: new Set(mine.map((r) => r.commentId)) }
}

function toComment(user: AuthUser, row: CommentRow, post: { departmentId: string | null }, meta: CommentMeta) {
  return {
    id: row.id,
    parentId: row.parentId,
    body: row.body,
    createdAt: row.createdAt,
    author: toAuthor(row.author),
    likeCount: meta.counts.get(row.id) ?? 0,
    likedByMe: meta.mine.has(row.id),
    canHide: row.authorId === user.id || canModerate(user, post),
  }
}

const imageUrlOf = (post: { id: string; imageFileId: string | null }) => (post.imageFileId ? `/api/portal/feed/${post.id}/image` : null)

async function feedAudit(
  request: FastifyRequest,
  action: AuditActionName,
  targetType: string,
  targetId: string,
  metadata: Record<string, unknown> = {},
) {
  await audit(request, { action, targetType, targetId, category: AuditCategory.BUSINESS, result: AuditResult.SUCCESS, metadata })
}

export async function listFeed(request: FastifyRequest, rawQuery: unknown) {
  const user = currentUser(request)
  const query = feedQuery.parse(rawQuery)
  const where: Prisma.FeedPostWhereInput = {
    AND: [
      visibleWhere(user),
      ...(query.authorId ? [{ authorId: query.authorId }] : []),
      ...(query.departmentId ? [{ departmentId: query.departmentId }] : []),
      ...(query.pinned ? [{ pinned: query.pinned === 'true' }] : []),
    ],
  }
  const [posts, total] = await db.$transaction([
    db.feedPost.findMany({
      where,
      select: postSelect,
      orderBy: [{ pinned: 'desc' }, { createdAt: 'desc' }],
      ...pageArgs(query),
    }),
    db.feedPost.count({ where }),
  ])
  const ids = posts.map((p) => p.id)
  const [likes, comments, mine, latest] = await Promise.all([
    db.feedLike.groupBy({ by: ['postId'], where: { postId: { in: ids }, user: ACTIVE_USER }, _count: true }),
    db.feedComment.groupBy({ by: ['postId'], where: { postId: { in: ids }, ...VISIBLE_COMMENT }, _count: true }),
    db.feedLike.findMany({ where: { postId: { in: ids }, userId: user.id }, select: { postId: true } }),
    // Mỗi bài lấy 2 bình luận gốc mới nhất kèm các trả lời của chúng.
    // Tối đa 20 bài mỗi trang nên vài chục truy vấn nhỏ; ponytail: gộp bằng window function nếu số bài mỗi trang tăng.
    Promise.all(
      ids.map(async (postId) => {
        const roots = await db.feedComment.findMany({
          where: { postId, status: 'ACTIVE', parentId: null },
          select: commentSelect,
          orderBy: { createdAt: 'desc' },
          take: 2,
        })
        const replies = await db.feedComment.findMany({
          where: { postId, status: 'ACTIVE', parentId: { in: roots.map((r) => r.id) } },
          select: commentSelect,
          orderBy: { createdAt: 'asc' },
        })
        return [...roots.reverse(), ...replies]
      }),
    ),
  ])
  const meta = await commentMeta(user.id, latest.flat().map((c) => c.id))
  const likeCount = new Map(likes.map((r) => [r.postId, r._count]))
  const commentCount = new Map(comments.map((r) => [r.postId, r._count]))
  const liked = new Set(mine.map((r) => r.postId))
  const items = posts.map((post, index) => ({
    id: post.id,
    body: post.body,
    imageUrl: imageUrlOf(post),
    audience: post.audience,
    department: post.department,
    pinned: post.pinned,
    createdAt: post.createdAt,
    author: toAuthor(post.author),
    likeCount: likeCount.get(post.id) ?? 0,
    commentCount: commentCount.get(post.id) ?? 0,
    likedByMe: liked.has(post.id),
    latestComments: (latest[index] ?? []).map((c) => toComment(user, c, post, meta)),
    canArchive: post.authorId === user.id || hasRole(user, 'BOARD'),
    canPin: hasRole(user, 'BOARD'),
    canModerate: canModerate(user, post),
  }))
  return toPage(items, total, query)
}

export async function createPost(request: FastifyRequest, rawInput: unknown) {
  const user = currentUser(request)
  const input = createPostSchema.parse(rawInput)
  let departmentId: string | null = null
  if (input.audience === 'DEPARTMENT') {
    if (!input.departmentId) throw forbidden('Chọn ban nhận bài.')
    if (!canAccessDepartment(user, input.departmentId)) throw forbidden('Bạn chỉ đăng được cho ban mình quản lý.')
    const department = await db.department.findFirst({ where: { id: input.departmentId, status: 'ACTIVE' }, select: { id: true } })
    if (!department) throw notFound('Không tìm thấy ban.')
    departmentId = department.id
  } else if (!hasRole(user, 'BOARD')) {
    throw forbidden('Chỉ Ban Chủ nhiệm đăng được cho toàn CLB.')
  }
  if (input.imageFileId) {
    // Ảnh phải do chính người đăng tải lên với mục đích FEED_IMAGE.
    const file = await db.storedFile.findFirst({
      where: { id: input.imageFileId, uploadedById: user.id, purpose: 'FEED_IMAGE' },
      select: { id: true },
    })
    if (!file) throw new AppError(422, 'validation', 'Ảnh đính kèm không hợp lệ. Hãy tải ảnh lên lại.')
  }
  const post = await db.feedPost.create({
    data: { authorId: user.id, audience: input.audience, departmentId, body: input.body, imageFileId: input.imageFileId ?? null },
    select: { id: true },
  })
  await feedAudit(request, AUDIT_ACTIONS.FEED_POST_CREATE, 'FEED_POST', post.id, { audience: input.audience, departmentId })
  return post
}

export async function archivePost(request: FastifyRequest, id: string) {
  const user = currentUser(request)
  const post = await loadVisible(user, id)
  if (post.authorId !== user.id && !hasRole(user, 'BOARD')) throw forbidden()
  await db.feedPost.update({ where: { id }, data: { status: 'ARCHIVED', pinned: false } })
  await feedAudit(request, AUDIT_ACTIONS.FEED_POST_ARCHIVE, 'FEED_POST', id)
  return { id }
}

export async function setPinned(request: FastifyRequest, id: string, pinned: boolean) {
  const user = currentUser(request)
  const post = await loadVisible(user, id)
  if (!hasRole(user, 'BOARD')) throw forbidden('Chỉ Ban Chủ nhiệm ghim được bài.')
  if (pinned && !post.pinned) {
    // Tối đa 3 bài ghim cho mỗi phạm vi (Toàn CLB hoặc từng ban).
    const count = await db.feedPost.count({
      where: { status: 'ACTIVE', pinned: true, audience: post.audience, departmentId: post.departmentId },
    })
    if (count >= MAX_PINNED) throw conflict(`Mỗi phạm vi chỉ ghim tối đa ${MAX_PINNED} bài. Bỏ ghim một bài trước.`)
  }
  await db.feedPost.update({ where: { id }, data: { pinned } })
  await feedAudit(request, pinned ? AUDIT_ACTIONS.FEED_POST_PIN : AUDIT_ACTIONS.FEED_POST_UNPIN, 'FEED_POST', id)
  return { id, pinned }
}

/** Thích là bật/tắt: mỗi người một lượt mỗi bài (unique postId+userId). */
export async function toggleLike(request: FastifyRequest, id: string) {
  const user = currentUser(request)
  await loadVisible(user, id)
  const removed = await db.feedLike.deleteMany({ where: { postId: id, userId: user.id } })
  if (removed.count === 0) {
    // Hai yêu cầu song song cùng tạo: bản thứ hai trùng unique thì coi như đã thích.
    await db.feedLike.create({ data: { postId: id, userId: user.id } }).catch((error) => {
      if (!(error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002')) throw error
    })
  }
  const likeCount = await db.feedLike.count({ where: { postId: id, user: ACTIVE_USER } })
  return { liked: removed.count === 0, likeCount }
}

export async function listComments(request: FastifyRequest, id: string, rawQuery: unknown) {
  const user = currentUser(request)
  const query = pageQuery.parse(rawQuery)
  const post = await loadVisible(user, id)
  const where: Prisma.FeedCommentWhereInput = { postId: id, ...VISIBLE_COMMENT }
  const [rows, total] = await db.$transaction([
    db.feedComment.findMany({ where, select: commentSelect, orderBy: { createdAt: 'asc' }, ...pageArgs(query) }),
    db.feedComment.count({ where }),
  ])
  const meta = await commentMeta(user.id, rows.map((r) => r.id))
  return toPage(rows.map((row) => toComment(user, row, post, meta)), total, query)
}

export async function createComment(request: FastifyRequest, id: string, rawInput: unknown) {
  const user = currentUser(request)
  const input = createCommentSchema.parse(rawInput)
  const post = await loadVisible(user, id)
  // Chỉ một cấp: trả lời một trả lời thì gắn vào bình luận gốc.
  let parentId: string | null = null
  if (input.parentId) {
    const parent = await db.feedComment.findFirst({
      where: { id: input.parentId, postId: id, ...VISIBLE_COMMENT },
      select: { id: true, parentId: true },
    })
    if (!parent) throw notFound('Không tìm thấy bình luận để trả lời.')
    parentId = parent.parentId ?? parent.id
  }
  const row = await db.feedComment.create({
    data: { postId: id, authorId: user.id, body: input.body, parentId },
    select: commentSelect,
  })
  return toComment(user, row, post, { counts: new Map(), mine: new Set() })
}

/** Thích bình luận là bật/tắt, như thích bài. */
export async function toggleCommentLike(request: FastifyRequest, id: string) {
  const user = currentUser(request)
  const comment = await db.feedComment.findFirst({ where: { id, status: 'ACTIVE', post: visibleWhere(user) }, select: { id: true } })
  if (!comment) throw notFound()
  const removed = await db.feedCommentLike.deleteMany({ where: { commentId: id, userId: user.id } })
  if (removed.count === 0) {
    await db.feedCommentLike.create({ data: { commentId: id, userId: user.id } }).catch((error) => {
      if (!(error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002')) throw error
    })
  }
  const likeCount = await db.feedCommentLike.count({ where: { commentId: id, user: ACTIVE_USER } })
  return { liked: removed.count === 0, likeCount }
}

/** Ảnh đính kèm bài: cùng phạm vi xem với bài, ngoài phạm vi 404. */
export async function sendPostImage(context: FilesContext, request: FastifyRequest, reply: FastifyReply, id: string) {
  const user = currentUser(request)
  const post = await db.feedPost.findFirst({ where: { id, ...visibleWhere(user) }, select: { imageFileId: true } })
  if (!post?.imageFileId) throw notFound()
  return sendStoredFile(context, reply, { id: post.imageFileId, purpose: 'FEED_IMAGE' }, 'private, max-age=300')
}

export async function hideComment(request: FastifyRequest, id: string) {
  const user = currentUser(request)
  const comment = await db.feedComment.findFirst({
    where: { id, status: 'ACTIVE', post: visibleWhere(user) },
    select: { id: true, authorId: true, post: { select: { id: true, departmentId: true } } },
  })
  if (!comment) throw notFound()
  if (comment.authorId !== user.id && !canModerate(user, comment.post)) throw forbidden()
  await db.feedComment.update({ where: { id }, data: { status: 'HIDDEN' } })
  await feedAudit(request, AUDIT_ACTIONS.FEED_COMMENT_HIDE, 'FEED_COMMENT', id, { postId: comment.post.id })
  return { id }
}
