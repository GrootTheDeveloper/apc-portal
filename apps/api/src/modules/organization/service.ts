import type { FastifyRequest } from 'fastify'
import { z } from 'zod'

import { db } from '../../db/client.js'
import type { Prisma } from '../../db/generated/client.js'
import { schoolYearOf } from '../../lib/clubYear.js'
import { conflict, notFound } from '../../lib/errors.js'
import { slugify } from '../../lib/ids.js'
import { endOfVnDay } from '../../lib/vnTime.js'
import { activeRoleWhere } from '../accounts/privileged.js'
import { AUDIT_ACTIONS, AuditCategory, AuditResult, audit } from '../audit/service.js'
import { listHomeProjects, projectOrder } from '../content/service.js'
import { eventListSelect, hideOnlineUrl } from '../events/service.js'

const httpUrl = z
  .string()
  .trim()
  .max(2048)
  .refine((value) => {
    try {
      const url = new URL(value)
      return (url.protocol === 'http:' || url.protocol === 'https:') && url.hostname.length > 0
    } catch {
      return false
    }
  }, { error: 'Link này chưa đúng, link cần bắt đầu bằng http:// hoặc https:// bạn nhé.', abort: true })
/** Link của ban: dán thiếu https:// thì tự thêm, để trống thì xóa. */
const departmentLink = z
  .string()
  .trim()
  .transform((value) => (!value || /^[a-z][a-z0-9+.-]*:/i.test(value) ? value : `https://${value}`))
  .pipe(z.union([z.literal(''), httpUrl.refine((value) => URL.canParse(value) && new URL(value).hostname.includes('.'), 'Link này chưa đúng, bạn dán lại giúp tụi mình nhé.')], { error: 'Link này chưa đúng, bạn dán lại giúp tụi mình nhé.' }))
  .nullish()
  .transform((value) => (value === undefined ? undefined : value || null))
const departmentName = z.string({ error: 'Bạn đặt tên ban giúp tụi mình nhé.' }).trim().min(1, 'Bạn đặt tên ban giúp tụi mình nhé.').max(200, 'Tên ban dài tối đa 200 ký tự.')
const departmentText = z.string().trim().max(120, 'Mô tả dài tối đa 120 ký tự, bạn viết ngắn gọn giúp nhé.').optional().nullable()
const idList = z.array(z.string().min(1).max(100)).max(100)

export const organizationProfileSchema = z.object({
  name: z.string().trim().min(1, 'Bạn điền tên CLB giúp tụi mình nhé.').max(200),
  description: z.string().trim().min(1, 'Bạn viết giúp vài câu giới thiệu CLB nhé.').max(5000),
  mission: z.string().trim().min(1, 'Bạn viết giúp sứ mệnh của CLB nhé.').max(5000),
  contactEmail: z.string().trim().email('Email chưa đúng, ví dụ ten@gmail.com.').max(200),
  fanpage: httpUrl,
  officialLinks: z
    .array(
      z.object({
        label: z.string().trim().min(1, 'Bạn đặt tên cho link này giúp tụi mình nhé.').max(100),
        url: httpUrl,
      }),
    )
    .max(20)
    .default([]),
  termEndsAt: z.string().datetime().nullable().optional(),
  // Ba mục dưới không gửi thì giữ giá trị đang lưu.
  foundedYear: z.number().int().min(2000, 'Năm bắt đầu chưa đúng, bạn nhập năm từ 2000 tới 2100 nhé.').max(2100, 'Năm bắt đầu chưa đúng, bạn nhập năm từ 2000 tới 2100 nhé.').nullable().optional(),
  office: z
    .object({
      name: z.string().trim().min(1, 'Bạn điền giúp tên chỗ này nhé.').max(200),
      address: z.string().trim().max(300),
    })
    .nullable()
    .optional(),
  privacyContacts: z
    .array(z.object({ userId: z.string().min(1).max(100), label: z.string().trim().min(1, 'Bạn điền giúp vai của bạn này nhé.').max(100) }))
    .max(5)
    .optional(),
  /** lần sửa mà người lưu đang nhìn thấy; lệch với bản đang có thì 409 */
  updatedAt: z.string().datetime().optional(),
})

