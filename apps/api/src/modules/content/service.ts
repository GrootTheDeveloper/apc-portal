import type { FastifyReply } from 'fastify'
import { z } from 'zod'

import { db } from '../../db/client.js'
import { Prisma, ProjectType } from '../../db/generated/client.js'
import { notFound } from '../../lib/errors.js'
import { pageArgs, pageQuery, toPage } from '../../lib/pagination.js'
import { idsWith } from '../../lib/searchText.js'
import { eventListSelect, hideOnlineUrl, publicVisible } from '../events/service.js'
import { ensureShareCodes } from '../faces/people.js'
import { sendStoredFile, type FilesContext } from '../files/service.js'
import { type ProjectPerson, projectPeople } from './project-people.js'

// ─── SCHEMA VALIDATION ───────────────────────────────────────────────────────

/** Postgres không lưu được ký tự NUL, để lọt vào truy vấn là lỗi 500. */
const withoutNul = (value: string) => value.replaceAll('\0', '')

/** Query params cho danh sách bài viết (tin tức), mở rộng từ pageQuery chung. */
export const newsListQuery = pageQuery.extend({
  // Lọc theo chuyên mục (tùy chọn)
  category: z.string().max(100).transform(withoutNul).optional(),
  // Ghi đè pageSize mặc định thành 12 theo yêu cầu nghiệp vụ
  pageSize: z.coerce.number().int().min(1).max(100).default(12),
})

/** Query params cho danh sách dự án. */
export const projectListQuery = pageQuery.extend({
  pageSize: z.coerce.number().int().min(1).max(100).default(12),
  type: z.nativeEnum(ProjectType).optional(),
})

export const publicSearchQuery = z.object({ q: z.string().trim().max(100).default('').transform(withoutNul) })

/** Mới công bố trước; cùng thời điểm thì theo id để phân trang không lặp/sót mục. */
const newestFirst = [{ publishedAt: { sort: 'desc', nulls: 'last' } }, { id: 'desc' }] as const

// ─── NEWS (POST) ──────────────────────────────────────────────────────────────

/** Bài công khai: đã công bố và phạm vi PUBLIC. Bài nháp, lưu trữ, nội bộ coi như không tồn tại (docs/02 §12). */
export const publicPost = { status: 'PUBLISHED', scope: 'PUBLIC' } as const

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
  const post = await db.post.findFirst({ where: { slug: withoutNul(slug), ...publicPost }, select: newsDetailSelect })
  if (!post) throw notFound('Tụi mình không tìm thấy bài viết này.')
  const { eventId, ...row } = post
  // Buổi có thể đã chuyển sang nội bộ hoặc cất đi sau khi bài đăng.
  const event = eventId
    ? await db.event.findFirst({ where: { id: eventId, ...publicVisible }, select: { slug: true, title: true, eventType: true, startAt: true } })
    : null
  return { ...toNewsItem(row), content: row.content, event }
}

// ─── PROJECTS ─────────────────────────────────────────────────────────────────

/** Trường của thẻ dự án. KHÔNG lấy `internal`, `draft`, createdById, departmentId. */
const projectCardSelect = {
  id: true,
  title: true,
  slug: true,
  type: true,
  summary: true,
  description: true,
  stage: true,
  stageNote: true,
  thumbnailUrl: true,
  technologies: true,
  projectUrl: true,
  sourceUrl: true,
  publishedAt: true,
} satisfies Prisma.ProjectSelect

/** Ban Chủ nhiệm xếp thứ tự ở trang quản trị, chưa xếp thì dự án mới đứng trước; trang chủ lấy ba dự án đầu. */
export const projectOrder = [{ order: 'asc' }, ...newestFirst] as const

/** Dự án cũ chưa có câu cho thẻ thì dùng mô tả. */
const toProjectCard = <T extends { summary: string; description: string }>({ description, ...project }: T) => ({ ...project, summary: project.summary || description })

/** Ba dự án của trang chủ. */
export async function listHomeProjects() {
  const rows = await db.project.findMany({ where: { status: 'PUBLISHED' }, orderBy: [...projectOrder], take: 3, select: projectCardSelect })
  return rows.map(toProjectCard)
}

const featureList = z.array(z.object({ title: z.string(), text: z.string() })).catch([])
const memberPhotoUrl = (slug: string, userId: string) => `/api/public/projects/${slug}/members/${userId}/avatar`
/** Ảnh chỉ hiện cùng tên. */
const hasPublicPhoto = (person: ProjectPerson) => person.showsName && person.showsPhoto && person.avatarUrl !== null

/** Số khuôn mặt hiện trên một thẻ. */
const FACES_SHOWN = 5

