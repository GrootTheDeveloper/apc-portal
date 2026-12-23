import type { FastifyRequest } from 'fastify'
import { z } from 'zod'

import { db } from '../../db/client.js'
import { ContentStatus, Prisma, ProjectStage, ProjectType } from '../../db/generated/client.js'
import { conflict, forbidden, notFound } from '../../lib/errors.js'
import { buildUniqueSlug, slugify } from '../../lib/ids.js'
import { pageArgs, pageQuery, toPage } from '../../lib/pagination.js'
import { normalizeLink } from '../../lib/questions.js'
import { AUDIT_ACTIONS, audit, AuditCategory, AuditResult } from '../audit/service.js'
import { type AuthUser, departmentScope, hasRole } from '../auth/rbac.js'
import { projectPeople } from './project-people.js'
import { escapeLikeQuery } from './service.js'

// Phần "Hiện trên web" của dự án (docs/03 FLOW-18). Dự án chưa lên web: sửa thẳng vào các cột. Dự án đang trên web: sửa ghi vào
// cột `draft`, khách vẫn xem bản cũ tới khi publish lần nữa. Người làm và phần Nội bộ: project-internal.service.ts.

// ─── SCHEMA VALIDATION ───────────────────────────────────────────────────────

/** Query params cho danh sách dự án quản trị. */
export const adminProjectListQuery = pageQuery.extend({
  q: z.string().trim().max(100).optional(),
  status: z.nativeEnum(ContentStatus).optional(),
  type: z.nativeEnum(ProjectType).optional(),
  departmentId: z.string().optional(),
})

/** Link dán thiếu https:// thì tự thêm, chỉ nhận http và https (PRT-04); để trống thì lưu null. */
export const optionalLink = z
  .string()
  .trim()
  .max(500, 'Link này dài quá, bạn dán link ngắn hơn giúp nhé.')
  .nullable()
  .transform((value, context) => {
    if (!value) return null
    const link = normalizeLink(value)
    if (!link) context.addIssue({ code: 'custom', message: 'Link này chưa đúng. Bạn dán lại giúp tụi mình nhé.' })
    return link
  })

const projectFields = {
  title: z.string().trim().min(1, 'Bạn đặt tên dự án trước nhé.').max(200),
  /** một câu trên thẻ */
  summary: z.string().trim().max(200, 'Câu này dài tối đa 200 ký tự, bạn viết ngắn lại giúp nhé.'),
  problem: z.string().trim().max(3000),
  stage: z.nativeEnum(ProjectStage),
  stageNote: z.string().trim().max(120).nullable().transform((value) => value || null),
  features: z.array(z.object({ title: z.string().trim().min(1, 'Bạn đặt tên cho mục này nhé.').max(80), text: z.string().trim().max(200) })).max(12, 'Bạn ghi tối đa 12 mục giúp tụi mình nhé.'),
  technologies: z.array(z.string().trim().min(1).max(40)).max(20, 'Bạn ghi tối đa 20 công nghệ giúp tụi mình nhé.'),
  // thumbnailUrl lưu fileId từ POST /portal/files (D2); '' hoặc null nghĩa là không có ảnh
  thumbnailUrl: z.string().max(64).nullable().transform((value) => value || null),
  projectUrl: optionalLink,
  sourceUrl: optionalLink,
}

export const createProjectBody = z.object(projectFields).partial().required({ title: true })

/** Body cập nhật dự án: gửi trường nào thì đổi trường đó. */
export const updateProjectBody = createProjectBody.partial().extend({
  /** ban phụ trách, null là dự án của cả CLB; chỉ BOARD đổi được */
  departmentId: z.string().max(64).nullable().optional(),
  /** `updatedAt` của lần đọc gần nhất; khác với database là có người vừa sửa. */
  updatedAt: z.string().datetime(),
})

export const reorderProjectsBody = z.object({ ids: z.array(z.string().max(64)).min(1).max(500) })

const STALE_PROJECT = 'Có người vừa đổi dự án này. Bạn tải lại để xem bản mới nhé.'

// ─── ĐỌC DỰ ÁN ───────────────────────────────────────────────────────────────

const webSelect = {
  title: true,
  summary: true,
  problem: true,
  stage: true,
  stageNote: true,
  features: true,
  technologies: true,
  thumbnailUrl: true,
  projectUrl: true,
  sourceUrl: true,
} satisfies Prisma.ProjectSelect

const detailSelect = {
  ...webSelect,
  id: true,
  slug: true,
  description: true,
  status: true,
  departmentId: true,
  department: { select: { name: true } },
  publishedAt: true,
  updatedAt: true,
  draft: true,
} satisfies Prisma.ProjectSelect

type ProjectRow = Prisma.ProjectGetPayload<{ select: typeof detailSelect }>