export const createDepartmentSchema = z.object({
  name: departmentName,
  code: z.string().trim().min(1).max(50).optional(),
  description: departmentText,
  contactPoint: z.string().trim().max(500).optional().nullable(),
  zaloGroupUrl: departmentLink,
  jobDescriptionUrl: departmentLink,
})

export const updateDepartmentSchema = z.object({
  name: departmentName.optional(),
  description: departmentText,
  zaloGroupUrl: departmentLink,
  jobDescriptionUrl: departmentLink,
  contactPoint: z.string().trim().max(500).optional().nullable(),
  fitFor: z.string().trim().max(300).optional().nullable(),
  status: z.enum(['ACTIVE', 'ARCHIVED']).optional(),
  order: z.number().int().optional(),
})

export const reorderDepartmentsSchema = z.object({
  departmentIds: idList.refine((ids) => new Set(ids).size === ids.length, 'Danh sách có ban bị lặp lại. Bạn tải lại trang rồi thử lại nhé.'),
})

export const featuredContentSchema = z.object({
  postIds: idList.default([]),
  eventIds: idList.default([]),
  projectIds: idList.default([]),
})

type FeaturedStored = {
  postIds?: string[]
  eventIds?: string[]
  projectIds?: string[]
}

const newsSelect = {
  id: true,
  title: true,
  slug: true,
  summary: true,
  thumbnailUrl: true,
  category: true,
  publishedAt: true,
}

const eventSelect = {
  ...eventListSelect,
  id: true,
  capacity: true,
  registrationOpensAt: true,
  registrationClosesAt: true,
  allowGuestRegistration: true,
  _count: { select: { registrations: { where: { status: 'REGISTERED' } } } },
} satisfies Prisma.EventSelect

/** Sự kiện đứng được ở mục "Sắp diễn ra": công khai, chưa hủy, chưa hoãn, chưa qua. */
const upcomingPublic = (): Prisma.EventWhereInput => ({ audience: 'PUBLIC', status: 'PUBLISHED', postponedAt: null, endAt: { gte: new Date() } })

const HOME_ITEMS = 3

/** Xếp theo đúng thứ tự đã chọn, bỏ mục không còn đủ điều kiện. */
const inChosenOrder = <T extends { id: string }>(ids: string[], rows: T[]) =>
  ids.flatMap((id) => rows.find((row) => row.id === id) ?? []).slice(0, HOME_ITEMS)

/**
 * GET /public/home: ba khối news, events, projects, đọc mới ở mỗi lần tải.
 * - Mục đã chọn mà không còn công khai thì bỏ qua (BR-11); sự kiện đã qua, đã hoãn cũng bỏ qua.
 * - Tin: chưa chọn hoặc không còn mục nào thì lấy ba bài mới nhất (QĐ-4).
 * - Sự kiện: chưa đủ ba thì thêm sự kiện gần nhất cho đủ.
 * - Dự án: ba dự án đầu theo thứ tự xếp ở trang Dự án.
 * - Không có mục nào thì trả rỗng để trang chủ ẩn khối (FLOW-01).
 * `selection` là lựa chọn chưa lưu, dùng để xem trước.
 */
