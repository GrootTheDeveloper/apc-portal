import type { FastifyRequest } from 'fastify'
import { z } from 'zod'

import { db } from '../../db/client.js'
import type { Prisma } from '../../db/generated/client.js'
import { conflict, forbidden, notFound } from '../../lib/errors.js'
import { AUDIT_ACTIONS, audit, AuditCategory, AuditResult } from '../audit/service.js'
import { type AuthUser, canAccessDepartment, hasRole } from '../auth/rbac.js'
import { consentedSubjects, webState } from '../consent/service.js'
import { optionalLink } from './admin-projects.service.js'
import { projectPeople } from './project-people.js'

// Phần Nội bộ của dự án (docs/03 FLOW-18): mốc, ai làm phần nào, thông tin vận hành, nhật ký. Không trả ra /public, không lưu mật khẩu.
// Trưởng ban trong phạm vi và Ban Chủ nhiệm sửa mốc, người, vận hành; nhật ký do người đang làm và Ban Chủ nhiệm ghi (docs/02 §8.4).

// ─── SCHEMA VALIDATION ───────────────────────────────────────────────────────

const day = z.string({ error: 'Bạn chọn ngày giúp tụi mình nhé.' }).datetime('Bạn chọn ngày giúp tụi mình nhé.').transform((value) => new Date(value))
const personId = z.string().min(1, 'Bạn chọn một bạn nhé.').max(64)

const milestoneBody = z.object({ title: z.string().trim().min(1, 'Bạn đặt tên cho mốc này nhé.').max(120), date: day })
const milestoneChanges = milestoneBody.partial().extend({ done: z.boolean().optional() })

const memberFields = z.object({
  part: z.string().trim().max(120).nullable().transform((value) => value || null),
  isMentor: z.boolean(),
  since: day.nullable(),
})
const memberBody = memberFields.partial().extend({ userId: personId })
const memberChanges = memberFields.partial().extend({
  doneItems: z.array(z.string().trim().min(1).max(120)).max(20, 'Bạn ghi tối đa 20 dòng giúp tụi mình nhé.').optional(),
  /** ngày rời nhóm; null là đang làm */
  leftAt: day.nullable().optional(),
})

const shortNote = z.string().trim().max(200).nullable().transform((value) => value || null)
const operationsChanges = z
  .object({
    repository: optionalLink,
    host: shortNote,
    keeperId: personId.nullable(),
    backupKeeperId: personId.nullable(),
    domainExpiresAt: z.string().datetime('Bạn chọn ngày giúp tụi mình nhé.').nullable(),
    backupNote: shortNote,
    setupGuideUrl: optionalLink,
  })
  .partial()
type Operations = z.output<typeof operationsChanges>

const logBody = z.object({ body: z.string().trim().min(1, 'Bạn viết vài chữ rồi bấm Ghi lại nhé.').max(500, 'Mỗi dòng dài tối đa 500 ký tự, bạn viết ngắn lại giúp nhé.') })

const fieldError = (field: string, message: string) => new z.ZodError([{ code: 'custom', path: [field], message, input: undefined }])

// ─── ĐỌC ─────────────────────────────────────────────────────────────────────

const LOGS_SHOWN = 50

const milestonesQuery = { orderBy: [{ date: 'asc' }, { id: 'asc' }], select: { id: true, title: true, date: true, doneAt: true } } satisfies Prisma.Project$milestonesArgs
const logsQuery = {
  orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
  take: LOGS_SHOWN,
  select: { id: true, body: true, createdAt: true, author: { select: { fullName: true, avatarUrl: true } } },
} satisfies Prisma.Project$logsArgs

/** Đang làm dự án: chưa rời nhóm và còn trong CLB. */
const working = { leftAt: null, user: { memberStatus: { in: ['ACTIVE', 'PAUSED'] } } } satisfies Prisma.ProjectMemberWhereInput

const isWorking = async (user: AuthUser, projectId: string) => (await db.projectMember.count({ where: { projectId, userId: user.id, ...working } })) > 0

