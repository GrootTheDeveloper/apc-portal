import type { FastifyRequest } from 'fastify'
import { z } from 'zod'

import { db } from '../../db/client.js'
import type { Prisma } from '../../db/generated/client.js'
import { forbidden, notFound } from '../../lib/errors.js'
import { activeRoleWhere } from '../accounts/privileged.js'
import { AUDIT_ACTIONS, audit, AuditCategory, AuditResult } from '../audit/service.js'
import { type AuthUser, canAccessDepartment, currentUser, hasRole } from '../auth/rbac.js'

const querySchema = z.object({ departmentId: z.string().trim().min(1).max(64).optional() })
const createSchema = z.object({
  departmentId: z.string().trim().min(1).max(64),
  title: z.string().trim().min(1, 'Nhập tên việc.').max(200, 'Tên việc tối đa 200 ký tự.'),
  dueAt: z.iso.datetime().nullish(),
})
const doneSchema = z.object({ done: z.boolean() })

const TASK_LIMIT = 30
const NOT_FOUND = 'Không tìm thấy ban hoặc bạn không được xem ban này.'

/** Ban người dùng được xem: ban của mình cộng ban trong phạm vi quản lý (BOARD: mọi ban đang hoạt động). */
async function viewableDepartments(user: AuthUser) {
  const where: Prisma.DepartmentWhereInput = { status: 'ACTIVE' }
  if (!hasRole(user, 'BOARD')) {
    const managed = user.roles.flatMap((g) => (g.role === 'DEPARTMENT_MANAGER' && g.departmentId ? [g.departmentId] : []))
    const ids = [...managed, ...(user.departmentId ? [user.departmentId] : [])]
    where.id = { in: ids }
  }
  return db.department.findMany({
    where,
    select: { id: true, name: true, code: true },
    orderBy: [{ order: 'asc' }, { name: 'asc' }],
  })
}

const isManager = (user: AuthUser, departmentId: string) => canAccessDepartment(user, departmentId)

export async function getDepartmentView(request: FastifyRequest, rawQuery: unknown) {
  const user = currentUser(request)
  const query = querySchema.parse(rawQuery ?? {})
  const departments = await viewableDepartments(user)

  const wantedId = query.departmentId ?? (departments.find((d) => d.id === user.departmentId) ?? departments[0])?.id
  if (!wantedId) return { department: null, departments }
  if (!departments.some((d) => d.id === wantedId)) throw notFound(NOT_FOUND)

  const now = new Date()
  const memberWhere: Prisma.UserWhereInput = { departmentId: wantedId, memberStatus: 'ACTIVE', status: { not: 'INACTIVE' } }
  // Xem được sự kiện nội bộ ban khi thuộc ban đó hoặc quản lý ban đó; PUBLIC/CLUB thì ai cũng thấy.
  const seesInternal = user.departmentId === wantedId || canAccessDepartment(user, wantedId)
  const eventWhere: Prisma.EventWhereInput = {
    departmentId: wantedId,
    status: { in: ['PUBLISHED', 'CANCELLED', 'ENDED'] },
    ...(seesInternal ? {} : { audience: { in: ['PUBLIC', 'CLUB'] } }),
  }
  const eventSelect = { id: true, title: true, status: true, startAt: true, endAt: true, location: true } satisfies Prisma.EventSelect

  const [department, leaders, memberTotal, members, tasks, upcoming, past] = await Promise.all([
    db.department.findUniqueOrThrow({ where: { id: wantedId }, select: { id: true, name: true, code: true, description: true } }),
    db.userRole.findMany({
      where: { role: 'DEPARTMENT_MANAGER', departmentId: wantedId, ...activeRoleWhere(now) },
      select: { expiresAt: true, user: { select: { id: true, fullName: true, avatarUrl: true } } },
      orderBy: { startsAt: 'asc' },
    }),
    db.user.count({ where: memberWhere }),
    db.user.findMany({
      // Trưởng ban đã có khối riêng.
      where: { ...memberWhere, NOT: { roles: { some: { role: 'DEPARTMENT_MANAGER', departmentId: wantedId, ...activeRoleWhere(now) } } } },
      select: { id: true, fullName: true, avatarUrl: true, skills: true },
      orderBy: [{ fullName: 'asc' }, { id: 'asc' }],
      take: 3,
    }),
    db.departmentTask.findMany({
      where: { departmentId: wantedId, archivedAt: null },
      select: { id: true, title: true, dueAt: true, doneAt: true },
      // Việc chưa xong lên trước, hạn gần nhất trước, không hạn xuống cuối
      orderBy: [{ doneAt: { sort: 'asc', nulls: 'first' } }, { dueAt: { sort: 'asc', nulls: 'last' } }, { createdAt: 'asc' }],
      take: TASK_LIMIT,
    }),
    db.event.findMany({ where: { ...eventWhere, endAt: { gte: now } }, select: eventSelect, orderBy: { startAt: 'asc' }, take: 5 }),
    db.event.findMany({ where: { ...eventWhere, endAt: { lt: now } }, select: eventSelect, orderBy: { startAt: 'desc' }, take: 5 }),
  ])

  return {
    department,
    departments,
    leaders: leaders.map((l) => ({ ...l.user, expiresAt: l.expiresAt })),
    members: {
      total: memberTotal,
      items: members.map((m) => ({ id: m.id, fullName: m.fullName, avatarUrl: m.avatarUrl, skill: firstSkill(m.skills) })),
    },
    tasks,
    events: [...upcoming, ...past].slice(0, 5),
    canManage: isManager(user, wantedId),
  }
}