export async function getPublicHome(selection?: FeaturedStored) {
  const chosen = selection ?? (await savedFeatured())
  const { postIds = [], eventIds = [] } = chosen
  const publicPost = { status: 'PUBLISHED', scope: 'PUBLIC' } as const
  const upcoming = upcomingPublic()

  const [chosenPosts, chosenEvents] = await Promise.all([
    db.post.findMany({ where: { id: { in: postIds }, ...publicPost }, select: newsSelect }),
    db.event.findMany({ where: { AND: [upcoming, { id: { in: eventIds } }] }, select: eventSelect }),
  ])
  const pinnedNews = inChosenOrder(postIds, chosenPosts)
  const pinnedEvents = inChosenOrder(eventIds, chosenEvents)

  const [latestNews, nextEvents, projects] = await Promise.all([
    pinnedNews.length > 0
      ? []
      : db.post.findMany({ where: publicPost, orderBy: [{ publishedAt: 'desc' }, { createdAt: 'desc' }], take: HOME_ITEMS, select: newsSelect }),
    db.event.findMany({
      where: { AND: [upcoming, { id: { notIn: pinnedEvents.map((event) => event.id) } }] },
      orderBy: [{ startAt: 'asc' }, { id: 'asc' }],
      take: HOME_ITEMS - pinnedEvents.length,
      select: eventSelect,
    }),
    listHomeProjects(),
  ])

  return {
    news: [...pinnedNews, ...latestNews],
    events: [...pinnedEvents, ...nextEvents].map(({ _count, ...event }) => ({ ...hideOnlineUrl(event), registeredCount: _count.registrations })),
    projects,
  }
}

async function savedFeatured(): Promise<FeaturedStored> {
  const setting = await db.siteSetting.findUnique({ where: { id: 'singleton' }, select: { info: true } })
  return (setting?.info as { featured?: FeaturedStored } | null)?.featured ?? {}
}

/** POST /admin/organization/featured-content/preview: trang chủ với lựa chọn đang đánh dấu, chưa lưu gì. */
export const previewFeaturedContent = (rawBody: unknown) => getPublicHome(featuredContentSchema.parse(rawBody))

/** Các mục thêm sau của `site_settings.info`, có thể chưa có ở dữ liệu cũ. */
const extraProfile = (info: Record<string, unknown>) => ({
  foundedYear: (info.foundedYear as number | undefined) ?? null,
  office: (info.office as { name: string; address: string } | undefined) ?? null,
  privacyContacts: (info.privacyContacts as { userId: string; label: string }[] | undefined) ?? [],
})

/**
 * GET /admin/organization/profile (chỉ BOARD)
 */
export async function getAdminProfile() {
  const setting = await db.siteSetting.findUnique({ where: { id: 'singleton' } })
  if (!setting) throw notFound('Chưa có thông tin CLB. Bạn nhờ bạn giữ quyền kỹ thuật tạo giúp nhé.')

  const info = (setting.info as Record<string, unknown> | null) ?? {}
  return {
    name: (info.name as string) ?? '',
    description: (info.description as string) ?? '',
    mission: (info.mission as string) ?? '',
    contactEmail: (info.contactEmail as string) ?? '',
    fanpage: (info.fanpage as string) ?? '',
    officialLinks: (info.officialLinks as Array<{ label: string; url: string }>) ?? [],
    ...extraProfile(info),
    termEndsAt: setting.termEndsAt ? setting.termEndsAt.toISOString() : null,
    updatedAt: setting.updatedAt.toISOString(),
  }
}

/**
 * PUT /admin/organization/profile (chỉ BOARD)
 * Lưu thông tin APC và ngày kết thúc nhiệm kỳ trong một transaction (FLOW-24, ORG-01, ORG-05).
 */
