import { z } from 'zod'

import { db } from '../../db/client.js'
import type { Prisma } from '../../db/generated/client.js'
import { conflict, forbidden, notFound } from '../../lib/errors.js'
import { effectiveRoleWindow } from '../accounts/privileged.js'
import { grantRoleInTx, SEAT_LABEL } from '../accounts/roles.js'
import { AUDIT_ACTIONS, audit, AuditCategory, type AuditRequestLike, AuditResult } from '../audit/service.js'
import type { AuthUser } from '../auth/rbac.js'
import { webConsents } from '../privacy/consents.service.js'
import { notify } from '../notices/notify.js'

// Việc, vai và đồ chung một bạn đang giữ, và việc giao lại cho người khác trước khi bạn ấy ra trường hoặc rời CLB.

type Tx = Prisma.TransactionClient
export type HandoverActor = AuditRequestLike & { user: AuthUser | null }
/** Mỗi việc đang giữ (`key` của `heldThings`) giao cho ai. */
export type Receivers = Record<string, string>

const openTasks = (userId: string) => ({ assigneeId: userId, doneAt: null, archivedAt: null }) satisfies Prisma.DepartmentTaskWhereInput
const ledEvents = (userId: string, now: Date) =>
  ({ userId, isLead: true, event: { status: { in: ['DRAFT', 'PUBLISHED'] }, endAt: { gt: now } } }) satisfies Prisma.EventOrganizerWhereInput
const keptContacts = (userId: string) => ({ keeperId: userId, mergedIntoId: null }) satisfies Prisma.ContactWhereInput

/** Vai, việc chưa xong, buổi sắp tới đang phụ trách, đồ chung và mối liên hệ, mỗi thứ một dòng để chọn người nhận. */
async function heldThings(client: Tx, userId: string, now: Date) {
  const [roles, assets, tasks, events, contacts] = await Promise.all([
    client.userRole.findMany({
      // Vai trưởng của ban đã lưu trữ thì không giao cho ai được nữa, chỉ thôi vai.
      where: { userId, status: { in: ['PENDING', 'ACTIVE'] }, ...effectiveRoleWindow(now), NOT: { role: 'DEPARTMENT_MANAGER', department: { status: 'ARCHIVED' } } },
      orderBy: [{ startsAt: 'asc' }, { id: 'asc' }],
      select: { id: true, role: true, position: true, departmentId: true, department: { select: { name: true } } },
    }),
    client.sharedAsset.findMany({ where: { holderId: userId, archivedAt: null }, orderBy: [{ name: 'asc' }, { id: 'asc' }], select: { id: true, name: true, backupId: true } }),
    client.departmentTask.count({ where: openTasks(userId) }),
    client.eventOrganizer.count({ where: ledEvents(userId, now) }),
    client.contact.count({ where: keptContacts(userId) }),
  ])
  const roleLabel = ({ role, position, department }: (typeof roles)[number]) =>
    role === 'DEPARTMENT_MANAGER' ? `Trưởng ban ${(department?.name ?? '').replace(/^ban /i, '')}` : role === 'TECH_ADMIN' ? 'Quyền kỹ thuật' : position && position !== 'DEPARTMENT_HEAD' ? SEAT_LABEL[position] : 'Ban Chủ nhiệm'
  return [
    ...roles.map((row) => ({ key: `role:${row.id}`, kind: 'ROLE' as const, label: roleLabel(row), row })),
    ...(tasks > 0 ? [{ key: 'tasks', kind: 'TASKS' as const, label: `${tasks} việc chưa xong` }] : []),
    ...(events > 0 ? [{ key: 'events', kind: 'EVENTS' as const, label: `Phụ trách ${events} buổi sắp tới` }] : []),
    ...assets.map((asset) => ({ key: `asset:${asset.id}`, kind: 'ASSET' as const, label: asset.name, asset })),
    ...(contacts > 0 ? [{ key: 'contacts', kind: 'CONTACTS' as const, label: `${contacts} người` }] : []),
  ]
}

/** Người nhận việc phải đang sinh hoạt và đăng nhập được. */
const receiverWhere = { status: 'ACTIVE', memberStatus: 'ACTIVE' } satisfies Prisma.UserWhereInput

/** Dữ liệu cho hộp Ra trường, Rời CLB: đang giữ gì, giao được cho ai, có đang hiện trên web không. */
export async function getHandover(id: string, now = new Date()) {
  if ((await db.user.count({ where: { id } })) === 0) throw notFound()
  const [items, people, web] = await Promise.all([
    heldThings(db, id, now),
    db.user.findMany({
      where: { ...receiverWhere, id: { not: id } },
      orderBy: [{ fullName: 'asc' }, { id: 'asc' }],
      take: 500,
      select: { id: true, fullName: true, avatarUrl: true, roles: { where: { role: { in: ['BOARD', 'TECH_ADMIN'] }, status: { in: ['PENDING', 'ACTIVE'] }, ...effectiveRoleWindow(now) }, select: { role: true } } },
    }),
    webConsents(id),
  ])
  return {
    items: items.map((item) => ({ key: item.key, kind: item.kind, label: item.label, role: item.kind === 'ROLE' ? item.row.role : null })),
    // Một bạn không giữ cùng lúc Ban Chủ nhiệm và quyền kỹ thuật, nên web cần biết để lọc người nhận.
    people: people.map(({ roles, ...person }) => ({ ...person, privilegedRole: roles[0]?.role ?? null })),
    onWeb: web.name,
  }
}

