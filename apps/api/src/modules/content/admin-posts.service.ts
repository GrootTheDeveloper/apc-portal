import type { FastifyRequest } from 'fastify'
import { z } from 'zod'

import { db } from '../../db/client.js'
import { ContentScope, ContentStatus, PostAudience, Prisma, Role } from '../../db/generated/client.js'
import { schoolYearOf, schoolYearRange } from '../../lib/clubYear.js'
import { AppError, conflict, forbidden, notFound } from '../../lib/errors.js'
import { buildUniqueSlug, slugify } from '../../lib/ids.js'
import { pageArgs, pageQuery, toPage } from '../../lib/pagination.js'
import { AUDIT_ACTIONS, audit, AuditCategory, AuditResult } from '../audit/service.js'
import { type AuthUser, canAccessDepartment, canPublishWeb, departmentScope, hasRole } from '../auth/rbac.js'
import { consentedSubjects } from '../consent/service.js'
import { publicVisible } from '../events/service.js'
import { escapeLikeQuery, readMinutes } from './service.js'

// Bài viết và thông báo (docs/03 FLOW-17). Hai chỗ dễ nhầm:
// - Bài đã đăng: sửa là ghi vào cột `draft`, bản đang chạy chỉ đổi khi PUBLISH lần nữa ("Cập nhật bài").
// - Bài nháp: sửa thẳng vào các cột; `draft` chỉ giữ lựa chọn đưa lên Bảng tin, vì thẻ chưa có khi bài chưa đăng.

/** Bài đã cất lấy lại được trong chừng này ngày (CMS-08). */
export const RESTORE_DAYS = 30
const DAY = 86_400_000

// ─── SCHEMA VALIDATION ───────────────────────────────────────────────────────

const VIEWS = ['all', 'published', 'draft', 'review', 'archived'] as const
type View = (typeof VIEWS)[number]

/** Query params cho danh sách bài viết quản trị. */
export const adminPostListQuery = pageQuery.extend({
  status: z.nativeEnum(ContentStatus).optional(),
  category: z.string().trim().min(1).optional(),
  departmentId: z.string().optional(),
  scope: z.nativeEnum(ContentScope).optional(),
  q: z.string().trim().max(100).optional(),
  view: z.enum(VIEWS).optional(),
  /** năm học, `2026` là 2026-2027 */
  year: z.coerce.number().int().min(2000).max(2100).optional(),
})

// Nháp chỉ cần có tiêu đề là lưu được; câu mở đầu và nội dung kiểm lúc gửi duyệt, lúc đăng.
const postFields = {
  title: z.string().trim().min(1, 'Bạn đặt tiêu đề cho bài nhé.').max(255),
  summary: z.string().trim().max(500),
  content: z.string().trim().max(50_000),
  category: z.string().trim().min(1).max(100),
  scope: z.nativeEnum(ContentScope),
  /** id tệp từ POST /portal/files */
  thumbnailUrl: z.string().max(200).nullable(),
  metaTitle: z.string().trim().max(70).nullable(),
  metaDescription: z.string().trim().max(160).nullable(),
  // Đối tượng nhận (C5), chỉ có ý nghĩa khi scope = INTERNAL; server tự chuẩn hóa.
  audience: z.nativeEnum(PostAudience),
  audienceDepartmentId: z.string().cuid().nullable(),
  audienceRoles: z.array(z.nativeEnum(Role)),
  /** bài kể về buổi nào */
  eventId: z.string().max(64).nullable(),
  /** ghim đầu trang tin; có tác dụng khi bài lên web */
  pinned: z.boolean(),
  /** có một thẻ trên Bảng tin */
  toFeed: z.boolean(),
}

/** Body tạo bài viết mới. */
export const createPostBody = z
  .object(postFields)
  .partial()
  .required({ title: true, category: true })
  .extend({ scope: postFields.scope.default('PUBLIC') })

/** Body cập nhật bài viết: gửi trường nào thì đổi trường đó. */
export const updatePostBody = z.object(postFields).partial().extend({
  /** `updatedAt` của lần đọc gần nhất; khác với database là có người vừa sửa. */
  updatedAt: z.string().datetime(),
})

const ACTIONS = ['SUBMIT', 'RETURN', 'PUBLISH', 'UNPUBLISH', 'ARCHIVE', 'RESTORE', 'PIN', 'UNPIN'] as const
type PostAction = (typeof ACTIONS)[number]

