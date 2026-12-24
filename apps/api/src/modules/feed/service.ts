import type { FastifyReply, FastifyRequest } from 'fastify'
import { z } from 'zod'

import { db } from '../../db/client.js'
import type { Prisma } from '../../db/generated/client.js'
import { AppError, conflict, forbidden, notFound } from '../../lib/errors.js'
import { pageArgs, pageQuery, toPage } from '../../lib/pagination.js'
import { AUDIT_ACTIONS, audit, type AuditActionName, AuditCategory, AuditResult } from '../audit/service.js'
import { type AuthUser, canAccessDepartment, currentUser, departmentScope, hasRole } from '../auth/rbac.js'
import { seatSelect, toSeat } from '../events/seats.js'
import { memberVisibleWhere } from '../events/service.js'
import { sendStoredFile, type FilesContext } from '../files/service.js'
import { notify } from '../notices/notify.js'
import { authorSelect, toAuthor, VISIBLE_COMMENT, visibleWhere } from './visibility.js'

// Bảng tin (docs/09-feed.md): bài của Ban Chủ nhiệm/trưởng ban, thành viên thích và bình luận.

export const MAX_PINNED = 3
/** Số bình luận gốc mới nhất hiện sẵn dưới mỗi bài. */
const PREVIEW = 2
/** Số trả lời mới nhất hiện sẵn dưới mỗi bình luận gốc; đọc thêm thì gọi GET comments. */
const PREVIEW_REPLIES = 3

const feedQuery = pageQuery.extend({
  postId: z.string().min(1).max(64).optional(),
  authorId: z.string().min(1).max(64).optional(),
  departmentId: z.string().min(1).max(64).optional(),
  pinned: z.enum(['true', 'false']).optional(),
})

const postBody = z
  .string({ error: 'Bạn viết nội dung bài giúp tụi mình nhé.' })
  .trim()
  .min(1, 'Bạn viết nội dung bài giúp tụi mình nhé.')
  .max(2000, 'Bài dài tối đa 2000 ký tự, bạn rút ngắn lại một chút nhé.')
const fileId = z.string().min(1).max(64)

export const createPostSchema = z.strictObject({
  audience: z.enum(['ALL', 'DEPARTMENT']),
  departmentId: z.string().min(1).optional(),
  body: postBody,
  imageFileId: fileId.optional(),
  pinned: z.boolean().optional(),
  eventId: z.string().min(1).max(64).optional(),
})
/** Sửa bài: không đổi được nơi nhận. `imageFileId: null` là bỏ ảnh. */
export const updatePostSchema = z.strictObject({ body: postBody, imageFileId: fileId.nullable().optional() })
export const createCommentSchema = z.strictObject({
  body: z
    .string({ error: 'Bạn viết bình luận giúp tụi mình nhé.' })
    .trim()
    .min(1, 'Bạn viết bình luận giúp tụi mình nhé.')
    .max(500, 'Bình luận dài tối đa 500 ký tự, bạn rút ngắn lại một chút nhé.'),
  parentId: z.string().min(1).max(64).optional(),
})

/** Người còn hoạt động: lượt thích của người khác không tính. Ẩn danh (yêu cầu xóa đã hoàn thành) cũng coi như đã rời. */
const ACTIVE_USER: Prisma.UserWhereInput = {
  status: 'ACTIVE',
  memberStatus: { not: 'LEFT' },
  dataRequests: { none: { type: 'DELETION', status: 'COMPLETED' } },
}
/** Người đang sinh hoạt, để đếm và báo khi có bài mới. */
const READERS = { status: 'ACTIVE', memberStatus: { notIn: ['LEFT', 'ALUMNI'] } } satisfies Prisma.UserWhereInput

const commentSelect = (userId: string) =>
  ({
    id: true,
    body: true,
    parentId: true,
    createdAt: true,
    status: true,
    hiddenById: true,
    authorId: true,
    author: { select: authorSelect },
    _count: { select: { likes: { where: { user: ACTIVE_USER } } } },
    likes: { where: { userId }, select: { userId: true } },
  }) satisfies Prisma.FeedCommentSelect
type CommentRow = Prisma.FeedCommentGetPayload<{ select: ReturnType<typeof commentSelect> }>