export async function updateAdminProfile(request: FastifyRequest, rawBody: unknown) {
  const body = organizationProfileSchema.parse(rawBody)

  return await db.$transaction(async (tx) => {
    // Khóa dòng để không đè lên phần Thiết lập vừa đưa lên web cùng lúc.
    await tx.$queryRaw`SELECT id FROM site_settings WHERE id = 'singleton' FOR UPDATE`
    const current = await tx.siteSetting.findUnique({ where: { id: 'singleton' } })
    if (body.updatedAt && current && current.updatedAt.getTime() !== new Date(body.updatedAt).getTime()) {
      throw conflict('Có người vừa sửa thông tin CLB. Bạn tải lại để xem bản mới nhất rồi sửa tiếp nhé.')
    }
    const currentInfo = (current?.info as Record<string, unknown> | null) ?? {}

    // Chỉ kiểm người vừa được chọn: người đang giữ việc mà tạm nghỉ thì những ô khác vẫn lưu được.
    const { privacyContacts: heldBy } = extraProfile(currentInfo)
    const chosen = [...new Set(body.privacyContacts?.map((contact) => contact.userId))].filter((id) => !heldBy.some((contact) => contact.userId === id))
    if (chosen.length > 0 && (await tx.user.count({ where: { id: { in: chosen }, memberStatus: 'ACTIVE' } })) !== chosen.length) {
      throw new z.ZodError([{ code: 'custom', path: ['privacyContacts'], message: 'Có người không còn trong CLB, bạn chọn lại giúp tụi mình nhé.', input: undefined }])
    }

    const updatedInfo = {
      ...currentInfo,
      name: body.name,
      description: body.description,
      mission: body.mission,
      contactEmail: body.contactEmail,
      fanpage: body.fanpage,
      officialLinks: body.officialLinks,
      ...(body.foundedYear !== undefined ? { foundedYear: body.foundedYear } : {}),
      ...(body.office !== undefined ? { office: body.office } : {}),
      ...(body.privacyContacts !== undefined ? { privacyContacts: body.privacyContacts } : {}),
    }

    const termEndsAt =
      body.termEndsAt !== undefined
        ? body.termEndsAt
          ? endOfVnDay(body.termEndsAt) // người dùng chọn ngày, nhiệm kỳ hết khi hết ngày đó
          : null
        : (current?.termEndsAt ?? null)

    const updated = await tx.siteSetting.upsert({
      where: { id: 'singleton' },
      update: { info: updatedInfo, termEndsAt },
      create: { id: 'singleton', info: updatedInfo, termEndsAt },
    })

    await audit(
      request,
      {
        action: AUDIT_ACTIONS.ORG_UPDATE_INFO,
        targetType: 'SITE_SETTING',
        targetId: 'singleton',
        category: AuditCategory.BUSINESS,
        result: AuditResult.SUCCESS,
        metadata: {
          name: body.name,
          contactEmail: body.contactEmail,
          termEndsAt: termEndsAt?.toISOString() ?? null,
          // Đổi người phụ trách dữ liệu cá nhân thì ghi rõ từ ai sang ai.
          ...(body.privacyContacts && JSON.stringify(body.privacyContacts) !== JSON.stringify(heldBy) ? { privacyContacts: { before: heldBy, after: body.privacyContacts } } : {}),
        },
      },
      tx,
    )

    return {
      name: body.name,
      description: body.description,
      mission: body.mission,
      contactEmail: body.contactEmail,
      fanpage: body.fanpage,
      officialLinks: body.officialLinks,
      ...extraProfile(updatedInfo),
      termEndsAt: updated.termEndsAt ? updated.termEndsAt.toISOString() : null,
      updatedAt: updated.updatedAt.toISOString(),
    }
  })
}

type DepartmentRow = Prisma.DepartmentGetPayload<object>

const presentDepartment = (d: DepartmentRow) => ({
  id: d.id,
  name: d.name,
  code: d.code,
  description: d.description ?? '',
  contactPoint: d.contactPoint ?? '',
  fitFor: d.fitFor ?? '',
  zaloGroupUrl: d.zaloGroupUrl,
  jobDescriptionUrl: d.jobDescriptionUrl,
  status: d.status,
  order: d.order,
})

const NAME_TAKEN = 'Đã có một ban đang hoạt động mang tên này. Bạn chọn tên khác giúp tụi mình nhé.'

const personSelect = { id: true, fullName: true, avatarUrl: true } satisfies Prisma.UserSelect

/** Người đang giữ vai trong Ban Chủ nhiệm và trưởng các ban. */
async function currentLeaders(departmentId?: string) {
  const roles = await db.userRole.findMany({
    where: { role: { in: ['BOARD', 'DEPARTMENT_MANAGER'] }, user: { status: 'ACTIVE' }, ...(departmentId ? { departmentId } : {}), ...activeRoleWhere(new Date()) },
    orderBy: [{ startsAt: 'asc' }, { id: 'asc' }],
    select: { role: true, departmentId: true, user: { select: personSelect } },
  })
  const people = (rows: typeof roles) => [...new Map(rows.map(({ user }) => [user.id, user])).values()]
  return {
    of: (id: string) => people(roles.filter((row) => row.role === 'DEPARTMENT_MANAGER' && row.departmentId === id)),
    board: people(roles.filter((row) => row.role === 'BOARD')),
  }
}