/** Body thay đổi trạng thái bài viết. */
export const changeStatusBody = z.object({
  action: z.enum(ACTIONS),
  /** Phải khớp bản trong database, bắt buộc khi PUBLISH: đăng đúng bản người duyệt đang nhìn. */
  updatedAt: z.string().datetime().optional(),
  /** Thành viên có tên hoặc ảnh trong bài (MEM-12), chỉ dùng khi PUBLISH. */
  mentionedUserIds: z.array(z.string().max(64)).max(50).optional(),
})

// ─── HELPERS ─────────────────────────────────────────────────────────────────

/** Ban của bài mới: BOARD viết cho cả CLB nên không gắn ban, trưởng ban thì là ban đang quản lý. */
function resolveAuthorDepartmentId(user: AuthUser): string | null {
  if (hasRole(user, 'BOARD')) return null
  const managerGrant = user.roles.find(
    (g) => g.role === 'DEPARTMENT_MANAGER' && g.departmentId !== null,
  )
  return managerGrant?.departmentId ?? user.departmentId ?? null
}

/** Lỗi 422 gắn vào một ô trong form; registerErrorHandler tự đổi ZodError thành 422 kèm issues. */
function fieldError(field: string, message: string) {
  return new z.ZodError([{ code: 'custom', path: [field], message, input: undefined }])
}

type Audienced = { scope: ContentScope; audience: PostAudience | null; audienceDepartmentId: string | null }

/**
 * Người này tự đăng, cất, lấy lại được bài (bài đã lọc theo phạm vi ban): bài công khai cần quyền WEB, thông báo nội bộ thì
 * gửi cho ban mình. Duyệt, trả lại và ghim là việc của riêng BOARD (docs/02 mục 8.4).
 */
function canPublish(user: AuthUser, post: Audienced): boolean {
  if (post.scope === 'PUBLIC') return canPublishWeb(user)
  if (hasRole(user, 'BOARD')) return true
  return post.audience === 'DEPARTMENT' && post.audienceDepartmentId !== null && canAccessDepartment(user, post.audienceDepartmentId)
}

type NormalizedAudience = {
  audience: PostAudience | null
  audienceDepartmentId: string | null
  audienceRoles: Role[]
}

/**
 * Chuẩn hóa đối tượng nhận thông báo (C5):
 * - PUBLIC: không có đối tượng — trả null/null/[].
 * - INTERNAL + DEPARTMENT_MANAGER: luôn là DEPARTMENT ban họ quản lý; chọn ALL/ROLES hoặc ban khác → 403 (docs/02 mục 8.4).
 * - INTERNAL + BOARD: mặc định ALL; DEPARTMENT bắt buộc có ban, ROLES bắt buộc có ít nhất một vai trò (422).
 */
function normalizeAudience(
  scope: ContentScope,
  audience: PostAudience | null | undefined,
  audienceDepartmentId: string | null | undefined,
  audienceRoles: Role[] | undefined,
  user: AuthUser,
): NormalizedAudience {
  if (scope === 'PUBLIC') {
    return { audience: null, audienceDepartmentId: null, audienceRoles: [] }
  }

  if (!hasRole(user, 'BOARD')) {
    if ((audience && audience !== 'DEPARTMENT') || (audienceDepartmentId && !canAccessDepartment(user, audienceDepartmentId))) {
      throw forbidden('Bạn chỉ gửi được thông báo nội bộ cho ban mình quản lý.')
    }
    return {
      audience: 'DEPARTMENT',
      audienceDepartmentId: audienceDepartmentId ?? resolveAuthorDepartmentId(user),
      audienceRoles: [],
    }
  }

  const effectiveAudience = audience ?? 'ALL'
  if (effectiveAudience === 'DEPARTMENT' && !audienceDepartmentId) {
    throw fieldError('audienceDepartmentId', 'Bạn chọn ban nhận thông báo nhé.')
  }
  if (effectiveAudience === 'ROLES' && (!audienceRoles || audienceRoles.length === 0)) {
    throw fieldError('audienceRoles', 'Bạn chọn ít nhất một nhóm nhận thông báo nhé.')
  }

  const deptId = audienceDepartmentId ?? null
  const roles = audienceRoles ?? []
  return {
    audience: effectiveAudience,
    audienceDepartmentId: effectiveAudience === 'DEPARTMENT' ? deptId : null,
    audienceRoles: effectiveAudience === 'ROLES' ? roles : [],
  }
}