/** Phần hiện trên web mà người soạn sửa được. */
type ProjectValues = { [Key in keyof typeof projectFields]: z.output<(typeof projectFields)[Key]> }

/** Giá trị đang nằm trong các cột; với dự án đã lên web là bản khách đang xem. Dự án cũ chỉ có mô tả thì mô tả là phần giải quyết chuyện gì. */
const savedValues = (row: ProjectRow): ProjectValues => ({
  title: row.title,
  summary: row.summary,
  problem: row.problem ?? row.description,
  stage: row.stage,
  stageNote: row.stageNote,
  features: row.features as ProjectValues['features'],
  technologies: (row.technologies as string[] | null) ?? [],
  thumbnailUrl: row.thumbnailUrl,
  projectUrl: row.projectUrl,
  sourceUrl: row.sourceUrl,
})

/** Giá trị đang sửa: bản đã lưu cộng phần trong `draft`. */
const editedValues = (row: ProjectRow): ProjectValues => ({ ...savedValues(row), ...(row.draft as Partial<ProjectValues> | null) })

/** Những trường khác với bản đã lưu; giống hết thì xóa nháp. */
function toDraftColumn(next: ProjectValues, saved: ProjectValues) {
  const changed = Object.entries(next).filter(([key, value]) => JSON.stringify(value) !== JSON.stringify(saved[key as keyof ProjectValues]))
  return changed.length > 0 ? (Object.fromEntries(changed) as Prisma.InputJsonObject) : Prisma.DbNull
}

async function loadProject(user: AuthUser, id: string): Promise<ProjectRow> {
  // Ngoài phạm vi cũng là 404 như không tồn tại (docs/02 §12.4).
  const project = await db.project.findFirst({ where: { AND: [{ id }, departmentScope(user)] }, select: detailSelect })
  if (!project) throw notFound('Tụi mình không tìm thấy dự án này.')
  return project
}

const canEdit = (user: AuthUser, project: ProjectRow) => project.status === 'DRAFT' || (project.status === 'PUBLISHED' && hasRole(user, 'BOARD'))

async function toDetail(user: AuthUser, project: ProjectRow) {
  const people = await projectPeople([project.id])
  return {
    id: project.id,
    slug: project.slug,
    status: project.status,
    departmentId: project.departmentId,
    departmentName: project.department?.name ?? null,
    publishedAt: project.publishedAt,
    updatedAt: project.updatedAt,
    ...editedValues(project),
    members: people.map(({ projectId: _projectId, ...person }) => person),
    /** bản khách đang xem, để so ra những chỗ sẽ đổi khi đưa lên web */
    live: project.status === 'PUBLISHED' ? savedValues(project) : null,
    canPublish: hasRole(user, 'BOARD'),
    canEdit: canEdit(user, project),
  }
}

/** Lựa chọn người cho phần Nội bộ: chỉ id và tên, không trả trường nhạy cảm (email, MSSV...). */
export async function listProjectMemberOptions() {
  return db.user.findMany({
    where: { status: 'ACTIVE' },
    orderBy: [{ fullName: 'asc' }, { id: 'asc' }],
    take: 500, // CLB vài chục người; chặn trên để dữ liệu phình bất thường không kéo cả bảng
    select: { id: true, fullName: true },
  })
}

const HOME_PROJECTS = 3

/** Danh sách dự án theo thứ tự trên web, trong phạm vi ban của người gọi. Dự án đã cất chỉ hiện khi lọc `status=ARCHIVED`. */
export async function listAdminProjects(user: AuthUser, rawQuery: unknown) {
  const query = adminProjectListQuery.parse(rawQuery)
  // Bộ lọc nằm trong AND cạnh phạm vi, để ?departmentId= không đè mất phạm vi.
  const where: Prisma.ProjectWhereInput = {
    AND: [
      departmentScope(user),
      { status: query.status ?? { not: 'ARCHIVED' } },
      {
        ...(query.type ? { type: query.type } : {}),
        ...(query.departmentId ? { departmentId: query.departmentId } : {}),
        ...(query.q ? { title: { contains: escapeLikeQuery(query.q), mode: 'insensitive' } } : {}),
      },
    ],
  }
  const orderBy: Prisma.ProjectOrderByWithRelationInput[] = [{ order: 'asc' }, { publishedAt: { sort: 'desc', nulls: 'last' } }, { id: 'desc' }]

  const [rows, total, home] = await db.$transaction([
    db.project.findMany({
      where,
      orderBy,
      select: { id: true, title: true, slug: true, type: true, status: true, stage: true, summary: true, description: true, thumbnailUrl: true, updatedAt: true, draft: true },
      ...pageArgs(query),
    }),
    db.project.count({ where }),
    db.project.findMany({ where: { status: 'PUBLISHED' }, orderBy, take: HOME_PROJECTS, select: { id: true } }),
  ])
  const people = await projectPeople(rows.map((row) => row.id))
  const items = rows.map(({ draft, description, summary, ...project }) => {
    const team = people.filter((person) => person.projectId === project.id)
    return {
      ...project,
      summary: summary || description,
      /** đang trên web mà còn chỗ sửa chưa đưa lên */
      hasEdits: project.status === 'PUBLISHED' && draft !== null,
      onHome: home.some((row) => row.id === project.id),
      people: team.map(({ userId, fullName, avatarUrl }) => ({ userId, fullName, avatarUrl })),
      /** số người web hiện tên */
      namedCount: team.filter((person) => person.showsName).length,
    }
  })
  return toPage(items, total, query)
}