const postSelect = (userId: string) =>
  ({
    id: true,
    audience: true,
    status: true,
    departmentId: true,
    department: { select: { id: true, name: true } },
    body: true,
    imageFileId: true,
    pinned: true,
    createdAt: true,
    authorId: true,
    author: { select: authorSelect },
    eventId: true,
    newsPost: { select: { id: true, slug: true, title: true, scope: true } },
    _count: { select: { likes: { where: { user: ACTIVE_USER } }, comments: { where: VISIBLE_COMMENT } } },
    likes: { where: { userId }, select: { userId: true } },
    comments: {
      where: { parentId: null },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: PREVIEW * 3, // Dư ra để bình luận đã ẩn không chiếm chỗ của bình luận hiện sẵn.
      select: { ...commentSelect(userId), replies: { select: commentSelect(userId), orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], take: PREVIEW_REPLIES * 3 } },
    },
  }) satisfies Prisma.FeedPostSelect
type PostRow = Prisma.FeedPostGetPayload<{ select: ReturnType<typeof postSelect> }>

/** BOARD hoặc quản lý ban của bài (bài Toàn CLB chỉ BOARD). */
const canModerate = (user: AuthUser, post: { departmentId: string | null }) =>
  hasRole(user, 'BOARD') || (post.departmentId !== null && canAccessDepartment(user, post.departmentId))

/** Hiện lại bình luận: người quản lý bài, hoặc tác giả khi chính mình đã ẩn. */
const canRestoreComment = (user: AuthUser, comment: { authorId: string; hiddenById: string | null }, post: { departmentId: string | null }) =>
  canModerate(user, post) || (comment.authorId === user.id && comment.hiddenById === user.id)

/** Bài đang ẩn mà người này hiện lại được. */
const restorableWhere = (user: AuthUser): Prisma.FeedPostWhereInput => ({
  status: 'HIDDEN',
  ...(hasRole(user, 'BOARD') ? {} : { authorId: user.id, hiddenById: user.id }),
})

/** Tải bài xem được, không thì 404 (không lộ bài ngoài phạm vi). */
async function loadVisible(user: AuthUser, id: string) {
  const post = await db.feedPost.findFirst({
    where: { id, ...visibleWhere(user) },
    select: { id: true, authorId: true, audience: true, departmentId: true, pinned: true },
  })
  if (!post) throw notFound('Bài này không còn nữa hoặc bạn chưa xem được.')
  return post
}

function toComment(user: AuthUser, row: CommentRow, post: { departmentId: string | null }) {
  const hidden = row.status === 'HIDDEN'
  return {
    id: row.id,
    parentId: row.parentId,
    hidden,
    body: hidden ? '' : row.body,
    createdAt: row.createdAt,
    author: toAuthor(row.author),
    likeCount: row._count.likes,
    likedByMe: row.likes.length > 0,
    canHide: !hidden && (row.authorId === user.id || canModerate(user, post)),
  }
}

/** Vài bình luận gốc mới nhất kèm vài trả lời mới nhất; xen giữa là bình luận đã ẩn mà người này hiện lại được. */
function previewComments(user: AuthUser, post: PostRow) {
  const shown: CommentRow[][] = []
  let active = 0
  for (const { replies, ...root } of post.comments) {
    if (root.status === 'HIDDEN') {
      if (canRestoreComment(user, root, post)) shown.push([root])
      continue
    }
    if (active === PREVIEW) break
    active += 1
    const seen = replies.filter((reply) => reply.status === 'ACTIVE' || canRestoreComment(user, reply, post))
    shown.push([root, ...seen.slice(0, PREVIEW_REPLIES).reverse()])
  }
  return shown.reverse().flat()
}

function feedAudit(tx: Prisma.TransactionClient, request: FastifyRequest, action: AuditActionName, targetId: string, metadata: Record<string, unknown> = {}) {
  const targetType = action.startsWith('feed_comment') ? 'FEED_COMMENT' : 'FEED_POST'
  return audit(request, { action, targetType, targetId, category: AuditCategory.BUSINESS, result: AuditResult.SUCCESS, metadata }, tx)
}