// ─── ĐỌC BÀI ─────────────────────────────────────────────────────────────────

const listSelect = {
  id: true,
  title: true,
  slug: true,
  thumbnailUrl: true,
  category: true,
  scope: true,
  status: true,
  audience: true,
  audienceDepartmentId: true,
  submittedAt: true,
  publishedAt: true,
  archivedAt: true,
  pinnedAt: true,
  updatedAt: true,
  author: { select: { fullName: true } },
} satisfies Prisma.PostSelect

const detailSelect = {
  ...listSelect,
  summary: true,
  content: true,
  metaTitle: true,
  metaDescription: true,
  audienceRoles: true,
  departmentId: true,
  department: { select: { name: true } },
  draft: true,
  eventId: true,
  feedPost: { select: { status: true } },
} satisfies Prisma.PostSelect

type PostRow = Prisma.PostGetPayload<{ select: typeof detailSelect }>

/** Phần người viết sửa được, dạng phẳng. */
type PostValues = {
  title: string
  summary: string
  content: string
  category: string
  scope: ContentScope
  thumbnailUrl: string | null
  metaTitle: string | null
  metaDescription: string | null
  audience: PostAudience | null
  audienceDepartmentId: string | null
  audienceRoles: Role[]
  eventId: string | null
  pinned: boolean
  toFeed: boolean
}

/** Bài công khai chưa đăng lần nào thì mặc định có thẻ trên Bảng tin. */
const savedToFeed = (post: PostRow, scope = post.scope) =>
  post.feedPost ? post.feedPost.status === 'ACTIVE' : post.status === 'DRAFT' && scope === 'PUBLIC'

/** Giá trị đang nằm trong các cột; với bài đã đăng là bản khách đang đọc. */
function savedValues(post: PostRow): PostValues {
  return {
    title: post.title,
    summary: post.summary,
    content: post.content,
    category: post.category,
    scope: post.scope,
    thumbnailUrl: post.thumbnailUrl,
    metaTitle: post.metaTitle,
    metaDescription: post.metaDescription,
    audience: post.audience,
    audienceDepartmentId: post.audienceDepartmentId,
    audienceRoles: post.audienceRoles,
    eventId: post.eventId,
    pinned: post.pinnedAt !== null,
    toFeed: savedToFeed(post),
  }
}

/** Giá trị người viết đang sửa: bản đã lưu cộng phần trong `draft`. */
const editedValues = (post: PostRow): PostValues => ({ ...savedValues(post), ...(post.draft as Partial<PostValues> | null) })

/** Các cột tương ứng của bảng posts. */
function toColumns({ pinned: _pinned, toFeed: _toFeed, ...columns }: PostValues) {
  return columns
}

/** Những trường khác với bản đã lưu; giống hết thì null. */
function changedValues(next: PostValues, saved: PostValues): Partial<PostValues> | null {
  const changed = Object.entries(next).filter(([key, value]) => JSON.stringify(value) !== JSON.stringify(saved[key as keyof PostValues]))
  return changed.length > 0 ? (Object.fromEntries(changed) as Partial<PostValues>) : null
}

const toDraftColumn = (draft: Partial<PostValues> | null) => (draft ? (draft as Prisma.InputJsonObject) : Prisma.DbNull)

async function loadPost(user: AuthUser, id: string): Promise<PostRow> {
  // Ngoài phạm vi cũng là 404 như không tồn tại (docs/02 §12.4).
  const post = await db.post.findFirst({ where: { AND: [{ id }, departmentScope(user)] }, select: detailSelect })
  if (!post) throw notFound('Tụi mình không tìm thấy bài viết này.')
  return post
}

const canEdit = (user: AuthUser, post: PostRow) => post.status === 'DRAFT' || (post.status === 'PUBLISHED' && canPublish(user, post))

async function toDetail(user: AuthUser, post: PostRow) {
  const values = editedValues(post)
  const event = values.eventId
    ? await db.event.findUnique({ where: { id: values.eventId }, select: { id: true, slug: true, title: true, startAt: true } })
    : null
  return {
    id: post.id,
    slug: post.slug,
    status: post.status,
    departmentId: post.departmentId,
    departmentName: post.department?.name ?? null,
    authorName: post.author.fullName,
    submittedAt: post.submittedAt,
    publishedAt: post.publishedAt,
    archivedAt: post.archivedAt,
    updatedAt: post.updatedAt,
    ...values,
    readMinutes: readMinutes(values.content),
    event,
    /** bản khách đang đọc, để so ra những chỗ sẽ đổi khi cập nhật */
    live: post.status === 'PUBLISHED' ? savedValues(post) : null,
    canPublish: canPublish(user, post),
    canEdit: canEdit(user, post),
  }
}