export async function getAdminProject(user: AuthUser, id: string) {
  return toDetail(user, await loadProject(user, id))
}

// ─── GHI DỰ ÁN ───────────────────────────────────────────────────────────────

const fieldError = (field: string, message: string) => new z.ZodError([{ code: 'custom', path: [field], message, input: undefined }])

/** Ảnh mới phải là ảnh nội dung do chính người lưu tải lên và đã quét sạch (D2); ảnh đang dùng thì giữ được. */
async function checkThumbnail(user: AuthUser, id: string | null | undefined, inUse: (string | null)[] = []) {
  if (!id || inUse.includes(id)) return
  const file = await db.storedFile.findFirst({ where: { id, uploadedById: user.id, purpose: 'CONTENT_IMAGE', scanStatus: 'CLEAN' }, select: { id: true } })
  if (!file) throw fieldError('thumbnailUrl', 'Ảnh này chưa dùng được. Bạn tải ảnh lên lại giúp tụi mình nhé.')
}

/** Tạo dự án mới, chưa lên web, xếp cuối danh sách. Trưởng ban tạo thì thuộc ban mình, BOARD tạo thì của cả CLB. */
export async function createAdminProject(user: AuthUser, rawBody: unknown) {
  const { title, ...fields } = createProjectBody.parse(rawBody)
  await checkThumbnail(user, fields.thumbnailUrl)
  const departmentId = hasRole(user, 'BOARD') ? null : (user.roles.find((grant) => grant.role === 'DEPARTMENT_MANAGER')?.departmentId ?? null)
  if (!departmentId && !hasRole(user, 'BOARD')) throw forbidden('Tài khoản của bạn chưa được gắn với ban nào.')
  const slug = await buildUniqueSlug(slugify(title) || 'du-an', async (candidate) => (await db.project.count({ where: { slug: candidate } })) > 0)
  const last = await db.project.aggregate({ _max: { order: true } })

  const project = await db.project.create({
    data: { ...definedOnly(fields), title, slug, description: '', departmentId, createdById: user.id, order: (last._max.order ?? -1) + 1 },
    select: detailSelect,
  })
  return toDetail(user, project)
}

type Defined<T> = { [Key in keyof T]?: Exclude<T[Key], undefined> }
const definedOnly = <T extends object>(value: T) => Object.fromEntries(Object.entries(value).filter(([, item]) => item !== undefined)) as Defined<T>

/** Lưu phần đang sửa. Chưa lên web thì ghi thẳng; đang trên web thì ghi vào `draft`. Đổi tên không đổi link. */
export async function updateAdminProject(user: AuthUser, id: string, rawBody: unknown) {
  const { updatedAt, departmentId, ...fields } = updateProjectBody.parse(rawBody)
  const project = await loadProject(user, id)
  if (project.status === 'ARCHIVED') throw conflict('Dự án này đã được cất nên không sửa được nữa.')
  if (!canEdit(user, project)) throw forbidden('Dự án đang ở trên web. Bạn cần sửa gì thì nhắn Ban Chủ nhiệm giúp tụi mình nhé.')
  if (project.updatedAt.toISOString() !== updatedAt) throw conflict(STALE_PROJECT)

  const saved = savedValues(project)
  const current = editedValues(project)
  await checkThumbnail(user, fields.thumbnailUrl, [saved.thumbnailUrl, current.thumbnailUrl])
  if (departmentId !== undefined && departmentId !== project.departmentId) {
    if (!hasRole(user, 'BOARD')) throw forbidden('Ban phụ trách do Ban Chủ nhiệm đổi.')
    if (departmentId && !(await db.department.count({ where: { id: departmentId, status: 'ACTIVE' } }))) throw fieldError('departmentId', 'Ban này không còn hoạt động. Bạn chọn ban khác giúp nhé.')
  }

  const next: ProjectValues = { ...current, ...definedOnly(fields) }
  // Phiên bản nằm ngay trong `where`: hai người lưu cùng lúc thì chỉ một lượt ghi được.
  const [updated] = await db.project.updateManyAndReturn({
    where: { id, status: project.status, updatedAt: project.updatedAt },
    data: { ...(project.status === 'PUBLISHED' ? { draft: toDraftColumn(next, saved) } : next), ...(departmentId === undefined ? {} : { departmentId }) },
    select: detailSelect,
  })
  if (!updated) throw conflict(STALE_PROJECT)
  return toDetail(user, updated)
}