export async function listFeed(request: FastifyRequest, rawQuery: unknown) {
  const user = currentUser(request)
  const query = feedQuery.parse(rawQuery)
  const where: Prisma.FeedPostWhereInput = {
    AND: [
      { OR: [visibleWhere(user), restorableWhere(user)] },
      ...(query.postId ? [{ id: query.postId }] : []),
      ...(query.authorId ? [{ authorId: query.authorId }] : []),
      ...(query.departmentId ? [{ departmentId: query.departmentId }] : []),
      ...(query.pinned ? [{ pinned: query.pinned === 'true' }] : []),
    ],
  }
  const [posts, total] = await db.$transaction([
    db.feedPost.findMany({
      where,
      select: postSelect(user.id),
      orderBy: [{ pinned: 'desc' }, { createdAt: 'desc' }, { id: 'desc' }],
      ...pageArgs(query),
    }),
    db.feedPost.count({ where }),
  ])
  // Bài Toàn CLB có thể kèm sự kiện nội bộ của một ban: người ngoài ban không thấy sự kiện đó.
  const events = await db.event.findMany({
    where: { id: { in: posts.flatMap((post) => post.eventId ?? []) }, ...memberVisibleWhere(user) },
    select: seatSelect(user.id),
  })
  const seats = new Map(events.map((event) => [event.id, toSeat(event)]))
  const items = posts.map((post) => {
    const hidden = post.status === 'HIDDEN'
    const mine = post.authorId === user.id
    const board = hasRole(user, 'BOARD')
    return {
      id: post.id,
      hidden,
      body: post.body,
      // Kèm mã tệp để đổi ảnh thì địa chỉ đổi theo, trình duyệt không hiện lại ảnh cũ đang nhớ.
      imageUrl: post.imageFileId && !hidden ? `/api/portal/feed/${post.id}/image?v=${post.imageFileId}` : null,
      audience: post.audience,
      department: post.department,
      pinned: post.pinned,
      createdAt: post.createdAt,
      author: toAuthor(post.author),
      event: (post.eventId && seats.get(post.eventId)) || null,
      news: post.newsPost,
      likeCount: post._count.likes,
      commentCount: post._count.comments,
      likedByMe: post.likes.length > 0,
      latestComments: previewComments(user, post).map((comment) => toComment(user, comment, post)),
      canEdit: mine,
      canArchive: mine || board,
      canPin: board,
    }
  })
  return toPage(items, total, query)
}

/** Nơi người này đăng bài tới được, kèm số bạn sẽ thấy bài (không tính mình). */
export async function listAudiences(request: FastifyRequest) {
  const user = currentUser(request)
  const others = { ...READERS, id: { not: user.id } }
  const { departmentId: managed } = departmentScope(user)
  const [departments, everyone] = await Promise.all([
    db.department.findMany({
      where: { status: 'ACTIVE', ...(managed ? { id: managed } : {}) },
      select: { id: true, name: true, _count: { select: { users: { where: others } } } },
      orderBy: [{ order: 'asc' }, { name: 'asc' }],
    }),
    hasRole(user, 'BOARD') ? db.user.count({ where: others }) : null,
  ])
  return {
    items: [
      ...(everyone === null ? [] : [{ departmentId: null, name: 'Cả CLB', readers: everyone }]),
      ...departments.map((department) => ({ departmentId: department.id, name: department.name, readers: department._count.users })),
    ],
  }
}

/** Ảnh phải do chính người đăng tải lên với mục đích FEED_IMAGE. */
async function assertOwnImage(userId: string, imageFileId: string) {
  const file = await db.storedFile.findFirst({ where: { id: imageFileId, uploadedById: userId, purpose: 'FEED_IMAGE' }, select: { id: true } })
  if (!file) throw new AppError(422, 'validation', 'Tụi mình chưa dùng được ảnh này. Bạn tải ảnh lên lại giúp nhé.')
}