/** Danh sách bài viết quản trị, kèm số bài của từng nhóm. */
export async function listAdminPosts(user: AuthUser, rawQuery: unknown, now = new Date()) {
  const query = adminPostListQuery.parse(rawQuery)

  // Bài nháp chưa thuộc năm nào nên luôn nằm ở năm học hiện tại, sang 01/09 không bị khuất.
  const range = query.year === undefined ? undefined : schoolYearRange(query.year)
  const inYear = range && { gte: range.from, lt: range.to }
  const yearFilter: Prisma.PostWhereInput = !inYear
    ? {}
    : {
        OR: [
          { status: { not: 'DRAFT' }, publishedAt: inYear },
          { status: { not: 'DRAFT' }, publishedAt: null, createdAt: inYear },
          ...(query.year === schoolYearOf(now) ? [{ status: 'DRAFT' as const }] : []),
        ],
      }
  // Bộ lọc nằm trong AND cạnh phạm vi, để ?departmentId= không đè mất phạm vi.
  const base: Prisma.PostWhereInput[] = [
    departmentScope(user),
    yearFilter,
    {
      ...(query.category ? { category: query.category } : {}),
      ...(query.departmentId ? { departmentId: query.departmentId } : {}),
      ...(query.scope ? { scope: query.scope } : {}),
      ...(query.q ? { title: { contains: escapeLikeQuery(query.q), mode: 'insensitive' } } : {}),
    },
  ]
  const views: Record<View, Prisma.PostWhereInput> = {
    all: { status: { not: 'ARCHIVED' } },
    published: { status: 'PUBLISHED' },
    draft: { status: 'DRAFT', submittedAt: null },
    review: { status: 'DRAFT', submittedAt: { not: null } },
    archived: { status: 'ARCHIVED' },
  }
  const where: Prisma.PostWhereInput = {
    AND: [...base, query.view ? views[query.view] : {}, query.status ? { status: query.status } : {}],
  }
  const newest = { sort: 'desc', nulls: 'last' } as const

  const [rows, total, published, draft, review, archived] = await db.$transaction([
    db.post.findMany({
      where,
      // Chờ duyệt, nháp, đã đăng (bài ghim trước), đã cất.
      orderBy: [{ status: 'asc' }, { submittedAt: newest }, { archivedAt: newest }, { pinnedAt: newest }, { publishedAt: newest }, { updatedAt: 'desc' }, { id: 'desc' }],
      select: { ...listSelect, draft: true },
      ...pageArgs(query),
    }),
    db.post.count({ where }),
    ...(['published', 'draft', 'review', 'archived'] as const).map((view) => db.post.count({ where: { AND: [...base, views[view]] } })),
  ])
  const items = rows.map(({ author, draft: edits, pinnedAt, audience, audienceDepartmentId, ...post }) => ({
    ...post,
    authorName: author.fullName,
    pinned: post.status === 'PUBLISHED' && pinnedAt !== null,
    /** bài đã đăng còn chỗ sửa chưa đưa lên web */
    hasEdits: post.status === 'PUBLISHED' && edits !== null,
    canPublish: canPublish(user, { scope: post.scope, audience, audienceDepartmentId }),
  }))
  return { ...toPage(items, total, query), counts: { all: published! + draft! + review!, published, draft, review, archived } }
}

export async function getAdminPost(user: AuthUser, id: string) {
  return toDetail(user, await loadPost(user, id))
}

/** Buổi chọn được ở ô "Bài này kể về buổi nào": buổi khách xem được, mới nhất trước. */
export function listPostEvents() {
  return db.event.findMany({
    where: { ...publicVisible, status: { in: ['PUBLISHED', 'ENDED'] } },
    orderBy: [{ startAt: 'desc' }, { id: 'desc' }],
    take: 100,
    select: { id: true, title: true, startAt: true },
  })
}

// ─── GHI BÀI ─────────────────────────────────────────────────────────────────

