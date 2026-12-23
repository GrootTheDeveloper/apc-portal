import type { FastifyRequest } from 'fastify'
import { z } from 'zod'

import { db } from '../../db/client.js'
import type { Prisma } from '../../db/generated/client.js'
import { forbidden, notFound } from '../../lib/errors.js'
import { activeRoleWhere } from '../accounts/privileged.js'
import { AUDIT_ACTIONS, audit, AuditCategory, AuditResult } from '../audit/service.js'
import { type AuthUser, canAccessDepartment, currentUser, hasRole } from '../auth/rbac.js'
import { directoryVisibleWhere, newMemberSince, normalizeStringList } from '../portal/directory.js'

const querySchema = z.object({ departmentId: z.string().trim().min(1).max(64).optional() })
const createSchema = z.object({
  departmentId: z.string().trim().min(1).max(64),
  title: z.string().trim().min(1, 'Bạn đặt tên cho việc này nhé.').max(200, 'Tên việc tối đa 200 ký tự.'),
  dueAt: z.iso.datetime().nullish(),
})
const doneSchema = z.object({ done: z.boolean() })

const TASK_LIMIT = 30
const NOT_FOUND = 'Tụi mình không tìm thấy ban này, hoặc bạn chưa xem được ban này.'
const NO_TASK = 'Tụi mình không tìm thấy việc này. Bạn tải lại trang rồi thử lại nhé.'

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

const memberSelect = { id: true, fullName: true, avatarUrl: true, cohort: true, skills: true, joinedAt: true } satisfies Prisma.UserSelect

const isManager = (user: AuthUser, departmentId: string) => canAccessDepartment(user, departmentId)

export async function getDepartmentView(request: FastifyRequest, rawQuery: unknown) {
  const user = currentUser(request)
  const query = querySchema.parse(rawQuery ?? {})
  const departments = await viewableDepartments(user)

  const wantedId = query.departmentId ?? (departments.find((d) => d.id === user.departmentId) ?? departments[0])?.id
  if (!wantedId) return { department: null, departments }
  if (!departments.some((d) => d.id === wantedId)) throw notFound(NOT_FOUND)

  const now = new Date()
  const [department, leaders, members, tasks, nextMeeting] = await Promise.all([
    db.department.findUniqueOrThrow({
      where: { id: wantedId },
      // Người xem tới được đây đều trong ban hoặc quản ban, nên thấy link nhóm Zalo.
      select: { id: true, name: true, code: true, description: true, jobDescriptionUrl: true, zaloGroupUrl: true },
    }),
    db.userRole.findMany({
      where: { role: 'DEPARTMENT_MANAGER', departmentId: wantedId, user: directoryVisibleWhere, ...activeRoleWhere(now) },
      select: { user: { select: memberSelect } },
      orderBy: [{ startsAt: 'asc' }, { id: 'asc' }],
    }),
    db.user.findMany({
      where: { ...directoryVisibleWhere, departmentId: wantedId },
      select: memberSelect,
      orderBy: [{ fullName: 'asc' }, { id: 'asc' }],
    }),
    db.departmentTask.findMany({
      where: { departmentId: wantedId, archivedAt: null },
      select: { id: true, title: true, dueAt: true, doneAt: true },
      // Việc chưa xong lên trước, hạn gần nhất trước, không hạn xuống cuối
      orderBy: [{ doneAt: { sort: 'asc', nulls: 'first' } }, { dueAt: { sort: 'asc', nulls: 'last' } }, { createdAt: 'asc' }],
      take: TASK_LIMIT,
    }),
    db.event.findFirst({
      where: { departmentId: wantedId, audience: 'DEPARTMENT', status: 'PUBLISHED', postponedAt: null, endAt: { gte: now } },
      select: { id: true, title: true, summary: true, startAt: true, endAt: true, location: true },
      orderBy: [{ startAt: 'asc' }, { id: 'asc' }],
    }),
  ])

  // Trưởng ban đứng đầu, kể cả khi đang sinh hoạt ở ban khác.
  const leaderIds = new Set(leaders.map(({ user: leader }) => leader.id))
  const people = [...new Map(leaders.map(({ user: leader }) => [leader.id, leader])).values(), ...members.filter((member) => !leaderIds.has(member.id))]
  return {
    department,
    departments,
    members: people.map(({ skills, joinedAt, ...member }) => ({
      ...member,
      skill: normalizeStringList(skills)[0] ?? null,
      isLeader: leaderIds.has(member.id),
      newSince: newMemberSince(joinedAt, now),
    })),
    tasks,
    nextMeeting,
    canManage: isManager(user, wantedId),
  }
}

/** Ban ngoài tầm xem là 404; trong tầm xem mà không quản lý là 403. */
async function assertCanManage(user: AuthUser, departmentId: string, missing = NOT_FOUND) {
  const viewable = await viewableDepartments(user)
  if (!viewable.some((d) => d.id === departmentId)) throw notFound(missing)
  if (!isManager(user, departmentId)) throw forbidden('Việc của ban do trưởng ban và Ban Chủ nhiệm sửa. Bạn cần đổi gì thì nhắn các bạn ấy nhé.')
}

async function loadTask(user: AuthUser, id: string) {
  const task = await db.departmentTask.findUnique({ where: { id } })
  // Việc của một buổi không có departmentId, xử lý ở phần sự kiện.
  if (!task || task.archivedAt || !task.departmentId) throw notFound(NO_TASK)
  await assertCanManage(user, task.departmentId, NO_TASK)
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

/** Người được giao tự đánh dấu việc của mình, kể cả việc của sự kiện; còn lại thì cần quyền quản lý ban. */
export async function setTaskDone(request: FastifyRequest, id: string, rawInput: unknown) {
  const user = currentUser(request)
  const { done } = doneSchema.parse(rawInput)
  const mine = await db.departmentTask.findFirst({ where: { id, assigneeId: user.id, archivedAt: null, auto: null } })
  const existing = mine ?? (await loadTask(user, id))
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