const departmentsQuery = z.object({ year: z.coerce.number().int().min(2000).max(2100).optional() })

/**
 * GET /admin/organization/departments (chỉ BOARD)
 * Năm học này lấy theo người và vai đang có; năm cũ lấy theo danh sách đã lưu của năm đó, chỉ để xem lại.
 */
export async function listAdminDepartments(rawQuery: unknown) {
  const current = schoolYearOf(new Date())
  const year = departmentsQuery.parse(rawQuery).year ?? current
  const departments = await db.department.findMany({
    orderBy: [{ order: 'asc' }, { name: 'asc' }],
    include: { _count: { select: { users: { where: { memberStatus: 'ACTIVE' } } } } },
  })
  if (year >= current) {
    const { of, board } = await currentLeaders()
    return { year: current, current, departments: departments.map((d) => ({ ...presentDepartment(d), leaders: of(d.id), activeMemberCount: d._count.users })), board }
  }

  const [officers, members] = await Promise.all([
    db.clubYearOfficer.findMany({
      where: { year },
      orderBy: [{ position: 'asc' }, { startsAt: 'asc' }, { id: 'asc' }],
      select: { id: true, position: true, departmentId: true, fullName: true, user: { select: { avatarUrl: true } } },
    }),
    db.clubYearMember.groupBy({ by: ['departmentId'], where: { year }, _count: true }),
  ])
  const people = (rows: typeof officers) => rows.map(({ id, fullName, user }) => ({ id, fullName, avatarUrl: user?.avatarUrl ?? null }))
  return {
    year,
    current,
    departments: departments
      .map((d) => ({
        ...presentDepartment(d),
        leaders: people(officers.filter((row) => row.position === 'DEPARTMENT_HEAD' && row.departmentId === d.id)),
        activeMemberCount: members.find((row) => row.departmentId === d.id)?._count ?? 0,
      }))
      .filter((d) => d.leaders.length > 0 || d.activeMemberCount > 0),
    board: people(officers.filter((row) => row.position !== 'DEPARTMENT_HEAD')),
  }
}

/**
 * POST /admin/organization/departments (chỉ BOARD)
 */