/** Giao hết mọi thứ đang giữ, còn thiếu người nhận ở đâu thì báo đúng dòng đó. Trả số dòng đã giao để ghi nhật ký. */
export async function handOver(tx: Tx, actor: HandoverActor, userId: string, to: Receivers, options: { enforcePrivilegedMinimum: boolean }, now: Date) {
  const held = await heldThings(tx, userId, now)
  const ready = await tx.user.findMany({ where: { ...receiverWhere, id: { in: Object.values(to), not: userId } }, select: { id: true } })
  const issues = held.flatMap(({ key }) => {
    if (ready.some(({ id }) => id === to[key])) return []
    const message = to[key] ? 'Bạn này không còn nhận việc được, bạn chọn người khác giúp nhé.' : 'Bạn chọn người nhận giúp nhé.'
    return [{ code: 'custom' as const, path: ['handover', key], message, input: undefined }]
  })
  if (issues.length > 0) throw new z.ZodError(issues)

  for (const item of held) {
    const receiver = to[item.key]!
    if (item.kind === 'ROLE') await handOverRole(tx, actor, item.row, receiver, options, now)
    if (item.kind === 'ASSET') {
      // Người giữ mới đang là người dự phòng thì chỗ dự phòng trống ra.
      await tx.sharedAsset.update({ where: { id: item.asset.id }, data: { holderId: receiver, ...(item.asset.backupId === receiver ? { backupId: null } : {}) } })
    }
    if (item.kind === 'CONTACTS') await tx.contact.updateMany({ where: keptContacts(userId), data: { keeperId: receiver } })
    if (item.kind === 'TASKS') {
      const tasks = await tx.departmentTask.updateManyAndReturn({ where: openTasks(userId), data: { assigneeId: receiver }, select: { id: true } })
      for (const { id } of tasks) await notify(tx, { type: 'TASK_ASSIGNED', refId: id, userIds: [receiver] })
    }
    if (item.kind === 'EVENTS') {
      const rows = await tx.eventOrganizer.findMany({ where: ledEvents(userId, now), select: { eventId: true, label: true } })
      for (const { eventId, label } of rows) {
        await tx.eventOrganizer.delete({ where: { eventId_userId: { eventId, userId } } })
        await tx.eventOrganizer.upsert({ where: { eventId_userId: { eventId, userId: receiver } }, update: { isLead: true }, create: { eventId, userId: receiver, label, isLead: true } })
      }
    }
  }
  // Không còn kèm ai, không còn là người dự phòng của món nào.
  await tx.user.updateMany({ where: { mentorId: userId }, data: { mentorId: null } })
  await tx.sharedAsset.updateMany({ where: { backupId: userId }, data: { backupId: null } })
  // Phần của nhiệm kỳ sau đã nhận nhưng chưa tới ngày: mở lại để Ban Chủ nhiệm chọn người khác.
  await tx.handoverItem.updateMany({
    where: { toUserId: userId, kind: { in: ['ROLE', 'TASK'] }, acceptedAt: { not: null }, userRoleId: null, roleDecisionId: null, handover: { status: 'SCHEDULED' } },
    data: { acceptedAt: null },
  })
  return held.length
}

type HeldRole = Extract<Awaited<ReturnType<typeof heldThings>>[number], { kind: 'ROLE' }>['row']

const HANDOVER_REASON = 'Nhận lại từ người ra trường hoặc rời CLB'

/**
 * Giao một vai: người nhận đã có sẵn vai đó thì thôi, đã ở trong Ban Chủ nhiệm thì chuyển sang ghế được giao. Trưởng ban
 * và Ban Chủ nhiệm đổi người ngay; quyền kỹ thuật tạo yêu cầu chờ người thứ hai duyệt như khi giao ở Phân quyền.
 */
async function handOverRole(tx: Tx, actor: HandoverActor, row: HeldRole, receiver: string, options: { enforcePrivilegedMinimum: boolean }, now: Date) {
  const has = await tx.userRole.findFirst({ where: { userId: receiver, role: row.role, departmentId: row.departmentId, status: { in: ['PENDING', 'ACTIVE'] }, ...effectiveRoleWindow(now) }, select: { id: true, position: true } })
  if (has) {
    if (row.role !== 'BOARD' || !row.position || has.position === row.position) return
    // RP-05: không ai tự nhận ghế cho mình.
    if (actor.user?.id === receiver) throw forbidden('Không ai tự đổi vai của chính mình được. Bạn nhờ một bạn khác trong Ban Chủ nhiệm giúp nhé.')
    await tx.userRole.update({ where: { id: has.id }, data: { position: row.position } })
    await audit(
      actor,
      {
        action: AUDIT_ACTIONS.ROLE_GRANT,
        targetType: 'USER',
        targetId: receiver,
        category: AuditCategory.SECURITY,
        result: AuditResult.SUCCESS,
        reason: HANDOVER_REASON,
        metadata: { role: row.role, position: row.position, fromPosition: has.position, userRoleId: has.id },
      },
      tx,
    )
    return
  }
  const setting = await tx.siteSetting.findFirst({ select: { termEndsAt: true } })
  const termEndsAt = setting?.termEndsAt && setting.termEndsAt > now ? setting.termEndsAt.toISOString() : null
  if (!termEndsAt && row.role !== 'DEPARTMENT_MANAGER') throw conflict('Nhiệm kỳ hiện tại đã hết nên chưa giao vai này được. Bạn cập nhật ngày hết nhiệm kỳ ở Website, mục Thiết lập trước nhé.')
  await grantRoleInTx(
    tx,
    actor,
    receiver,
    {
      role: row.role,
      departmentId: row.departmentId,
      position: row.position === 'DEPARTMENT_HEAD' ? null : row.position,
      expiresAt: termEndsAt,
      reason: HANDOVER_REASON,
      ...(row.role === 'TECH_ADMIN' ? {} : { replaceRoleId: row.id }),
    },
    { ...options, now },
  )
}
