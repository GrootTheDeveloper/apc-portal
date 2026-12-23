import { db } from '../../db/client.js'
import type { Prisma } from '../../db/generated/client.js'
import { termYearRange } from '../../lib/clubYear.js'
import { effectiveRoleWindow, lockPrivilegedRoles } from '../accounts/privileged.js'
import { hasTwoFactorEnrolled } from '../accounts/roles.js'
import { AUDIT_ACTIONS, audit, AuditCategory, AuditResult } from '../audit/service.js'

// Đổi vai của một lần bàn giao: chỉ khi đã tới ngày VÀ người mới đã bấm "Đã nhận". Vai cũ tắt sau cùng, khi vai mới đã dùng
// được (Ban Chủ nhiệm: đã bật bảo mật 2 bước; quyền kỹ thuật: người kỹ thuật khác đã duyệt). Chạy lại bao nhiêu lần cũng
// chỉ làm phần còn thiếu, nhờ `userRoleId` và `roleDecisionId` ghi lại vai đã tạo.

type Tx = Prisma.TransactionClient
const SERVICE = { service: 'handover' }
const LIVE = ['PENDING', 'ACTIVE'] as const

const itemSelect = {
  id: true,
  role: true,
  position: true,
  departmentId: true,
  fromUserId: true,
  toUserId: true,
  acceptedAt: true,
  userRoleId: true,
  roleDecisionId: true,
} satisfies Prisma.HandoverItemSelect
type Item = Prisma.HandoverItemGetPayload<{ select: typeof itemSelect }>

const reasonOf = (year: number) => `Bàn giao nhiệm kỳ ${year}-${year + 1}`

/** Người lên lịch là người giao vai; lấy từ nhật ký để không phải lưu thêm cột. */
async function schedulerOf(tx: Tx, year: number) {
  const log = await tx.auditLog.findFirst({
    where: { action: AUDIT_ACTIONS.HANDOVER_SCHEDULE, targetType: 'CLUB_YEAR', targetId: String(year), actorId: { not: null } },
    select: { actorId: true },
    orderBy: { createdAt: 'desc' },
  })
  return log?.actorId ?? null
}

type Context = { year: number; until: Date; now: Date; scheduler: string | null }

const roleAudit = (action: 'ROLE_GRANT' | 'ROLE_EXTEND', userId: string, { year }: Context, metadata: Record<string, unknown>) =>
  ({ action: AUDIT_ACTIONS[action], targetType: 'USER', targetId: userId, category: AuditCategory.SECURITY, result: AuditResult.SUCCESS, reason: reasonOf(year), metadata })

/** Vai người nhận đang giữ đúng chỗ này: làm tiếp nhiệm kỳ mới thì kéo dài, không tạo vai thứ hai. */
const currentRole = (tx: Tx, item: Item, now: Date) =>
  tx.userRole.findFirst({
    where: { userId: item.toUserId!, role: item.role!, ...(item.role === 'BOARD' ? { position: item.position } : { departmentId: item.departmentId }), status: { in: [...LIVE] }, ...effectiveRoleWindow(now) },
    select: { id: true, expiresAt: true },
    orderBy: { createdAt: 'desc' },
  })

async function giveRole(tx: Tx, item: Item, context: Context) {
  const { now, until, scheduler, year } = context
  const userId = item.toUserId!
  const role = item.role!
  const meta = { role, position: item.position, departmentId: item.departmentId, handover: year }
  const held = await currentRole(tx, item, now)
  // Bạn ấy có thể đã ra trường hoặc rời CLB sau khi nhận: chờ Ban Chủ nhiệm chọn người khác, vai cũ vẫn giữ.
  if ((await tx.user.count({ where: { id: userId, status: { not: 'INACTIVE' }, memberStatus: { in: ['ACTIVE', 'PAUSED'] } } })) === 0) return

  if (role === 'TECH_ADMIN') {
    // Vẫn cần người kỹ thuật thứ hai duyệt như khi giao ở Phân quyền.
    if (!scheduler || (await tx.roleDecision.count({ where: { userId, status: 'PENDING' } })) > 0) return
    const decision = await tx.roleDecision.create({
      data: { action: held ? 'EXTEND' : 'GRANT', role, userId, userRoleId: held?.id ?? null, expiresAt: until, reason: reasonOf(year), decidedById: scheduler },
      select: { id: true },
    })
    await tx.handoverItem.update({ where: { id: item.id }, data: { roleDecisionId: decision.id } })
    await audit(SERVICE, roleAudit(held ? 'ROLE_EXTEND' : 'ROLE_GRANT', userId, context, { ...meta, stage: 'decided', decisionId: decision.id }), tx)
    return
  }

  if (role === 'BOARD') {
    // BR-21: giữa lúc lên lịch và lúc này bạn ấy có thể đã được giao quyền kỹ thuật.
    const tech = await tx.userRole.count({ where: { userId, role: 'TECH_ADMIN', status: { in: [...LIVE] }, ...effectiveRoleWindow(now) } })
    if (tech > 0) return
  }
  if (held) {
    await tx.userRole.update({ where: { id: held.id }, data: { expiresAt: until } })
    await tx.handoverItem.update({ where: { id: item.id }, data: { userRoleId: held.id } })
    await audit(SERVICE, roleAudit('ROLE_EXTEND', userId, context, { ...meta, userRoleId: held.id, from: held.expiresAt, to: until }), tx)
    return
  }
  const position = role === 'BOARD' ? item.position : null
  const status = role === 'BOARD' && !(await hasTwoFactorEnrolled(tx, userId)) ? 'PENDING' : 'ACTIVE'
  const row = await tx.userRole.create({
    data: { userId, role, position, departmentId: role === 'DEPARTMENT_MANAGER' ? item.departmentId : null, status, startsAt: now, expiresAt: until, reason: reasonOf(year), grantedById: scheduler },
    select: { id: true },
  })
  await tx.handoverItem.update({ where: { id: item.id }, data: { userRoleId: row.id } })
  await audit(SERVICE, roleAudit('ROLE_GRANT', userId, context, { ...meta, status, userRoleId: row.id }), tx)
}