const ONLY_BOARD_PINS = 'Bài ở đầu trang tin do Ban Chủ nhiệm ghim. Bạn nhắn Ban Chủ nhiệm giúp tụi mình nhé.'
const STALE = 'Có người vừa đổi bài này. Bạn tải lại để xem bản mới nhé.'

/** Kiểm những trường vừa đổi mà schema không tự kiểm được. */
async function checkValues(user: AuthUser, next: PostValues, saved: PostValues | null) {
  if (next.pinned !== (saved?.pinned ?? false) && !hasRole(user, 'BOARD')) throw forbidden(ONLY_BOARD_PINS)
  if (saved && next.toFeed !== saved.toFeed && !canPublishWeb(user)) {
    throw forbidden('Bạn chưa đưa bài lên Bảng tin được. Người duyệt sẽ chọn giúp bạn.')
  }
  if (next.thumbnailUrl && next.thumbnailUrl !== saved?.thumbnailUrl) {
    const file = await db.storedFile.findFirst({ where: { id: next.thumbnailUrl, purpose: 'CONTENT_IMAGE', visibility: 'PUBLIC', scanStatus: 'CLEAN' }, select: { id: true } })
    if (!file) throw fieldError('thumbnailUrl', 'Tụi mình không tìm thấy ảnh này. Bạn tải ảnh lên lại giúp nhé.')
  }
  if (next.eventId && next.eventId !== saved?.eventId) {
    const event = await db.event.findFirst({ where: { id: next.eventId, ...publicVisible }, select: { id: true } })
    if (!event) throw fieldError('eventId', 'Buổi này chưa công khai nên chưa gắn vào bài được.')
  }
}

const makeSlug = (title: string, ownId?: string) =>
  buildUniqueSlug(slugify(title) || 'bai-viet', async (slug) => {
    const taken = await db.post.findUnique({ where: { slug }, select: { id: true } })
    return taken !== null && taken.id !== ownId
  })

/** Thông báo nội bộ không ghim ở trang tin, không lên Bảng tin, không gắn buổi. */
const fitScope = (values: PostValues): PostValues => (values.scope === 'INTERNAL' ? { ...values, pinned: false, toFeed: false, eventId: null } : values)

/** Tạo bài viết mới với trạng thái DRAFT. authorId = user hiện tại. */
export async function createAdminPost(user: AuthUser, rawBody: unknown) {
  const body = createPostBody.parse(rawBody)
  const values = fitScope({
    title: body.title,
    summary: body.summary ?? '',
    content: body.content ?? '',
    category: body.category,
    scope: body.scope,
    thumbnailUrl: body.thumbnailUrl ?? null,
    metaTitle: body.metaTitle ?? null,
    metaDescription: body.metaDescription ?? null,
    ...normalizeAudience(body.scope, body.audience, body.audienceDepartmentId, body.audienceRoles, user),
    eventId: body.eventId ?? null,
    pinned: body.pinned ?? false,
    toFeed: body.toFeed ?? true,
  })
  await checkValues(user, values, null)

  const post = await db.post.create({
    data: {
      ...toColumns(values),
      slug: await makeSlug(values.title),
      authorId: user.id,
      departmentId: resolveAuthorDepartmentId(user),
      status: 'DRAFT',
      pinnedAt: values.pinned ? new Date() : null,
      draft: toDraftColumn(values.scope === 'PUBLIC' && !values.toFeed ? { toFeed: false } : null),
    },
    select: detailSelect,
  })
  return toDetail(user, post)
}