/** Tối đa 3 bài ghim cho mỗi phạm vi (Toàn CLB hoặc từng ban). Khóa theo phạm vi để hai người ghim cùng lúc không vượt. */
async function assertPinSlot(tx: Prisma.TransactionClient, scope: { audience: 'ALL' | 'DEPARTMENT'; departmentId: string | null }) {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`feed-pin:${scope.departmentId ?? 'all'}`}))`
  const count = await tx.feedPost.count({ where: { status: 'ACTIVE', pinned: true, audience: scope.audience, departmentId: scope.departmentId } })
  if (count >= MAX_PINNED) throw conflict(`Đang có ${MAX_PINNED} bài được ghim rồi. Bạn bỏ ghim một bài trước nhé.`)
}

export async function createPost(request: FastifyRequest, rawInput: unknown) {
  const user = currentUser(request)
  const input = createPostSchema.parse(rawInput)
  const board = hasRole(user, 'BOARD')
  let departmentId: string | null = null
  if (input.audience === 'DEPARTMENT') {
    if (!input.departmentId) throw forbidden('Bạn chọn ban nhận bài giúp tụi mình nhé.')
    if (!canAccessDepartment(user, input.departmentId)) throw forbidden('Bạn chỉ đăng được cho ban mình quản lý.')
    const department = await db.department.findFirst({ where: { id: input.departmentId, status: 'ACTIVE' }, select: { id: true } })
    if (!department) throw notFound('Tụi mình không tìm thấy ban này, bạn chọn lại nhé.')
    departmentId = department.id
  } else if (!board) {
    throw forbidden('Chỉ Ban Chủ nhiệm đăng được cho cả CLB.')
  }
  if (input.pinned && !board) throw forbidden('Chỉ Ban Chủ nhiệm ghim được bài.')
  if (input.imageFileId) await assertOwnImage(user.id, input.imageFileId)
  if (input.eventId && !(await db.event.count({ where: { id: input.eventId, ...memberVisibleWhere(user) } }))) throw notFound('Tụi mình không tìm thấy buổi này, bạn chọn lại nhé.')

  const scope = { audience: input.audience, departmentId }
  return db.$transaction(async (tx) => {
    if (input.pinned) await assertPinSlot(tx, scope)
    const post = await tx.feedPost.create({
      data: { ...scope, authorId: user.id, body: input.body, imageFileId: input.imageFileId ?? null, pinned: input.pinned ?? false, eventId: input.eventId ?? null },
      select: { id: true },
    })
    if (departmentId) {
      const members = await tx.user.findMany({ where: { ...READERS, departmentId }, select: { id: true } })
      await notify(tx, { type: 'DEPARTMENT_POST', refId: post.id, userIds: members.map((member) => member.id), actorId: user.id })
    }
    await feedAudit(tx, request, AUDIT_ACTIONS.FEED_POST_CREATE, post.id, { ...scope, pinned: input.pinned ?? false })
    return post
  })
}

export async function updatePost(request: FastifyRequest, id: string, rawInput: unknown) {
  const user = currentUser(request)
  const { body, imageFileId } = updatePostSchema.parse(rawInput)
  const post = await loadVisible(user, id)
  if (post.authorId !== user.id) throw forbidden('Chỉ người viết sửa được bài này.')
  if (imageFileId) await assertOwnImage(user.id, imageFileId)
  await db.$transaction(async (tx) => {
    await changePost(tx, id, 'ACTIVE', { body, ...(imageFileId === undefined ? {} : { imageFileId }) })
    await feedAudit(tx, request, AUDIT_ACTIONS.FEED_POST_UPDATE, id)
  })
  return { id }
}

/** Đổi bài kèm điều kiện trạng thái: bài vừa bị ẩn hay xóa ở máy khác thì 409. */
async function changePost(tx: Prisma.TransactionClient, id: string, from: 'ACTIVE' | 'HIDDEN', data: Prisma.FeedPostUncheckedUpdateManyInput) {
  const { count } = await tx.feedPost.updateMany({ where: { id, status: from }, data })
  if (count === 0) throw conflict('Bài này vừa thay đổi. Bạn tải lại trang giúp tụi mình nhé.')
}

/** Người viết hoặc BOARD; bài đang ẩn thì chỉ người hiện lại được mới thấy. */
async function loadOwned(user: AuthUser, id: string) {
  const post = await db.feedPost.findFirst({
    where: { id, OR: [visibleWhere(user), restorableWhere(user)] },
    select: { authorId: true, status: true },
  })
  if (!post) throw notFound('Bài này không còn nữa hoặc bạn chưa xem được.')
  if (post.authorId !== user.id && !hasRole(user, 'BOARD')) throw forbidden()
  return { status: post.status as 'ACTIVE' | 'HIDDEN' }
}

export async function archivePost(request: FastifyRequest, id: string) {
  const { status } = await loadOwned(currentUser(request), id)
  await db.$transaction(async (tx) => {
    await changePost(tx, id, status, { status: 'ARCHIVED', pinned: false })
    await feedAudit(tx, request, AUDIT_ACTIONS.FEED_POST_ARCHIVE, id)
  })
  return { id }
}

/** Ẩn thì bỏ ghim luôn, để hiện lại không làm quá số bài ghim. */
export async function hidePost(request: FastifyRequest, id: string) {
  const user = currentUser(request)
  await loadOwned(user, id)
  await db.$transaction(async (tx) => {
    await changePost(tx, id, 'ACTIVE', { status: 'HIDDEN', hiddenById: user.id, pinned: false })
    await feedAudit(tx, request, AUDIT_ACTIONS.FEED_POST_HIDE, id)
  })
  return { id }
}

export async function restorePost(request: FastifyRequest, id: string) {
  await loadOwned(currentUser(request), id)
  // Thẻ của bài website đã gỡ hoặc đã cất thì hiện lại cũng không ai thấy (visibleWhere).
  if (await db.feedPost.count({ where: { id, newsPost: { NOT: { status: 'PUBLISHED', scope: 'PUBLIC' } } } })) {
    throw conflict('Bài này không còn ở trang Tin tức nên thẻ chưa hiện lại được. Bạn đăng lại bài ở mục Bài viết trước nhé.')
  }
  await db.$transaction(async (tx) => {
    await changePost(tx, id, 'HIDDEN', { status: 'ACTIVE', hiddenById: null })
    await feedAudit(tx, request, AUDIT_ACTIONS.FEED_POST_RESTORE, id)
  })
  return { id }
}

export async function setPinned(request: FastifyRequest, id: string, pinned: boolean) {
  const user = currentUser(request)
  const post = await loadVisible(user, id)
  if (!hasRole(user, 'BOARD')) throw forbidden('Chỉ Ban Chủ nhiệm ghim được bài.')
  if (post.pinned === pinned) return { id, pinned }
  await db.$transaction(async (tx) => {
    if (pinned) await assertPinSlot(tx, post)
    await changePost(tx, id, 'ACTIVE', { pinned })
    await feedAudit(tx, request, pinned ? AUDIT_ACTIONS.FEED_POST_PIN : AUDIT_ACTIONS.FEED_POST_UNPIN, id)
  })
  return { id, pinned }
}

/**
 * Web nói rõ muốn thích hay thôi: mất câu trả lời rồi bấm lại, hay bấm ở máy khác đang hiện bản cũ, thì không thành ngược lại.
 * Không gửi gì thì đảo lượt đang có.
 */
const likeBody = z.strictObject({ liked: z.boolean() }).nullish()

/** Thích là bật/tắt: mỗi người một lượt mỗi bài (unique postId+userId). */
export async function toggleLike(request: FastifyRequest, id: string) {
  const user = currentUser(request)
  const wanted = likeBody.parse(request.body)?.liked
  await loadVisible(user, id)
  const mine = { postId: id, userId: user.id }
  const liked = wanted ?? (await db.feedLike.count({ where: mine })) === 0
  if (liked) await db.feedLike.createMany({ data: mine, skipDuplicates: true })
  else await db.feedLike.deleteMany({ where: mine })
  const likeCount = await db.feedLike.count({ where: { postId: id, user: ACTIVE_USER } })
  return { liked, likeCount }
}

export async function listComments(request: FastifyRequest, id: string, rawQuery: unknown) {
  const user = currentUser(request)
  const query = pageQuery.parse(rawQuery)
  const post = await loadVisible(user, id)
  const restorable: Prisma.FeedCommentWhereInput = {
    status: 'HIDDEN',
    OR: VISIBLE_COMMENT.OR,
    ...(canModerate(user, post) ? {} : { authorId: user.id, hiddenById: user.id }),
  }
  const where: Prisma.FeedCommentWhereInput = { postId: id, OR: [VISIBLE_COMMENT, restorable] }
  const [rows, total] = await db.$transaction([
    db.feedComment.findMany({ where, select: commentSelect(user.id), orderBy: [{ createdAt: 'asc' }, { id: 'asc' }], ...pageArgs(query) }),
    db.feedComment.count({ where }),
  ])
  return toPage(rows.map((row) => toComment(user, row, post)), total, query)
}

export async function createComment(request: FastifyRequest, id: string, rawInput: unknown) {
  const user = currentUser(request)
  const input = createCommentSchema.parse(rawInput)
  const post = await loadVisible(user, id)
  // Chỉ một cấp: trả lời một trả lời thì gắn vào bình luận gốc.
  let parentId: string | null = null
  let answered = post.authorId
  if (input.parentId) {
    const parent = await db.feedComment.findFirst({
      where: { id: input.parentId, postId: id, ...VISIBLE_COMMENT },
      select: { id: true, parentId: true, authorId: true },
    })
    if (!parent) throw notFound('Bình luận này không còn nữa nên chưa trả lời được.')
    parentId = parent.parentId ?? parent.id
    answered = parent.authorId
  }
  return db.$transaction(async (tx) => {
    const row = await tx.feedComment.create({
      data: { postId: id, authorId: user.id, body: input.body, parentId },
      select: commentSelect(user.id),
    })
    await notify(tx, { type: 'COMMENT_REPLY', refId: row.id, userIds: [answered], actorId: user.id })
    return toComment(user, row, post)
  })
}

/** Thích bình luận là bật/tắt, như thích bài. */
export async function toggleCommentLike(request: FastifyRequest, id: string) {
  const user = currentUser(request)
  const wanted = likeBody.parse(request.body)?.liked
  const comment = await db.feedComment.findFirst({ where: { id, ...VISIBLE_COMMENT, post: visibleWhere(user) }, select: { id: true } })
  if (!comment) throw notFound('Bình luận này không còn nữa.')
  const mine = { commentId: id, userId: user.id }
  const liked = wanted ?? (await db.feedCommentLike.count({ where: mine })) === 0
  if (liked) await db.feedCommentLike.createMany({ data: mine, skipDuplicates: true })
  else await db.feedCommentLike.deleteMany({ where: mine })
  const likeCount = await db.feedCommentLike.count({ where: { commentId: id, user: ACTIVE_USER } })
  return { liked, likeCount }
}

/** Ảnh đính kèm bài: cùng phạm vi xem với bài, ngoài phạm vi 404. */
export async function sendPostImage(context: FilesContext, request: FastifyRequest, reply: FastifyReply, id: string) {
  const user = currentUser(request)
  const post = await db.feedPost.findFirst({ where: { id, ...visibleWhere(user) }, select: { imageFileId: true } })
  if (!post?.imageFileId) throw notFound()
  return sendStoredFile(context, reply, { id: post.imageFileId, purpose: 'FEED_IMAGE' }, 'private, max-age=300')
}

/** Ẩn hoặc hiện lại một bình luận. Bình luận không thấy được, hoặc đã ẩn mà không được hiện lại, thì trả 404. */
async function setCommentHidden(request: FastifyRequest, id: string, hidden: boolean) {
  const user = currentUser(request)
  const [from, to] = hidden ? (['ACTIVE', 'HIDDEN'] as const) : (['HIDDEN', 'ACTIVE'] as const)
  const comment = await db.feedComment.findFirst({
    where: { id, post: visibleWhere(user) },
    select: { authorId: true, status: true, hiddenById: true, post: { select: { id: true, departmentId: true } } },
  })
  if (!comment || (comment.status === 'HIDDEN' && !canRestoreComment(user, comment, comment.post))) throw notFound('Bình luận này không còn nữa.')
  if (hidden && comment.authorId !== user.id && !canModerate(user, comment.post)) throw forbidden()
  await db.$transaction(async (tx) => {
    const { count } = await tx.feedComment.updateMany({ where: { id, status: from }, data: { status: to, hiddenById: hidden ? user.id : null } })
    if (count === 0) throw conflict(hidden ? 'Bình luận này đã được ẩn rồi.' : 'Bình luận này đang hiện rồi.')
    await feedAudit(tx, request, hidden ? AUDIT_ACTIONS.FEED_COMMENT_HIDE : AUDIT_ACTIONS.FEED_COMMENT_RESTORE, id, { postId: comment.post.id })
  })
  return { id }
}
export const hideComment = (request: FastifyRequest, id: string) => setCommentHidden(request, id, true)
export const restoreComment = (request: FastifyRequest, id: string) => setCommentHidden(request, id, false)