export async function createAdminDepartment(request: FastifyRequest, rawBody: unknown) {
  const body = createDepartmentSchema.parse(rawBody)
  return db.$transaction(async (tx) => {
    // Bấm hai lần thì lần sau thấy ban vừa tạo và dừng ở bước kiểm tên.
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('department-create'))`
    if (await tx.department.findFirst({ where: { name: { equals: body.name, mode: 'insensitive' }, status: 'ACTIVE' }, select: { id: true } })) {
      throw conflict(NAME_TAKEN, { field: 'name' })
    }
    let code = slugify(body.code ?? body.name) || 'ban'
    if (await tx.department.findUnique({ where: { code }, select: { id: true } })) code = `${code}-${Date.now().toString(36)}`
    const last = await tx.department.findFirst({ orderBy: { order: 'desc' }, select: { order: true } })
    const department = await tx.department.create({
      data: {
        name: body.name,
        code,
        description: body.description || null,
        contactPoint: body.contactPoint || null,
        zaloGroupUrl: body.zaloGroupUrl ?? null,
        jobDescriptionUrl: body.jobDescriptionUrl ?? null,
        order: (last?.order ?? -1) + 1,
      },
    })
    await audit(
      request,
      {
        action: AUDIT_ACTIONS.ORG_UPDATE_DEPARTMENTS,
        targetType: 'DEPARTMENT',
        targetId: department.id,
        category: AuditCategory.BUSINESS,
        result: AuditResult.SUCCESS,
        metadata: { action: 'create', name: department.name, departmentCode: department.code },
      },
      tx,
    )
    return presentDepartment(department)
  })
}

/**
 * GET /admin/organization/departments/:id (chỉ BOARD)
 */
export async function getAdminDepartment(id: string) {
  const [department, leaders] = await Promise.all([
    db.department.findUnique({ where: { id }, include: { _count: { select: { users: { where: { memberStatus: 'ACTIVE' } } } } } }),
    currentLeaders(id),
  ])
  if (!department) throw notFound('Tụi mình không tìm thấy ban này.')
  return { ...presentDepartment(department), leaders: leaders.of(id), activeMemberCount: department._count.users }
}

/**
 * PATCH /admin/organization/departments/:id (chỉ BOARD)
 * Lưu trữ ban còn thành viên active trả 409 kèm danh sách thành viên cần chuyển (FLOW-24, ORG-03).
 */
export async function updateAdminDepartment(request: FastifyRequest, id: string, rawBody: unknown) {
  const body = updateDepartmentSchema.parse(rawBody)

  // Kiểm tra và ghi trong cùng transaction, khóa dòng ban để hai người sửa cùng lúc không lọt qua phép kiểm.
  const updated = await db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM departments WHERE id = ${id} FOR UPDATE`
    const current = await tx.department.findUnique({ where: { id } })
    if (!current) throw notFound('Tụi mình không tìm thấy ban này.')

    const nextName = body.name ?? current.name
    const nextStatus = body.status ?? current.status
    // Tên không được trùng ban ACTIVE khác: kiểm cả khi đổi tên lẫn khi khôi phục ban đã lưu trữ.
    if (nextStatus === 'ACTIVE' && (nextName !== current.name || current.status !== 'ACTIVE')) {
      const existingActive = await tx.department.findFirst({
        where: { id: { not: id }, name: { equals: nextName, mode: 'insensitive' }, status: 'ACTIVE' },
        select: { id: true },
      })
      if (existingActive) throw conflict(NAME_TAKEN, { field: 'name' })
    }

    // Nếu chuyển trạng thái sang ARCHIVED: kiểm tra thành viên memberStatus = ACTIVE (FLOW-24, ORG-03)
    if (body.status === 'ARCHIVED' && current.status === 'ACTIVE') {
      const activeMembers = await tx.user.findMany({
        where: { departmentId: id, memberStatus: 'ACTIVE' },
        select: { id: true, fullName: true },
        orderBy: { fullName: 'asc' },
      })
      if (activeMembers.length > 0) {
        throw conflict(`Ban này còn ${activeMembers.length} bạn đang hoạt động. Bạn chuyển các bạn sang ban khác trước rồi quay lại nhé.`, { members: activeMembers })
      }
    }

    const result = await tx.department.update({
      where: { id },
      data: {
        ...(body.name !== undefined ? { name: body.name } : {}),
        ...(body.description !== undefined ? { description: body.description } : {}),
        ...(body.contactPoint !== undefined ? { contactPoint: body.contactPoint } : {}),
        ...(body.zaloGroupUrl !== undefined ? { zaloGroupUrl: body.zaloGroupUrl } : {}),
        ...(body.jobDescriptionUrl !== undefined ? { jobDescriptionUrl: body.jobDescriptionUrl } : {}),
        ...(body.fitFor !== undefined ? { fitFor: body.fitFor } : {}),
        ...(body.status !== undefined ? { status: body.status } : {}),
        ...(body.order !== undefined ? { order: body.order } : {}),
      },
    })

    await audit(
      request,
      {
        action: AUDIT_ACTIONS.ORG_UPDATE_DEPARTMENTS,
        targetType: 'DEPARTMENT',
        targetId: id,
        category: AuditCategory.BUSINESS,
        result: AuditResult.SUCCESS,
        // Link nhóm Zalo chỉ dành cho người trong ban nên không chép vào nhật ký.
        metadata: { action: 'update', changes: { ...body, ...(body.zaloGroupUrl ? { zaloGroupUrl: 'đã đổi' } : {}) } },
      },
      tx,
    )
    return result
  })

  return presentDepartment(updated)
}