/** Lưu phần đang sửa. Bài nháp ghi thẳng; bài đã đăng ghi vào `draft`, khách vẫn đọc bản cũ. */
export async function updateAdminPost(request: FastifyRequest, user: AuthUser, id: string, rawBody: unknown) {
  const { updatedAt, ...fields } = updatePostBody.parse(rawBody)
  const post = await loadPost(user, id)

  if (post.status === 'ARCHIVED') throw conflict('Bài này đang được cất. Bạn khôi phục bài rồi sửa tiếp nhé.')
  if (!canEdit(user, post)) {
    throw forbidden('Bài đã đăng rồi. Bạn cần sửa gì thì nhắn Ban Chủ nhiệm giúp tụi mình nhé.')
  }
  if (post.updatedAt.toISOString() !== updatedAt) throw conflict(STALE)

  const saved = savedValues(post)
  const current = editedValues(post)
  const scope = fields.scope ?? current.scope
  if (scope !== current.scope) {
    if (post.status === 'PUBLISHED') throw fieldError('scope', 'Bài này đã đăng nên không đổi được người đọc nữa. Bạn cất bài này rồi viết bài mới nhé.')
  }

  // Chỉ chuẩn hóa đối tượng nhận khi có gửi, hoặc khi đổi giữa công khai và nội bộ.
  const audienceTouched = fields.audience !== undefined || fields.audienceDepartmentId !== undefined || fields.audienceRoles !== undefined
  const audience =
    scope !== current.scope
      ? normalizeAudience(scope, fields.audience, fields.audienceDepartmentId, fields.audienceRoles, user)
      : audienceTouched
        ? normalizeAudience(
            scope,
            fields.audience ?? current.audience,
            fields.audienceDepartmentId !== undefined ? fields.audienceDepartmentId : current.audienceDepartmentId,
            fields.audienceRoles ?? current.audienceRoles,
            user,
          )
        : {}
  // Nội bộ chuyển sang công khai mà không nói gì về Bảng tin thì theo mặc định của bài công khai.
  const before: PostValues = scope !== current.scope ? { ...current, toFeed: savedToFeed(post, scope) } : current
  const next = fitScope({ ...before, ...(fields as Partial<PostValues>), ...audience })
  await checkValues(user, next, before)

  const data: Prisma.PostUncheckedUpdateManyInput =
    post.status === 'PUBLISHED'
      ? { draft: toDraftColumn(changedValues(next, saved)) }
      : {
          ...toColumns(next),
          // Link đổi theo tiêu đề cho tới lần đăng đầu, sau đó giữ nguyên để link đã gửi đi không hỏng.
          ...(next.title !== post.title && !post.publishedAt ? { slug: await makeSlug(next.title, id) } : {}),
          pinnedAt: next.pinned ? (post.pinnedAt ?? new Date()) : null,
          draft: toDraftColumn(next.toFeed !== savedToFeed(post, next.scope) ? { toFeed: next.toFeed } : null),
        }
  // So lại ngay trong câu ghi: hai người lưu cùng lúc thì người sau nhận 409.
  const { count } = await db.post.updateMany({ where: { id, status: post.status, updatedAt: post.updatedAt }, data })
  if (count === 0) throw conflict(STALE)
  await auditPostEdit(request, id, post.status === 'DRAFT')
  return toDetail(user, await db.post.findUniqueOrThrow({ where: { id }, select: detailSelect }))
}

// ─── ĐỔI TRẠNG THÁI ──────────────────────────────────────────────────────────

const AUDIT_ACTION = {
  SUBMIT: AUDIT_ACTIONS.POST_SUBMIT,
  RETURN: AUDIT_ACTIONS.POST_RETURN,
  PUBLISH: AUDIT_ACTIONS.POST_PUBLISH,
  UNPUBLISH: AUDIT_ACTIONS.POST_UNPUBLISH,
  ARCHIVE: AUDIT_ACTIONS.POST_ARCHIVE,
  RESTORE: AUDIT_ACTIONS.POST_RESTORE,
  PIN: AUDIT_ACTIONS.POST_PIN,
  UNPIN: AUDIT_ACTIONS.POST_UNPIN,
} as const satisfies Record<PostAction, string>

/** Bước này không đi được từ trạng thái hiện tại thì trả câu giải thích (BR-16). */
function wrongStep(action: PostAction, post: PostRow, now: Date): string | null {
  const live = post.status === 'PUBLISHED'
  switch (action) {
    case 'SUBMIT':
      if (post.scope === 'INTERNAL') return 'Thông báo nội bộ không cần duyệt, bạn đăng luôn được.'
      if (post.submittedAt && post.status === 'DRAFT') return 'Bài này đang chờ duyệt rồi.'
      return post.status === 'DRAFT' ? null : 'Chỉ bài nháp mới gửi duyệt được.'
    case 'RETURN':
      return post.status === 'DRAFT' && post.submittedAt ? null : 'Bài này không còn chờ duyệt.'
    case 'PUBLISH':
      if (post.status === 'ARCHIVED') return 'Bài này đang được cất. Bạn khôi phục bài rồi đăng nhé.'
      return live && !post.draft ? 'Bài đang ở trên web rồi và chưa có chỗ nào mới.' : null
    case 'UNPUBLISH':
      return live ? null : 'Bài này chưa đăng nên không cần gỡ.'
    case 'ARCHIVE':
      return post.status === 'ARCHIVED' ? 'Bài này đã được cất rồi.' : null
    case 'RESTORE':
      if (post.status !== 'ARCHIVED') return 'Bài này không nằm trong mục Đã cất.'
      return post.archivedAt && now.getTime() - post.archivedAt.getTime() < RESTORE_DAYS * DAY ? null : `Bài cất đã quá ${RESTORE_DAYS} ngày nên không khôi phục được nữa.`
    default:
      return live && post.scope === 'PUBLIC' ? null : 'Chỉ bài đang ở trên web mới ghim được.'
  }
}