/** Xếp lại toàn bộ danh sách: vị trí trong `ids` là thứ tự mới. */
export async function reorderProjects(request: FastifyRequest) {
  const { ids } = reorderProjectsBody.parse(request.body)
  await db.$transaction(async (tx) => {
    const rows = await tx.project.findMany({ where: { status: { not: 'ARCHIVED' } }, select: { id: true } })
    if (rows.length !== ids.length || new Set(ids).size !== ids.length || rows.some((row) => !ids.includes(row.id))) {
      throw conflict('Danh sách dự án vừa đổi. Bạn tải lại trang rồi xếp tiếp giúp tụi mình nhé.')
    }
    // SQL thô để không đổi updatedAt, kẻo người đang soạn một dự án bị báo xung đột.
    await tx.$executeRaw`UPDATE projects SET "order" = place.position FROM unnest(${ids}::text[]) WITH ORDINALITY AS place(id, position) WHERE projects.id = place.id`
    await audit(request, { action: AUDIT_ACTIONS.PROJECT_REORDER, targetType: 'PROJECT', category: AuditCategory.BUSINESS, result: AuditResult.SUCCESS, metadata: { count: ids.length } }, tx)
  })
  return { ok: true }
}

// ─── ĐỔI TRẠNG THÁI ──────────────────────────────────────────────────────────

/** Body thay đổi trạng thái dự án, chỉ BOARD (chặn ở route). */
export const changeProjectStatusBody = z.object({
  action: z.enum(['publish', 'unpublish', 'archive']),
  updatedAt: z.string().datetime(),
})
type StatusAction = z.infer<typeof changeProjectStatusBody>['action']

const STATUS_AFTER = { publish: 'PUBLISHED', unpublish: 'DRAFT', archive: 'ARCHIVED' } as const satisfies Record<StatusAction, ContentStatus>
const STATUS_AUDIT = { publish: AUDIT_ACTIONS.PROJECT_PUBLISH, unpublish: AUDIT_ACTIONS.PROJECT_UNPUBLISH, archive: AUDIT_ACTIONS.PROJECT_ARCHIVE } as const satisfies Record<StatusAction, string>

/** Bước này không đi được từ trạng thái hiện tại thì trả câu giải thích (BR-16, PRD §9.2). */
function wrongStep(action: StatusAction, project: ProjectRow): string | null {
  if (project.status === 'ARCHIVED') return 'Dự án này đã được cất rồi.'
  if (action === 'publish' && project.status === 'PUBLISHED' && !project.draft) return 'Khách đang xem đúng bản này rồi.'
  if (action === 'unpublish' && project.status !== 'PUBLISHED') return 'Dự án này chưa lên web.'
  return null
}

/**
 * Đưa lên web (lần đầu, hoặc đưa phần đang sửa lên bản đang chạy), ẩn khỏi web, cất. Người chưa đồng ý hiện tên không chặn
 * việc đưa lên: API công khai tự lọc (P5).
 */
export async function changeProjectStatus(request: FastifyRequest, user: AuthUser, id: string, rawBody: unknown) {
  const { action, updatedAt } = changeProjectStatusBody.parse(rawBody)
  const project = await loadProject(user, id)
  const wrong = wrongStep(action, project)
  if (wrong) throw conflict(wrong)
  if (project.updatedAt.toISOString() !== updatedAt) throw conflict(STALE_PROJECT)

  const values = editedValues(project)
  if (action === 'publish' && !values.summary && !project.description) throw fieldError('summary', 'Bạn viết một câu cho thẻ dự án trước nhé.')

  const updated = await db.$transaction(async (tx) => {
    const [row] = await tx.project.updateManyAndReturn({
      where: { id, status: project.status, updatedAt: project.updatedAt },
      // Rời web thì phần đang sửa dở cũng về các cột, để mở ra là sửa tiếp được.
      data: { ...values, draft: Prisma.DbNull, status: STATUS_AFTER[action], ...(action === 'publish' && !project.publishedAt ? { publishedAt: new Date() } : {}) },
      select: detailSelect,
    })
    if (!row) throw conflict(STALE_PROJECT)
    await audit(
      request,
      {
        action: STATUS_AUDIT[action],
        targetType: 'PROJECT',
        targetId: id,
        category: AuditCategory.BUSINESS,
        result: AuditResult.SUCCESS,
        metadata: { previousStatus: project.status, newStatus: STATUS_AFTER[action] },
      },
      tx,
    )
    return row
  })
  return toDetail(user, updated)
}