/**
 * PUT /admin/organization/departments/order (chỉ BOARD)
 */
export async function reorderAdminDepartments(request: FastifyRequest, rawBody: unknown) {
  const body = reorderDepartmentsSchema.parse(rawBody)

  await db.$transaction(async (tx) => {
    // Id lạ trả 422 thay vì 500 (P2025).
    const found = await tx.department.count({ where: { id: { in: body.departmentIds } } })
    if (found !== body.departmentIds.length) {
      throw new z.ZodError([{ code: 'custom', path: ['departmentIds'], message: 'Có ban không còn trong danh sách. Bạn tải lại trang rồi thử lại nhé.', input: undefined }])
    }
    for (let i = 0; i < body.departmentIds.length; i++) {
      const deptId = body.departmentIds[i]
      if (!deptId) continue
      await tx.department.update({
        where: { id: deptId },
        data: { order: i },
      })
    }

    await audit(
      request,
      {
        action: AUDIT_ACTIONS.ORG_UPDATE_DEPARTMENTS,
        targetType: 'DEPARTMENT',
        targetId: 'multiple',
        category: AuditCategory.BUSINESS,
        result: AuditResult.SUCCESS,
        metadata: {
          action: 'reorder',
          order: body.departmentIds,
        },
      },
      tx,
    )
  })

  return { success: true }
}

/**
 * GET /admin/organization/featured-content (người sửa được website)
 */
export async function getAdminFeaturedContent() {
  const [setting, publicPosts, publicEvents, publicProjects] = await Promise.all([
    db.siteSetting.findUnique({ where: { id: 'singleton' } }),
    db.post.findMany({
      where: { status: 'PUBLISHED', scope: 'PUBLIC' },
      orderBy: [{ publishedAt: 'desc' }, { createdAt: 'desc' }],
      take: 20,
      select: {
        id: true,
        title: true,
        slug: true,
        category: true,
        publishedAt: true,
      },
    }),
    db.event.findMany({
      where: upcomingPublic(),
      orderBy: [{ startAt: 'asc' }, { id: 'asc' }],
      take: 20,
      select: {
        id: true,
        title: true,
        slug: true,
        eventType: true,
        status: true,
        startAt: true,
        endAt: true,
      },
    }),
    db.project.findMany({
      where: { status: 'PUBLISHED' },
      orderBy: [...projectOrder],
      take: 20,
      select: {
        id: true,
        title: true,
        slug: true,
        publishedAt: true,
      },
    }),
  ])

  const info = (setting?.info as Record<string, unknown> | null) ?? {}
  const featured = ((info.featured as FeaturedStored) ?? {}) as FeaturedStored

  // Mục đã chọn còn công khai nhưng nằm ngoài top 20 vẫn phải hiện để bỏ chọn được. Mục đã bị gỡ công khai
  // thì bỏ khỏi `selected`, để lần lưu sau không bị 409 vì một id người dùng không thấy (BR-11).
  const missing = <T extends { id: string }>(ids: string[] | undefined, shown: T[]) =>
    (ids ?? []).filter((id) => !shown.some((item) => item.id === id))
  const [extraPosts, extraEvents, extraProjects] = await Promise.all([
    db.post.findMany({
      where: { id: { in: missing(featured.postIds, publicPosts) }, status: 'PUBLISHED', scope: 'PUBLIC' },
      select: { id: true, title: true, slug: true, category: true, publishedAt: true },
    }),
    db.event.findMany({
      where: { AND: [upcomingPublic(), { id: { in: missing(featured.eventIds, publicEvents) } }] },
      select: { id: true, title: true, slug: true, eventType: true, status: true, startAt: true, endAt: true },
    }),
    db.project.findMany({
      where: { id: { in: missing(featured.projectIds, publicProjects) }, status: 'PUBLISHED' },
      select: { id: true, title: true, slug: true, publishedAt: true },
    }),
  ])
  publicPosts.push(...extraPosts)
  publicEvents.push(...extraEvents)
  publicProjects.push(...extraProjects)
  const stillPublic = (ids: string[] | undefined, items: { id: string }[]) =>
    (ids ?? []).filter((id) => items.some((item) => item.id === id))

  return {
    selected: {
      postIds: stillPublic(featured.postIds, publicPosts),
      eventIds: stillPublic(featured.eventIds, publicEvents),
      projectIds: stillPublic(featured.projectIds, publicProjects),
    },
    candidates: {
      posts: publicPosts.map((p) => ({
        id: p.id,
        title: p.title,
        slug: p.slug,
        category: p.category,
        publishedAt: p.publishedAt ? p.publishedAt.toISOString() : null,
      })),
      events: publicEvents.map((e) => ({
        id: e.id,
        title: e.title,
        slug: e.slug,
        eventType: e.eventType,
        status: e.status,
        startAt: e.startAt.toISOString(),
        endAt: e.endAt.toISOString(),
      })),
      projects: publicProjects.map((pr) => ({
        id: pr.id,
        title: pr.title,
        slug: pr.slug,
        publishedAt: pr.publishedAt ? pr.publishedAt.toISOString() : null,
      })),
    },
  }
}

