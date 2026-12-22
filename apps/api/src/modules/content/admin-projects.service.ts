import type { FastifyRequest } from 'fastify'
import { z } from 'zod'

import { db } from '../../db/client.js'
import { ContentStatus, ProjectType } from '../../db/generated/client.js'
import { conflict, forbidden, notFound } from '../../lib/errors.js'
import { buildUniqueSlug, slugify } from '../../lib/ids.js'
import { pageArgs, pageQuery } from '../../lib/pagination.js'
import { AUDIT_ACTIONS, audit, AuditCategory, AuditResult } from '../audit/service.js'
import { type AuthUser, assertInScope, departmentScope, hasRole } from '../auth/rbac.js'
import { consentedSubjects } from '../consent/service.js'

// ─── SCHEMA VALIDATION ───────────────────────────────────────────────────────

/** Query params cho danh sách dự án quản trị. */
export const adminProjectListQuery = pageQuery.extend({
  status: z.nativeEnum(ContentStatus).optional(),
  type: z.nativeEnum(ProjectType).optional(),
  departmentId: z.string().optional(),
})

/** Link chỉ nhận http/https — chặn javascript:, ftp: và scheme lạ (PRT-04). Rỗng thì lưu null. */
const httpOrHttpsUrl = z
  .string()
  .trim()
  .url('Link phải là URL hợp lệ.')
  .refine((u) => /^https?:\/\//i.test(u), { message: 'Chỉ nhận http hoặc https.' })
  .or(z.literal(''))

export const projectBase = z.object({
  type: z.enum(['PROJECT', 'PRODUCT']),
  title: z.string().trim().min(1).max(200),
  description: z.string().trim().optional(),
  // thumbnailUrl lưu fileId từ POST /portal/files (D2); '' hoặc null nghĩa là không có ảnh
  thumbnailUrl: z.string().cuid().or(z.literal('')).or(z.null()).optional(),
  technologies: z.array(z.string().trim().min(1)).max(50).optional(),
  projectUrl: httpOrHttpsUrl.optional(),
  sourceUrl: httpOrHttpsUrl.optional(),
  memberIds: z.array(z.string().cuid()).max(200).optional(),
  // CHỈ Board được đặt ban; Manager gửi giá trị này sẽ bị bỏ qua ở service
  departmentId: z.string().cuid().nullable().optional(),
})

const STALE_PROJECT = 'Dự án đã được chỉnh sửa bởi người khác. Vui lòng tải lại trang.'

/**
 * Kiểm tra phụ thuộc DB sau khi Zod đã duyệt hình dạng dữ liệu, gom hết lỗi rồi ném một ZodError (422 chuẩn).
 * `currentThumbnail`: ảnh bìa đang dùng; form gửi lại nguyên ảnh đó thì không xét người tải.
 */
async function validateProjectInput(
  user: AuthUser,
  body: { thumbnailUrl?: string | null | undefined; memberIds?: string[] | undefined },
  currentThumbnail: string | null = null,
) {
  const issues: { code: 'custom'; message: string; path: string[]; input: undefined }[] = []
  // Ảnh bìa mới: đúng loại ảnh nội dung, do chính người lưu tải lên và đã quét sạch (D2).
  if (body.thumbnailUrl && body.thumbnailUrl !== currentThumbnail) {
    const file = await db.storedFile.findFirst({
      where: { id: body.thumbnailUrl, uploadedById: user.id, purpose: 'CONTENT_IMAGE', scanStatus: 'CLEAN' },
      select: { id: true },
    })
    if (!file) {
      issues.push({
        code: 'custom',
        message: 'Ảnh bìa này chưa dùng được. Bạn tải ảnh lên lại giúp tụi mình nhé.',
        path: ['thumbnailUrl'],
        input: undefined,
      })
    }
  }
  // Thành viên: mỗi id phải là tài khoản ACTIVE
  if (body.memberIds && body.memberIds.length > 0) {
    const users = await db.user.findMany({
      where: { id: { in: body.memberIds }, status: 'ACTIVE' },
      select: { id: true },
    })
    const validIds = new Set(users.map((u) => u.id))
    for (const id of body.memberIds) {
      if (!validIds.has(id)) {
        issues.push({
          code: 'custom',
          message: `Thành viên ${id} không tồn tại hoặc tài khoản chưa kích hoạt.`,
          path: ['memberIds'],
          input: undefined,
        })
      }
    }
  }
  if (issues.length > 0) throw new z.ZodError(issues)
}

/** Body cập nhật dự án — mọi trường tùy chọn. OCC bắt buộc qua updatedAt. */
export const updateProjectBody = projectBase
  .partial()
  .extend({
    /** Phiên bản client biết (ISO string của updatedAt) — dùng cho OCC check. */
    updatedAt: z.string().datetime(),
  })

// ─── SELECT SETS ─────────────────────────────────────────────────────────────

/** Trường trả về trong danh sách và chi tiết admin. */
const adminProjectSelect = {
  id: true,
  title: true,
  slug: true,
  description: true,
  thumbnailUrl: true,
  technologies: true,
  projectUrl: true,
  sourceUrl: true,
  type: true,
  status: true,
  departmentId: true,
  createdById: true,
  publishedAt: true,
  createdAt: true,
  updatedAt: true,
} as const

// ─── HELPERS ─────────────────────────────────────────────────────────────────

/**
 * Danh sách thành viên kèm trạng thái đồng ý công khai (chỉ đọc) cho dự án này:
 * đồng ý riêng cho dự án HOẶC đồng ý chung (MEM-12, FLOW-18 bước 2).
 */
async function listProjectMembers(projectId: string) {
  const rows = await db.projectMember.findMany({
    where: { projectId },
    include: { user: { select: { id: true, fullName: true } } },
    orderBy: [{ createdAt: 'asc' }, { userId: 'asc' }],
  })
  const userIds = rows.map((row) => row.userId)
  const target = { targetType: 'PROJECT', targetId: projectId }
  const [named, pictured] = await Promise.all([
    consentedSubjects('PUBLIC_NAME', userIds, target),
    consentedSubjects('PUBLIC_PHOTO', userIds, target),
  ])
  return rows.map(({ user }) => ({
    userId: user.id,
    name: user.fullName,
    publicNameConsent: named.has(user.id),
    publicPhotoConsent: pictured.has(user.id),
  }))
}

// ─── SERVICE FUNCTIONS ────────────────────────────────────────────────────────

/** Lựa chọn thành viên cho form dự án: chỉ id + tên, không trả trường nhạy cảm (email, studentId, ...). */
export async function listProjectMemberOptions() {
  return db.user.findMany({
    where: { status: 'ACTIVE' },
    orderBy: [{ fullName: 'asc' }, { id: 'asc' }],
    take: 500, // CLB vài chục người; chặn trên để dữ liệu phình bất thường không kéo cả bảng
    select: { id: true, fullName: true },
  })
}

/** Danh sách dự án quản trị, lọc theo phạm vi ban của người gọi. */
export async function listAdminProjects(user: AuthUser, rawQuery: unknown) {
  const query = adminProjectListQuery.parse(rawQuery)

  // Lọc phạm vi ban: BOARD thấy tất cả, DEPARTMENT_MANAGER chỉ thấy ban mình.
  // Bộ lọc departmentId tùy chọn chỉ áp dụng cho BOARD — Manager không được dò dữ liệu ban khác.
  const where = {
    ...departmentScope(user),
    ...(query.status ? { status: query.status } : {}),
    ...(query.type ? { type: query.type } : {}),
    ...(query.departmentId && hasRole(user, 'BOARD') ? { departmentId: query.departmentId } : {}),
  }

  const [items, total] = await db.$transaction([
    db.project.findMany({
      where,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      select: adminProjectSelect,
      ...pageArgs(query),
    }),
    db.project.count({ where }),
  ])

  return { items, total, page: query.page, pageSize: query.pageSize }
}

/** Chi tiết dự án quản trị theo id, kèm members + trạng thái consent; 404 nếu ngoài phạm vi ban. */
export async function getAdminProject(user: AuthUser, id: string) {
  const project = await db.project.findUnique({ where: { id }, select: adminProjectSelect })
  if (!project) throw notFound('Không tìm thấy dự án.')
  assertInScope(user, project.departmentId)
  const members = await listProjectMembers(id)
  return { ...project, members }
}

/** Tạo dự án mới, luôn status = DRAFT. createdById = user hiện tại. */
export async function createAdminProject(user: AuthUser, rawBody: unknown) {
  const body = projectBase.parse(rawBody)
  await validateProjectInput(user, body)

  if (hasRole(user, 'DEPARTMENT_MANAGER') && !user.departmentId) throw forbidden('Tài khoản quản lý chưa được gán ban.')

  const slug = await buildUniqueSlug(slugify(body.title), (candidate) =>
    db.project.findUnique({ where: { slug: candidate }, select: { id: true } }).then(Boolean),
  )

  // Manager luôn gắn ban đang hoạt động của mình, bỏ qua departmentId client gửi;
  // BOARD tự chọn ban, không gửi thì là dự án toàn CLB (null).
  const departmentId = hasRole(user, 'BOARD') ? (body.departmentId ?? null) : user.departmentId
  const memberIds = body.memberIds ?? []

  return db.$transaction(async (tx) => {
    const project = await tx.project.create({
      data: {
        title: body.title,
        slug,
        description: body.description ?? '',
        type: body.type,
        thumbnailUrl: body.thumbnailUrl || null,
        technologies: body.technologies ?? [],
        projectUrl: body.projectUrl || null,
        sourceUrl: body.sourceUrl || null,
        departmentId,
        createdById: user.id,
        status: 'DRAFT',
      },
      select: adminProjectSelect,
    })
    if (memberIds.length > 0) {
      await tx.projectMember.createMany({
        data: memberIds.map((userId) => ({ projectId: project.id, userId })),
      })
    }
    return project
  })
}

/**
 * Cập nhật dự án (OCC bằng updatedAt).
 * - Slug đóng băng: đổi title KHÔNG đổi slug (spec C4, khác C3).
 * - DEPARTMENT_MANAGER chỉ sửa dự án DRAFT của ban mình, không đổi được ban.
 * - BOARD sửa mọi dự án, được đổi departmentId.
 * - memberIds gửi kèm thì xóa hết thành viên cũ và chèn lại (cùng transaction).
 */
export async function updateAdminProject(user: AuthUser, id: string, rawBody: unknown) {
  const body = updateProjectBody.parse(rawBody)
  const { updatedAt: clientUpdatedAt, ...fields } = body

  const project = await db.project.findUnique({
    where: { id },
    select: { departmentId: true, status: true, updatedAt: true, thumbnailUrl: true },
  })
  if (!project) throw notFound('Không tìm thấy dự án.')
  assertInScope(user, project.departmentId)

  if (!hasRole(user, 'BOARD') && project.status !== 'DRAFT') {
    throw forbidden('Quản lý ban chỉ được sửa dự án ở trạng thái Ẩn.')
  }

  // OCC: so sánh updatedAt client gửi với DB
  if (project.updatedAt.toISOString() !== clientUpdatedAt) throw conflict(STALE_PROJECT)
  await validateProjectInput(user, fields, project.thumbnailUrl)

  // Manager không được đổi ban; BOARD được đổi kể cả về null (toàn CLB)
  const departmentId =
    hasRole(user, 'BOARD') && fields.departmentId !== undefined ? fields.departmentId : undefined

  return db.$transaction(async (tx) => {
    // Phiên bản nằm ngay trong `where`: hai người lưu cùng lúc thì chỉ một lượt ghi được.
    const [updated] = await tx.project.updateManyAndReturn({
      where: { id, updatedAt: project.updatedAt },
      data: {
        ...(fields.title !== undefined && { title: fields.title }),
        ...(fields.description !== undefined && { description: fields.description }),
        ...(fields.type !== undefined && { type: fields.type }),
        ...(fields.thumbnailUrl !== undefined && { thumbnailUrl: fields.thumbnailUrl || null }),
        ...(fields.technologies !== undefined && { technologies: fields.technologies }),
        ...(fields.projectUrl !== undefined && { projectUrl: fields.projectUrl || null }),
        ...(fields.sourceUrl !== undefined && { sourceUrl: fields.sourceUrl || null }),
        ...(departmentId !== undefined && { departmentId }),
      },
      select: adminProjectSelect,
    })
    if (!updated) throw conflict(STALE_PROJECT)
    if (fields.memberIds !== undefined) {
      await tx.projectMember.deleteMany({ where: { projectId: id } })
      if (fields.memberIds.length > 0) {
        await tx.projectMember.createMany({
          data: fields.memberIds.map((userId) => ({ projectId: id, userId })),
        })
      }
    }
    return updated
  })
}

// ─── TRẠNG THÁI (PUBLISH / UNPUBLISH / ARCHIVE) ───────────────────────────────

/** Body thay đổi trạng thái dự án — chỉ BOARD (chặn ở route). OCC bắt buộc qua updatedAt. */
export const changeProjectStatusBody = z.object({
  action: z.enum(['publish', 'unpublish', 'archive']),
  updatedAt: z.string().datetime(),
})

/** Bước chuyển hợp lệ: action → [trạng thái hiện tại hợp lệ] (PRD §9.2). */
const validProjectTransitions: Record<string, ContentStatus[]> = {
  publish: ['DRAFT'],
  unpublish: ['PUBLISHED'],
  archive: ['DRAFT', 'PUBLISHED'],
}

/**
 * Đổi trạng thái dự án theo state machine và ghi audit trong cùng transaction.
 * Công bố KHÔNG chặn vì consent — việc lọc tên/ảnh thành viên theo consent nằm ở API công khai (P5).
 */
export async function changeProjectStatus(
  request: FastifyRequest,
  id: string,
  rawBody: unknown,
) {
  const body = changeProjectStatusBody.parse(rawBody)

  const project = await db.project.findUnique({
    where: { id },
    select: { status: true, publishedAt: true, updatedAt: true },
  })
  if (!project) throw notFound('Không tìm thấy dự án.')

  // OCC: so sánh updatedAt client gửi với DB
  if (project.updatedAt.toISOString() !== body.updatedAt) throw conflict(STALE_PROJECT)

  // Bước chuyển sai (vd archive rồi publish) → 409 (BR-16)
  const allowed = validProjectTransitions[body.action]
  if (!allowed?.includes(project.status as ContentStatus)) {
    throw conflict(
      `Không thể thực hiện "${body.action}" trên dự án ở trạng thái "${project.status}".`,
    )
  }

  type ProjectStatusUpdate = { status: ContentStatus; publishedAt?: Date | null }
  const updateData: ProjectStatusUpdate = { status: 'DRAFT' }

  if (body.action === 'publish') {
    updateData.status = 'PUBLISHED'
    // Chỉ đặt publishedAt khi chưa có — unpublish rồi publish lại giữ lần công bố đầu
    if (!project.publishedAt) updateData.publishedAt = new Date()
  } else if (body.action === 'unpublish') {
    updateData.status = 'DRAFT'
    // Giữ nguyên publishedAt khi gỡ (audit trail)
  } else {
    updateData.status = 'ARCHIVED'
  }

  const auditAction =
    body.action === 'publish'
      ? AUDIT_ACTIONS.PROJECT_PUBLISH
      : body.action === 'unpublish'
        ? AUDIT_ACTIONS.PROJECT_UNPUBLISH
        : AUDIT_ACTIONS.PROJECT_ARCHIVE

  // Cập nhật và ghi audit trong cùng một transaction
  await db.$transaction(async (tx) => {
    const { count } = await tx.project.updateMany({
      where: { id, status: project.status, updatedAt: project.updatedAt },
      data: updateData,
    })
    if (count === 0) throw conflict(STALE_PROJECT)
    await audit(
      request,
      {
        action: auditAction,
        targetType: 'PROJECT',
        targetId: id,
        category: AuditCategory.BUSINESS,
        result: AuditResult.SUCCESS,
        metadata: { newStatus: updateData.status },
      },
      tx,
    )
  })

  return { id, status: updateData.status }
}