/** Danh sách dự án đã công bố theo thứ tự đã xếp, kèm số người đang làm và ảnh của người đồng ý. Lọc `?type=` nếu có (C4). */
export async function listPublishedProjects(rawQuery: unknown) {
  const query = projectListQuery.parse(rawQuery)
  const where = { status: 'PUBLISHED' as const, ...(query.type ? { type: query.type } : {}) }

  const [rows, total] = await db.$transaction([
    db.project.findMany({ where, orderBy: [...projectOrder], select: projectCardSelect, ...pageArgs(query) }),
    db.project.count({ where }),
  ])
  const people = await projectPeople(rows.map((row) => row.id))
  const items = rows.map((row) => {
    const team = people.filter((person) => person.projectId === row.id)
    const faces = team.filter(hasPublicPhoto).slice(0, FACES_SHOWN)
    return { ...toProjectCard(row), memberCount: team.length, faces: faces.map((person) => memberPhotoUrl(row.slug, person.userId)) }
  })
  return toPage(items, total, query)
}

/**
 * Chi tiết dự án đã công bố theo slug; không có hoặc chưa công bố thì 404.
 * Thành viên chỉ hiện khi còn đồng ý công khai tên; `memberCount` là số người đang làm, tính cả người không hiện tên.
 */
export async function getPublishedProjectBySlug(slug: string) {
  const project = await db.project.findFirst({ where: { slug: withoutNul(slug), status: 'PUBLISHED' }, select: { ...projectCardSelect, problem: true, features: true } })
  if (!project) throw notFound('Tụi mình không tìm thấy dự án này.')

  const people = await projectPeople([project.id])
  const named = people.filter((person) => person.showsName)
  const codes = await ensureShareCodes(named.filter((person) => person.hasPage).map(({ userId, shareCode }) => ({ id: userId, shareCode })))
  const members = named.map((person) => ({
    userId: person.userId,
    name: person.fullName,
    part: person.showsPart ? person.part : null,
    departmentCode: person.departmentCode,
    avatarUrl: hasPublicPhoto(person) ? memberPhotoUrl(project.slug, person.userId) : null,
    shareCode: codes.get(person.userId) ?? null,
  }))
  return {
    ...toProjectCard(project),
    // Dự án cũ chỉ có mô tả: đoạn đó đã làm câu trên thẻ thì không nhắc lại.
    problem: project.problem ?? (project.summary ? project.description : null),
    features: featureList.parse(project.features),
    memberCount: people.length,
    members,
  }
}

/**
 * Ảnh đại diện thành viên trên trang dự án công khai. 404 khi dự án chưa công bố, người đó không còn trong nhóm, hoặc
 * thiếu đồng ý tên hay ảnh.
 */
export async function projectMemberAvatar(context: FilesContext, reply: FastifyReply, slug: string, userId: string) {
  const project = await db.project.findFirst({ where: { slug: withoutNul(slug), status: 'PUBLISHED' }, select: { id: true } })
  const member = project && (await projectPeople([project.id])).find((person) => person.userId === userId)
  if (!member || !hasPublicPhoto(member)) throw notFound('Tụi mình không tìm thấy ảnh này.')

  // Hồ sơ lưu đường dẫn `/api/portal/files/<id>` (modules/portal/service.ts); id tệp là đoạn cuối.
  const id = member.avatarUrl!.split('/').pop() ?? ''
  // Không lưu đệm: đồng ý có thể bị thu hồi bất kỳ lúc nào.
  return sendStoredFile(context, reply, { id, purpose: 'AVATAR', visibility: 'INTERNAL', scanStatus: 'CLEAN' }, 'private, no-store')
}

/** Lọc theo tiêu đề cho ô tìm của danh sách bài viết, sự kiện, dự án; chưa gõ gì thì không lọc. */
export const titledLike = async (table: 'posts' | 'events' | 'projects', q: string | undefined) => (q ? { id: { in: await idsWith(Prisma.raw(`${table} t`), Prisma.sql`t.title`, q) } } : {})

/** Tìm nội dung theo tiêu đề, chỉ trong các nhóm đang công khai. */
export async function searchPublicContent(rawQuery: unknown) {
  const { q } = publicSearchQuery.parse(rawQuery)
  const [inPosts, inEvents, inProjects] = await Promise.all([titledLike('posts', q), titledLike('events', q), titledLike('projects', q)])
  const [news, events, projects] = await Promise.all([
    db.post.findMany({
      where: { ...publicPost, ...inPosts },
      orderBy: [...newestFirst],
      take: 10,
      select: newsSearchSelect,
    }),
    db.event.findMany({
      where: { ...publicVisible, ...inEvents },
      orderBy: [{ startAt: 'desc' }, { id: 'desc' }],
      take: 10,
      select: eventListSelect,
    }),
    db.project.findMany({
      where: { status: 'PUBLISHED', ...inProjects },
      orderBy: [...projectOrder],
      take: 10,
      select: projectCardSelect,
    }),
  ])

  return { news, events: events.map(hideOnlineUrl), projects: projects.map(toProjectCard) }
}