/**
 * PUT /admin/organization/featured-content (người sửa được website)
 * Nội dung nổi bật chỉ chọn được mục đang công khai (FLOW-24, ORG-04, ORG-05).
 */
export async function updateAdminFeaturedContent(request: FastifyRequest, rawBody: unknown) {
  const body = featuredContentSchema.parse(rawBody)

  // Kiểm tra tính hợp lệ: các mục được chọn phải đang công khai
  if (body.postIds.length > 0) {
    const validCount = await db.post.count({
      where: {
        id: { in: body.postIds },
        status: 'PUBLISHED',
        scope: 'PUBLIC',
      },
    })
    if (validCount !== body.postIds.length) {
      throw conflict('Có bài viết không còn công khai. Bạn bỏ bài đó ra rồi lưu lại nhé.')
    }
  }

  if (body.eventIds.length > 0) {
    const validCount = await db.event.count({
      where: { AND: [upcomingPublic(), { id: { in: body.eventIds } }] },
    })
    if (validCount !== body.eventIds.length) {
      throw conflict('Chỉ có thể chọn sự kiện công khai sắp diễn ra.')
    }
  }

  if (body.projectIds.length > 0) {
    const validCount = await db.project.count({
      where: {
        id: { in: body.projectIds },
        status: 'PUBLISHED',
      },
    })
    if (validCount !== body.projectIds.length) {
      throw conflict('Có dự án không còn hiện trên web. Bạn bỏ dự án đó ra rồi lưu lại nhé.')
    }
  }

  return await db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM site_settings WHERE id = 'singleton' FOR UPDATE`
    const current = await tx.siteSetting.findUnique({ where: { id: 'singleton' } })
    const currentInfo = (current?.info as Record<string, unknown> | null) ?? {}

    const updatedInfo = {
      ...currentInfo,
      featured: {
        postIds: body.postIds,
        eventIds: body.eventIds,
        projectIds: body.projectIds,
      },
    }

    await tx.siteSetting.upsert({
      where: { id: 'singleton' },
      update: { info: updatedInfo },
      create: { id: 'singleton', info: updatedInfo },
    })

    await audit(
      request,
      {
        action: AUDIT_ACTIONS.ORG_UPDATE_FEATURED,
        targetType: 'SITE_SETTING',
        targetId: 'singleton',
        category: AuditCategory.BUSINESS,
        result: AuditResult.SUCCESS,
        metadata: {
          postIds: body.postIds,
          eventIds: body.eventIds,
          projectIds: body.projectIds,
        },
      },
      tx,
    )

    return {
      postIds: body.postIds,
      eventIds: body.eventIds,
      projectIds: body.projectIds,
    }
  })
}