/** Tắt vai cũ của chỗ này khi vai mới đang dùng được. Vai được giao lại sau lúc bàn giao thì không đụng tới. */
async function endOldRoles(tx: Tx, item: Item, newRoleId: string, now: Date) {
  const old = item.fromUserId && item.fromUserId !== item.toUserId ? item.fromUserId : null
  const seats: Prisma.UserRoleWhereInput[] =
    item.role === 'BOARD'
      ? // Mỗi ghế một người, và đổi ghế thì ghế cũ của chính bạn ấy cũng thôi.
        [{ position: item.position }, { userId: item.toUserId! }]
      : old ? [{ userId: old, ...(item.role === 'DEPARTMENT_MANAGER' && { departmentId: item.departmentId }) }] : []
  if (seats.length === 0) return
  const rows = await tx.userRole.findMany({
    where: {
      role: item.role!,
      status: { in: [...LIVE] },
      createdAt: { lt: item.acceptedAt! },
      id: { not: newRoleId },
      OR: seats,
    },
    select: { id: true, userId: true, role: true, expiresAt: true },
  })
  for (const row of rows) {
    await tx.userRole.update({ where: { id: row.id }, data: { status: 'EXPIRED', expiresAt: row.expiresAt && row.expiresAt < now ? row.expiresAt : now } })
    await audit(SERVICE, { action: AUDIT_ACTIONS.ROLE_EXPIRE, targetType: 'USER_ROLE', targetId: row.id, category: AuditCategory.SECURITY, result: AuditResult.SUCCESS, metadata: { userId: row.userId, role: row.role, replacedBy: newRoleId } }, tx)
  }
}

/** Trả true khi mọi việc của dòng này đã ngã ngũ. */
async function settleRole(tx: Tx, item: Item, context: Context) {
  if (!item.userRoleId && !item.roleDecisionId) await giveRole(tx, item, context)
  const row = await tx.handoverItem.findUniqueOrThrow({
    where: { id: item.id },
    select: { userRole: { select: { id: true, status: true } }, roleDecision: { select: { status: true, userRole: { select: { id: true, status: true } } } } },
  })
  const role = row.userRole ?? (row.roleDecision?.status === 'EXECUTED' ? row.roleDecision.userRole : null)
  if (role?.status === 'ACTIVE') await endOldRoles(tx, item, role.id, context.now)
  if (role) return role.status !== 'PENDING'
  return row.roleDecision?.status === 'CANCELLED'
}

/** Gọi khi có người bấm "Đã nhận" và mỗi giờ một lần. Chưa tới ngày bàn giao thì không làm gì. */
export async function settleHandover(tx: Tx, id: string, now: Date) {
  await lockPrivilegedRoles(tx)
  const handover = await tx.handover.findUnique({ where: { id }, select: { year: true, effectiveAt: true, status: true, items: { select: { ...itemSelect, kind: true }, orderBy: { id: 'asc' } } } })
  if (!handover || handover.status !== 'SCHEDULED' || handover.effectiveAt > now) return
  const { year } = handover
  const until = new Date(termYearRange(year).to.getTime() - 1000)

  // Sang nhiệm kỳ mới: các vai giao từ nay được phép tới hết nhiệm kỳ này.
  const setting = await tx.siteSetting.findFirst({ select: { id: true, termEndsAt: true } })
  if (setting && (!setting.termEndsAt || setting.termEndsAt < until)) {
    await tx.siteSetting.update({ where: { id: setting.id }, data: { termEndsAt: until } })
    await audit(SERVICE, { action: AUDIT_ACTIONS.ORG_UPDATE_INFO, targetType: 'SITE_SETTING', targetId: setting.id, category: AuditCategory.BUSINESS, result: AuditResult.SUCCESS, metadata: { field: 'termEndsAt', termEndsAt: until.toISOString() } }, tx)
  }

  const context: Context = { year, until, now, scheduler: await schedulerOf(tx, year) }
  let done = true
  for (const { kind, ...item } of handover.items) {
    if (!item.toUserId || !item.acceptedAt) done = false
    else if (kind === 'ROLE' && !(await settleRole(tx, item, context))) done = false
  }
  if (done) await tx.handover.update({ where: { id }, data: { status: 'DONE' } })
}

/** Phần của tác vụ `role-expiry`. */
export async function settleHandovers(now = new Date()) {
  const due = await db.handover.findMany({ where: { status: 'SCHEDULED', effectiveAt: { lte: now } }, select: { id: true } })
  for (const { id } of due) {
    await db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM handovers WHERE id = ${id} FOR UPDATE`
      await settleHandover(tx, id, now)
    })
  }
}