/** Ai được nêu tên trong bài mà chưa đồng ý hiện tên thì chưa đăng (CMS-12). */
async function checkMentions(userIds: string[]) {
  const consented = await consentedSubjects('PUBLIC_NAME', userIds)
  const missing = userIds.filter((userId) => !consented.has(userId))
  if (missing.length === 0) return
  const people = await db.user.findMany({ where: { id: { in: missing } }, select: { fullName: true }, orderBy: { fullName: 'asc' } })
  const names = people.map((person) => person.fullName).join(', ') || 'Có bạn được nêu tên'
  const message = `${names} chưa đồng ý hiện tên trên web. Bạn bỏ tên khỏi bài, hoặc hỏi bạn ấy trước giúp tụi mình nhé.`
  throw new AppError(422, 'validation', message, {
    missingConsentUserIds: missing,
    issues: [{ path: ['mentionedUserIds'], message }],
  })
}

/** Đồng bộ thẻ của bài trên Bảng tin: mỗi bài một thẻ, đăng lại thì hiện lại đúng thẻ đó. */
async function syncFeedCard(tx: Prisma.TransactionClient, user: AuthUser, post: { id: string; title: string; summary: string }, show: boolean) {
  if (!show) return tx.feedPost.updateMany({ where: { newsPostId: post.id, status: 'ACTIVE' }, data: { status: 'HIDDEN', hiddenById: user.id, pinned: false } })
  const body = `${post.title}\n\n${post.summary}`
  return tx.feedPost.upsert({
    where: { newsPostId: post.id },
    create: { newsPostId: post.id, authorId: user.id, audience: 'ALL', body },
    update: { status: 'ACTIVE', hiddenById: null, body },
  })
}

/** Trình soạn tự lưu liên tục nên mỗi người, mỗi bài chỉ ghi một dòng trong 30 phút. */
async function auditPostEdit(request: FastifyRequest, id: string, draft: boolean) {
  const recent = await db.auditLog.findFirst({
    where: { action: AUDIT_ACTIONS.POST_UPDATE, targetId: id, actorId: request.user?.id ?? null, createdAt: { gt: new Date(Date.now() - 30 * 60_000) } },
    select: { id: true },
  })
  if (recent) return
  await audit(request, {
    action: AUDIT_ACTIONS.POST_UPDATE,
    targetType: 'POST',
    targetId: id,
    category: AuditCategory.BUSINESS,
    result: AuditResult.SUCCESS,
    metadata: { draft },
  })
}

/**
 * Đổi trạng thái bài viết (docs/01 §9.2). Gửi duyệt: ai thấy bài cũng gửi được; trả lại và ghim: chỉ BOARD; các việc
 * còn lại cần quyền đăng bài đó.
 *   SUBMIT, RETURN: nháp vào và ra khỏi hàng chờ duyệt · PUBLISH: đăng, hoặc đưa phần đang sửa lên bản đang chạy
 *   ARCHIVE: cất · RESTORE: về nháp trong 30 ngày · PIN, UNPIN: ghim đầu trang tin
 */