/** Tab Nội bộ ở quản trị. Phạm vi ban đã chặn ở route. */
export async function getProjectInternal(user: AuthUser, id: string) {
  const project = await db.project.findUniqueOrThrow({
    where: { id },
    select: {
      id: true, slug: true, title: true, summary: true, description: true, stage: true, status: true, projectUrl: true, internal: true,
      milestones: milestonesQuery,
      logs: logsQuery,
      members: {
        orderBy: [{ leftAt: { sort: 'asc', nulls: 'first' } }, { isMentor: 'desc' }, { since: { sort: 'asc', nulls: 'last' } }, { createdAt: 'asc' }, { userId: 'asc' }],
        select: { userId: true, part: true, doneItems: true, isMentor: true, since: true, leftAt: true, user: { select: { fullName: true, avatarUrl: true, memberStatus: true } } },
      },
    },
  })
  const { internal, members, summary, description, ...rest } = project
  const saved = (internal ?? {}) as Operations
  const keeperIds = [saved.keeperId, saved.backupKeeperId].filter((value) => value != null)
  const keepers = await db.user.findMany({ where: { id: { in: keeperIds } }, select: { id: true, fullName: true, cohort: true } })
  const keeper = (userId: string | null | undefined) => keepers.find((person) => person.id === userId) ?? null
  // Đồng ý chung hoặc đồng ý riêng cho dự án này, đúng như trang công khai hỏi.
  const people = await projectPeople([id])
  const agreed = await consentedSubjects('PUBLIC_NAME', members.map((member) => member.userId), { targetType: 'PROJECT', targetId: id })
  const web = (userId: string) => webState(people.some((person) => person.userId === userId && person.showsName), agreed.has(userId))
  return {
    ...rest,
    summary: summary || description,
    members: members.map(({ user: person, ...member }) => ({ ...member, fullName: person.fullName, avatarUrl: person.avatarUrl, isAlumnus: person.memberStatus === 'ALUMNI', web: member.leftAt ? null : web(member.userId) })),
    operations: {
      repository: saved.repository ?? null,
      host: saved.host ?? null,
      keeper: keeper(saved.keeperId),
      backupKeeper: keeper(saved.backupKeeperId),
      domainExpiresAt: saved.domainExpiresAt ?? null,
      backupNote: saved.backupNote ?? null,
      setupGuideUrl: saved.setupGuideUrl ?? null,
    },
    canLog: hasRole(user, 'BOARD') || (await isWorking(user, id)),
  }
}

/** Dự án mình đang làm, bản rút gọn ở khu thành viên. Người không liên quan nhận 404 như không có dự án. */
export async function getMyProject(user: AuthUser, id: string) {
  const project = await db.project.findFirst({
    where: { id, status: { not: 'ARCHIVED' } },
    select: {
      id: true, slug: true, title: true, status: true, departmentId: true,
      milestones: milestonesQuery,
      logs: logsQuery,
      members: { where: working, orderBy: [{ isMentor: 'asc' }, { since: { sort: 'asc', nulls: 'last' } }, { userId: 'asc' }], select: { userId: true, part: true, isMentor: true, user: { select: { fullName: true } } } },
    },
  })
  const me = project?.members.find((member) => member.userId === user.id)
  if (!project || (!me && !canAccessDepartment(user, project.departmentId))) throw notFound('Tụi mình không tìm thấy dự án này.')
  const { departmentId: _departmentId, members, ...rest } = project
  return {
    ...rest,
    me: me ? { fullName: me.user.fullName, part: me.part, isMentor: me.isMentor } : null,
    members: members.map(({ user: person, ...member }) => ({ ...member, fullName: person.fullName })),
    canLog: !!me || hasRole(user, 'BOARD'),
  }
}

// ─── GHI ─────────────────────────────────────────────────────────────────────

type Action = 'PROJECT_UPDATE_MEMBERS' | 'PROJECT_UPDATE_OPERATIONS'
const log = (request: FastifyRequest, tx: Prisma.TransactionClient, action: Action, projectId: string, metadata: Record<string, unknown>) =>
  audit(request, { action: AUDIT_ACTIONS[action], targetType: 'PROJECT', targetId: projectId, category: AuditCategory.BUSINESS, result: AuditResult.SUCCESS, metadata }, tx)

/** Dự án đã cất thì phần Nội bộ chỉ còn để xem lại. */
async function assertOpen(projectId: string) {
  const open = await db.project.count({ where: { id: projectId, status: { not: 'ARCHIVED' } } })
  if (!open) throw conflict('Dự án này đã được cất nên không sửa được nữa.')
}

export async function addMilestone(projectId: string, rawBody: unknown) {
  const { title, date } = milestoneBody.parse(rawBody)
  await assertOpen(projectId)
  return db.projectMilestone.create({ data: { projectId, title, date }, select: milestonesQuery.select })
}

export async function updateMilestone(projectId: string, id: string, rawBody: unknown, now = new Date()) {
  const { title, date, done } = milestoneChanges.parse(rawBody)
  await assertOpen(projectId)
  const milestone = await db.projectMilestone.findFirst({ where: { id, projectId }, select: { doneAt: true } })
  if (!milestone) throw notFound('Tụi mình không tìm thấy mốc này.')
  return db.projectMilestone.update({
    where: { id },
    data: { ...(title === undefined ? {} : { title }), ...(date === undefined ? {} : { date }), ...(done === undefined ? {} : { doneAt: done ? (milestone.doneAt ?? now) : null }) },
    select: milestonesQuery.select,
  })
}