function firstSkill(value: unknown): string | null {
  const list = Array.isArray(value) ? value : typeof value === 'string' ? value.split(',') : []
  const first = list.find((x): x is string => typeof x === 'string' && x.trim() !== '')
  return first?.trim() ?? null
}

/** Ban ngoài tầm xem là 404; trong tầm xem mà không quản lý là 403. */
async function assertCanManage(user: AuthUser, departmentId: string) {
  const viewable = await viewableDepartments(user)
  if (!viewable.some((d) => d.id === departmentId)) throw notFound(NOT_FOUND)
  if (!isManager(user, departmentId)) throw forbidden('Chỉ quản lý ban hoặc Ban điều hành được sửa việc của ban.')
}

async function loadTask(user: AuthUser, id: string) {
  const task = await db.departmentTask.findUnique({ where: { id } })
  if (!task || task.archivedAt) throw notFound('Không tìm thấy việc của ban.')
  await assertCanManage(user, task.departmentId)
  return task
}

const taskSelect = { id: true, title: true, dueAt: true, doneAt: true } satisfies Prisma.DepartmentTaskSelect

export async function createTask(request: FastifyRequest, rawInput: unknown) {
  const user = currentUser(request)
  const input = createSchema.parse(rawInput)
  await assertCanManage(user, input.departmentId)
  return db.$transaction(async (tx) => {
    const task = await tx.departmentTask.create({
      data: { departmentId: input.departmentId, title: input.title, dueAt: input.dueAt ? new Date(input.dueAt) : null, createdById: user.id },
      select: taskSelect,
    })
    await audit(request, { action: AUDIT_ACTIONS.DEPARTMENT_TASK_CREATE, targetType: 'DEPARTMENT_TASK', targetId: task.id, category: AuditCategory.BUSINESS, result: AuditResult.SUCCESS, metadata: { departmentId: input.departmentId } }, tx)
    return task
  })
}

export async function setTaskDone(request: FastifyRequest, id: string, rawInput: unknown) {
  const user = currentUser(request)
  const { done } = doneSchema.parse(rawInput)
  const existing = await loadTask(user, id)
  return db.$transaction(async (tx) => {
    const task = await tx.departmentTask.update({ where: { id }, data: { doneAt: done ? new Date() : null }, select: taskSelect })
    await audit(request, { action: AUDIT_ACTIONS.DEPARTMENT_TASK_DONE, targetType: 'DEPARTMENT_TASK', targetId: id, category: AuditCategory.BUSINESS, result: AuditResult.SUCCESS, metadata: { departmentId: existing.departmentId, done } }, tx)
    return task
  })
}

export async function archiveTask(request: FastifyRequest, id: string) {
  const user = currentUser(request)
  const existing = await loadTask(user, id)
  return db.$transaction(async (tx) => {
    await tx.departmentTask.update({ where: { id }, data: { archivedAt: new Date() } })
    await audit(request, { action: AUDIT_ACTIONS.DEPARTMENT_TASK_ARCHIVE, targetType: 'DEPARTMENT_TASK', targetId: id, category: AuditCategory.BUSINESS, result: AuditResult.SUCCESS, metadata: { departmentId: existing.departmentId } }, tx)
    return { ok: true }
  })
}
