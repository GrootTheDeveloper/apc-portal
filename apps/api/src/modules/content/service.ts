import type { FastifyReply } from 'fastify'
import { z } from 'zod'

import { db } from '../../db/client.js'
import { type Prisma, ProjectType } from '../../db/generated/client.js'
import { notFound } from '../../lib/errors.js'
import { pageArgs, pageQuery, toPage } from '../../lib/pagination.js'
import { consentedSubjects, hasActiveConsent } from '../consent/service.js'
import { eventListSelect, hideOnlineUrl, publicVisible } from '../events/service.js'
import { sendStoredFile, type FilesContext } from '../files/service.js'

// ─── SCHEMA VALIDATION ───────────────────────────────────────────────────────

/** Query params cho danh sách bài viết (tin tức), mở rộng từ pageQuery chung. */
export const newsListQuery = pageQuery.extend({
  // Lọc theo chuyên mục (tùy chọn)
  category: z.string().trim().min(1).optional(),
  // Ghi đè pageSize mặc định thành 12 theo yêu cầu nghiệp vụ
  pageSize: z.coerce.number().int().min(1).max(100).default(12),
})

/** Query params cho danh sách dự án. Lọc theo loại (`?type=`) thêm ở C4 cùng migration trường `type`. */
export const projectListQuery = pageQuery.extend({
  pageSize: z.coerce.number().int().min(1).max(100).default(12),
  // Lọc theo loại dự án / sản phẩm (C4)
  type: z.nativeEnum(ProjectType).optional(),
})

export const publicSearchQuery = z.object({ q: z.string().trim().max(100).default('') })

/** Mới công bố trước; cùng thời điểm thì theo id để phân trang không lặp/sót mục. */
const newestFirst = [{ publishedAt: { sort: 'desc', nulls: 'last' } }, { id: 'desc' }] as const

// ─── NEWS (POST) ──────────────────────────────────────────────────────────────

/** Bài công khai: đã công bố và phạm vi PUBLIC. Bài nháp, lưu trữ, nội bộ coi như không tồn tại (docs/02 §12). */
const publicPost = { status: 'PUBLISHED', scope: 'PUBLIC' } as const

/** Chỉ select các trường cần hiển thị — KHÔNG lấy authorId, publishedById, departmentId. */
const newsSearchSelect = {
  id: true,
  title: true,
  slug: true,
  summary: true,
  thumbnailUrl: true,
  category: true,
  publishedAt: true,
} as const

/** Trang tin thêm tên ban viết; nội dung chỉ để tính số phút đọc, danh sách không trả ra. */
const newsListSelect = { ...newsSearchSelect, content: true, department: { select: { name: true } } } as const

/** Trang chi tiết thêm thẻ SEO và buổi mà bài kể về. */
const newsDetailSelect = {
  ...newsListSelect,
  metaTitle: true,
  metaDescription: true,
  eventId: true,
} as const

/** Số phút đọc, khoảng 220 từ một phút, ít nhất 1. */
export const readMinutes = (content: string) => Math.max(1, Math.round(content.split(/\s+/).length / 220))

type NewsRow = Prisma.PostGetPayload<{ select: typeof newsListSelect }>
const toNewsItem = <T extends NewsRow>({ content, department, ...post }: T) => ({
  ...post,
  departmentName: department?.name ?? null,
  readMinutes: readMinutes(content),
})

/** Danh sách tin tức công khai, mới nhất trước. Bài đang ghim trả riêng ở `pinned`, không lặp lại trong `items`. */
export async function listPublicNews(rawQuery: unknown) {
  const query = newsListQuery.parse(rawQuery)
  const pinned = await db.post.findFirst({
    where: { ...publicPost, pinnedAt: { not: null } },
    orderBy: [{ pinnedAt: 'desc' }, { id: 'desc' }],
    select: newsListSelect,
  })
  const where = { ...publicPost, ...(query.category ? { category: query.category } : {}), ...(pinned ? { id: { not: pinned.id } } : {}) }

  const [items, total] = await db.$transaction([
    db.post.findMany({ where, orderBy: [...newestFirst], select: newsListSelect, ...pageArgs(query) }),
    db.post.count({ where }),
  ])
  return { ...toPage(items.map(toNewsItem), total, query), pinned: pinned && toNewsItem(pinned) }
}

/** Chi tiết tin tức công khai theo slug; không có hoặc chưa công khai thì 404. */
export async function getPublicNewsBySlug(slug: string) {
  const post = await db.post.findFirst({ where: { slug, ...publicPost }, select: newsDetailSelect })
  if (!post) throw notFound('Không tìm thấy bài viết.')
  const { eventId, ...row } = post
  // Buổi có thể đã chuyển sang nội bộ hoặc cất đi sau khi bài đăng.
  const event = eventId
    ? await db.event.findFirst({ where: { id: eventId, ...publicVisible }, select: { slug: true, title: true, startAt: true } })
    : null
  return { ...toNewsItem(row), content: row.content, event }
}

// ─── PROJECTS ─────────────────────────────────────────────────────────────────

/** Chỉ select các trường cần hiển thị — KHÔNG lấy createdById, departmentId. */
const projectSelect = {
  id: true,
  title: true,
  slug: true,
  type: true,
  description: true,
  thumbnailUrl: true,
  technologies: true,
  projectUrl: true,
  sourceUrl: true,
  publishedAt: true,
} as const