export async function addProjectMember(request: FastifyRequest, projectId: string) {
  const { userId, part = null, isMentor = false, since = null } = memberBody.parse(request.body)
  await assertOpen(projectId)
  const [account, existing] = await Promise.all([
    db.user.count({ where: { id: userId, status: 'ACTIVE' } }),
    db.projectMember.findUnique({ where: { projectId_userId: { projectId, userId } }, select: { leftAt: true } }),
  ])
  if (!account) throw fieldError('userId', 'Tài khoản của bạn này chưa dùng được. Bạn chọn bạn khác giúp nhé.')
  if (existing) {
    throw conflict(existing.leftAt ? 'Bạn này từng ở nhóm. Bạn bấm vào tên bạn ấy trong danh sách rồi tắt "Đã rời nhóm" nhé.' : 'Bạn này đã có trong nhóm rồi.', { field: 'userId' })
  }
  await db.$transaction(async (tx) => {
    await tx.projectMember.create({ data: { projectId, userId, part, isMentor, since } })
    await log(request, tx, 'PROJECT_UPDATE_MEMBERS', projectId, { userId, change: 'ADD' })
  })
  return { ok: true }
}

export async function updateProjectMember(request: FastifyRequest, projectId: string, userId: string) {
  const { part, isMentor, since, doneItems, leftAt } = memberChanges.parse(request.body)
  await assertOpen(projectId)
  const member = await db.projectMember.findUnique({ where: { projectId_userId: { projectId, userId } }, select: { since: true, leftAt: true } })
  if (!member) throw notFound('Tụi mình không tìm thấy bạn này trong nhóm.')
  const [from, to] = [since === undefined ? member.since : since, leftAt === undefined ? member.leftAt : leftAt]
  if (from && to && to < from) throw fieldError('leftAt', 'Lúc rời nhóm phải sau lúc vào nhóm. Bạn xem lại giúp nhé.')
  await db.$transaction(async (tx) => {
    await tx.projectMember.update({
      where: { projectId_userId: { projectId, userId } },
      data: {
        ...(part === undefined ? {} : { part }),
        ...(isMentor === undefined ? {} : { isMentor }),
        ...(since === undefined ? {} : { since }),
        ...(doneItems === undefined ? {} : { doneItems }),
        ...(leftAt === undefined ? {} : { leftAt }),
      },
    })
    const change = leftAt === undefined || !leftAt === !member.leftAt ? 'UPDATE' : leftAt ? 'LEAVE' : 'RETURN'
    await log(request, tx, 'PROJECT_UPDATE_MEMBERS', projectId, { userId, change })
  })
  return { ok: true }
}

/** Thông tin vận hành: gửi trường nào thì đổi trường đó. */
export async function updateOperations(request: FastifyRequest, projectId: string) {
  const changes = operationsChanges.parse(request.body)
  await assertOpen(projectId)
  const { internal } = await db.project.findUniqueOrThrow({ where: { id: projectId }, select: { internal: true } })
  const saved = (internal ?? {}) as Operations
  const next: Operations = { ...saved, ...changes }
  if (next.backupKeeperId && next.backupKeeperId === next.keeperId) throw fieldError('backupKeeperId', 'Người thay phải là một bạn khác nhé.')
  // Người đang giữ mà tài khoản đã ngừng thì vẫn lưu lại được các ô khác.
  const chosen = [...new Set([changes.keeperId, changes.backupKeeperId].filter((value) => value != null && value !== saved.keeperId && value !== saved.backupKeeperId))] as string[]
  if ((await db.user.count({ where: { id: { in: chosen }, status: 'ACTIVE' } })) !== chosen.length) {
    throw fieldError(changes.keeperId ? 'keeperId' : 'backupKeeperId', 'Tài khoản của bạn này chưa dùng được. Bạn chọn bạn khác giúp nhé.')
  }
  await db.$transaction(async (tx) => {
    // Ghép ngay trong câu ghi để hai người sửa hai ô khác nhau không xóa mất của nhau, và không đổi updatedAt của người đang soạn web.
    await tx.$executeRaw`UPDATE projects SET internal = coalesce(internal, '{}'::jsonb) || ${JSON.stringify(changes)}::jsonb WHERE id = ${projectId}`
    await log(request, tx, 'PROJECT_UPDATE_OPERATIONS', projectId, { fields: Object.keys(changes) })
  })
  return { ok: true }
}

/** Mỗi tuần một dòng. */
export async function addProjectLog(user: AuthUser, projectId: string, rawBody: unknown) {
  const { body } = logBody.parse(rawBody)
  // Kiểm quyền xem trước: người ngoài nhận 404, trưởng ban xem được mà không ở trong nhóm thì 403.
  const { canLog } = await getMyProject(user, projectId)
  if (!canLog) throw forbidden('Nhật ký do các bạn đang làm dự án ghi.')
  return db.projectLog.create({ data: { projectId, authorId: user.id, body }, select: logsQuery.select })
}