export async function changePostStatus(request: FastifyRequest, user: AuthUser, id: string, rawBody: unknown, now = new Date()) {
  const { action, updatedAt, mentionedUserIds = [] } = changeStatusBody.parse(rawBody)
  const post = await loadPost(user, id)
  const values = editedValues(post)

  // Đăng thì xét cả nơi nhận trong phần đang sửa: Ban Chủ nhiệm có thể đang đổi thông báo của ban thành gửi cả CLB.
  if (action !== 'SUBMIT' && !(canPublish(user, post) && (action !== 'PUBLISH' || canPublish(user, values)))) {
    throw forbidden(
      post.scope === 'PUBLIC'
        ? 'Bài công khai do Ban Chủ nhiệm và Trưởng ban Truyền thông đăng. Bạn gửi duyệt giúp tụi mình nhé.'
        : 'Bạn chỉ đăng được thông báo gửi cho ban mình.',
    )
  }
  if ((action === 'PIN' || action === 'UNPIN') && !hasRole(user, 'BOARD')) throw forbidden(ONLY_BOARD_PINS)
  if (action === 'RETURN' && !hasRole(user, 'BOARD')) throw forbidden('Bài gửi duyệt do Ban Chủ nhiệm trả lại.')
  const wrong = wrongStep(action, post, now)
  if (wrong) throw conflict(wrong)
  if (action === 'PUBLISH' && !updatedAt) throw fieldError('updatedAt', 'Bạn tải lại bài rồi đăng giúp tụi mình nhé.')
  if (updatedAt && post.updatedAt.toISOString() !== updatedAt) throw conflict(STALE)

  if (action === 'SUBMIT' || action === 'PUBLISH') {
    if (!values.summary) throw fieldError('summary', 'Bạn viết thêm câu mở đầu nhé.')
    if (!values.content) throw fieldError('content', 'Bài chưa có nội dung, bạn viết thêm nhé.')
    if (values.scope === 'INTERNAL' && !values.audience) throw fieldError('audience', 'Bạn chọn người nhận thông báo trước khi đăng nhé.')
  }
  if (action === 'PUBLISH') await checkMentions(mentionedUserIds)

  // Rời web thì phần đang sửa dở thành nội dung của bài, và nhớ bài từng có thẻ trên Bảng tin để đăng lại là có lại.
  const backToColumns = () => ({ ...toColumns(values), draft: toDraftColumn(post.scope === 'PUBLIC' ? { toFeed: values.toFeed } : null) })
  const changes: Record<PostAction, () => Prisma.PostUncheckedUpdateManyInput> = {
    SUBMIT: () => ({ submittedAt: now }),
    RETURN: () => ({ submittedAt: null }),
    PUBLISH: () => ({
      ...toColumns(values),
      status: 'PUBLISHED',
      publishedAt: post.status === 'PUBLISHED' ? post.publishedAt : now,
      publishedById: user.id,
      submittedAt: null,
      pinnedAt: values.pinned ? (post.pinnedAt ?? now) : null,
      draft: Prisma.DbNull,
    }),
    UNPUBLISH: () => ({ ...backToColumns(), status: 'DRAFT', pinnedAt: null }),
    ARCHIVE: () => ({ ...backToColumns(), status: 'ARCHIVED', archivedAt: now, pinnedAt: null }),
    RESTORE: () => ({ status: 'DRAFT', archivedAt: null, submittedAt: null }),
    PIN: () => ({ pinnedAt: now }),
    UNPIN: () => ({ pinnedAt: null }),
  }

  const updated = await db.$transaction(async (tx) => {
    const { count } = await tx.post.updateMany({ where: { id, status: post.status, updatedAt: post.updatedAt }, data: changes[action]() })
    if (count === 0) throw conflict(STALE)
    if (action === 'PIN' || (action === 'PUBLISH' && values.pinned)) {
      // Trang tin chỉ có một chỗ ghim. SQL thô để không đổi updatedAt của bài kia, kẻo người đang sửa nó bị báo xung đột.
      await tx.$executeRaw`UPDATE posts SET "pinnedAt" = NULL WHERE "pinnedAt" IS NOT NULL AND status = 'PUBLISHED' AND id <> ${id}`
    }
    if (post.scope === 'PUBLIC') {
      if (action === 'PUBLISH') await syncFeedCard(tx, user, { id, title: values.title, summary: values.summary }, values.toFeed)
      if (action === 'ARCHIVE' || action === 'UNPUBLISH') await syncFeedCard(tx, user, { id, title: values.title, summary: values.summary }, false)
    }
    await audit(
      request,
      {
        action: AUDIT_ACTION[action],
        targetType: 'POST',
        targetId: id,
        category: AuditCategory.BUSINESS,
        result: AuditResult.SUCCESS,
        metadata: {
          previousStatus: post.status,
          scope: post.scope,
          ...(action === 'PUBLISH' ? { toFeed: values.toFeed, pinned: values.pinned, mentionedUserIds } : {}),
        },
      },
      tx,
    )
    return tx.post.findUniqueOrThrow({ where: { id }, select: detailSelect })
  })
  return toDetail(user, updated)
}