/** Danh sách dự án đã công bố, mới nhất trước. Lọc `?type=` nếu có (C4). */
export async function listPublishedProjects(rawQuery: unknown) {
  const query = projectListQuery.parse(rawQuery)
  const where = { status: 'PUBLISHED' as const, ...(query.type ? { type: query.type } : {}) }

  const [items, total] = await db.$transaction([
    db.project.findMany({ where, orderBy: [...newestFirst], select: projectSelect, ...pageArgs(query) }),
    db.project.count({ where }),
  ])
  return toPage(items, total, query)
}

/**
 * Chi tiết dự án đã công bố theo slug; không có hoặc chưa công bố thì 404.
 * Thành viên chỉ hiện khi còn đồng ý công khai tên; không trả id tệp ảnh đại diện.
 */
export async function getPublishedProjectBySlug(slug: string) {
  const project = await db.project.findFirst({ where: { slug, status: 'PUBLISHED' }, select: projectSelect })
  if (!project) throw notFound('Không tìm thấy dự án.')

  const memberships = await db.projectMember.findMany({
    where: { projectId: project.id },
    orderBy: [{ createdAt: 'asc' }, { userId: 'asc' }],
    select: { userId: true, user: { select: { fullName: true } } },
  })
  // Hỏi đồng ý mỗi lần tải, không lưu đệm: thu hồi là mất tên/ảnh ngay (BR-20).
  const userIds = memberships.map((row) => row.userId)
  const target = { targetType: 'PROJECT', targetId: project.id }
  const [named, pictured] = await Promise.all([
    consentedSubjects('PUBLIC_NAME', userIds, target),
    consentedSubjects('PUBLIC_PHOTO', userIds, target),
  ])
  const members = memberships
    .filter((row) => named.has(row.userId))
    .map((row) => ({ userId: row.userId, name: row.user.fullName, hasPhoto: pictured.has(row.userId) }))

  return { ...project, members }
}

/**
 * Ảnh đại diện thành viên trên trang dự án công khai.
 * 404 khi thiếu bất kỳ điều kiện nào: dự án chưa công bố, không thuộc dự án,
 * chưa đồng ý công khai ảnh (check real-time), hoặc chưa đặt ảnh đại diện.
 */
export async function projectMemberAvatar(
  context: FilesContext,
  reply: FastifyReply,
  slug: string,
  userId: string,
) {
  const project = await db.project.findFirst({
    where: { slug, status: 'PUBLISHED' },
    select: { id: true },
  })
  if (!project) throw notFound('Không tìm thấy dự án.')

  const membership = await db.projectMember.findUnique({
    where: { projectId_userId: { projectId: project.id, userId } },
    select: { userId: true },
  })
  if (!membership) throw notFound('Thành viên không thuộc dự án.')

  const photo = { subjectType: 'USER', subjectId: userId, purpose: 'PUBLIC_PHOTO', targetType: 'PROJECT', targetId: project.id } as const
  if (!(await hasActiveConsent(photo))) {
    throw notFound('Thành viên chưa đồng ý công khai ảnh.')
  }

  const user = await db.user.findUnique({ where: { id: userId }, select: { avatarUrl: true } })
  if (!user?.avatarUrl) throw notFound('Thành viên chưa đặt ảnh đại diện.')

  // Hồ sơ lưu đường dẫn `/api/portal/files/<id>` (modules/portal/service.ts); id tệp là đoạn cuối.
  const avatarFileId = user.avatarUrl.split('/').pop() ?? ''
  // AVATAR luôn INTERNAL; không cache — consent có thể bị thu hồi bất kỳ lúc nào
  return sendStoredFile(
    context,
    reply,
    { id: avatarFileId, purpose: 'AVATAR', visibility: 'INTERNAL', scanStatus: 'CLEAN' },
    'private, no-store',
  )
}

/** Prisma translates `contains` to SQL LIKE; quote LIKE metacharacters as literals. */
export function escapeLikeQuery(value: string) {
  return value.replace(/[\\%_]/g, (character) => `\\${character}`)
}

/** Tìm nội dung theo tiêu đề, chỉ trong các nhóm đang công khai. */
export async function searchPublicContent(rawQuery: unknown) {
  const { q } = publicSearchQuery.parse(rawQuery)
  const titleFilter = q ? { title: { contains: escapeLikeQuery(q), mode: 'insensitive' as const } } : {}
  const [news, events, projects] = await Promise.all([
    db.post.findMany({
      where: { ...publicPost, ...titleFilter },
      orderBy: [...newestFirst],
      take: 10,
      select: newsSearchSelect,
    }),
    db.event.findMany({
      where: { ...publicVisible, ...titleFilter },
      orderBy: [{ startAt: 'desc' }, { id: 'desc' }],
      take: 10,
      select: eventListSelect,
    }),
    db.project.findMany({
      where: { status: 'PUBLISHED', ...titleFilter },
      orderBy: [...newestFirst],
      take: 10,
      select: projectSelect,
    }),
  ])

  return { news, events: events.map(hideOnlineUrl), projects }
}
