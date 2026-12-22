import { z } from 'zod'

import { db } from '../../db/client.js'
import type { OfficerPosition, Prisma, Role } from '../../db/generated/client.js'
import { conflict, forbidden, notFound } from '../../lib/errors.js'
import { AUDIT_ACTIONS, audit, AuditCategory, type AuditRequestLike, AuditResult } from '../audit/service.js'
import { fieldError } from '../auth/password-policy.js'
import { type AuthUser, hasRole } from '../auth/rbac.js'
import { activeRoleWhere, assertPrivilegedMinimum, effectiveRoleWindow, lockPrivilegedRoles, ROLE_LABEL } from './privileged.js'
import { listExpiringRoles } from './roleExpiry.js'
import { listActiveDepartments, reasonSchema, revokeAllSessions } from './service.js'

// Vai trò & phạm vi (A6, FLOW-20, Vai trò & quyền §8.6, §9):
//   DEPARTMENT_MANAGER, BOARD, đổi ban: BOARD làm trực tiếp.
//   TECH_ADMIN (DUAL): BOARD ghi quyết định (role_decisions) → một TECH_ADMIN khác đang hoạt động thực hiện.
// Mỗi thao tác có hàm `...InTx(tx, ...)` (test chạy trong transaction rồi rollback) và hàm bọc mở transaction.
// Mọi thao tác ghi lấy `lockPrivilegedRoles` đầu tiên (xếp hàng với khóa/ngừng hoạt động của A5) và đổi trạng thái
// bằng `updateMany` có điều kiện trạng thái cũ: hai thao tác cùng lúc thì thao tác sau nhận 409, không ghi hai lần.

type Tx = Prisma.TransactionClient
type Actor = AuditRequestLike & { user: AuthUser | null }
export type RoleOptions = { enforcePrivilegedMinimum: boolean; now?: Date }

const MANAGED_ROLES = ['DEPARTMENT_MANAGER', 'BOARD', 'TECH_ADMIN'] as const
/** Ba ghế của Ban Chủ nhiệm. */
const SEATS = ['CHAIR', 'VICE_STANDING', 'VICE_ACADEMIC'] as const satisfies readonly OfficerPosition[]
export const SEAT_LABEL: Record<(typeof SEATS)[number], string> = { CHAIR: 'Chủ nhiệm', VICE_STANDING: 'Phó Chủ nhiệm thường trực', VICE_ACADEMIC: 'Phó Chủ nhiệm chuyên môn' }

const expiryField = z.iso.datetime({ error: 'Ngày này chưa đúng, bạn chọn lại nhé.' })
export const grantSchema = z.object({
  role: z.enum(MANAGED_ROLES, { error: 'Bạn chọn một vai nhé.' }),
  departmentId: z.string().trim().min(1).nullish(),
  position: z.enum(SEATS, { error: 'Bạn chọn một chức danh nhé.' }).nullish(),
  expiresAt: expiryField.nullish(),
  /** dòng vai trò của người thôi giữ khi giao xong: cùng ban, hoặc cùng ghế trong Ban Chủ nhiệm */
  replaceRoleId: z.string().trim().min(1).nullish(),
  reason: reasonSchema,
})
type GrantInput = z.infer<typeof grantSchema>
const reasonOnly = z.object({ reason: reasonSchema })
const expirySchema = z.object({ expiresAt: expiryField, reason: reasonSchema })
const changeDepartmentSchema = z.object({ departmentId: z.string({ error: 'Bạn chọn ban mới nhé.' }).trim().min(1, 'Bạn chọn ban mới nhé.'), reason: reasonSchema })

// ─── KIỂM TRA DÙNG CHUNG ────────────────────────────────────────────────────

const actorId = (actor: Actor) => actor.user?.id ?? null

/**
 * Ghi lại lần cố leo quyền bị từ chối (FLOW-20, AC-RBAC-06): AUTH_DENIED, ghi NGOÀI transaction để không mất khi
 * thao tác rollback. Ghi không được (vd người thực hiện chỉ tồn tại trong transaction của test) thì vẫn từ chối.
 */
async function recordDenied(actor: Actor, userId: string, reason: string, metadata: Record<string, unknown>) {
  await audit(actor, {
    action: AUDIT_ACTIONS.AUTH_DENIED,
    targetType: 'USER',
    targetId: userId,
    category: AuditCategory.SECURITY,
    result: AuditResult.FAILURE,
    reason,
    metadata,
  }).catch(() => undefined)
}

const SELF_CHANGE = 'Không ai tự đổi vai của chính mình được. Bạn nhờ một bạn khác trong Ban Chủ nhiệm giúp nhé.'

/** Tài khoản đích: tồn tại (404), không phải chính mình (RP-05 → 403, có audit); khi gán thì phải đang hoạt động và chưa ra trường (409). */
async function loadTarget(tx: Tx, actor: Actor, userId: string, { mustBeActive }: { mustBeActive: boolean }) {
  const user = await tx.user.findUnique({ where: { id: userId }, select: { id: true, status: true, memberStatus: true } })
  if (!user) throw notFound()
  if (actorId(actor) === userId) {
    await recordDenied(actor, userId, SELF_CHANGE, { rule: 'RP-05' })
    throw forbidden(SELF_CHANGE)
  }
  if (mustBeActive && user.status !== 'ACTIVE') throw conflict('Bạn này chưa dùng được tài khoản nên chưa nhận vai được. Bạn nhắn bạn ấy đăng nhập trước nhé.')
  // Cựu thành viên vẫn đăng nhập được nhưng chỉ xem phần của mình (RP-09).
  if (mustBeActive && user.memberStatus === 'ALUMNI') throw conflict('Bạn này là cựu thành viên nên không nhận vai được nữa. Bạn chọn một bạn đang trong CLB nhé.')
  return user
}

async function assertActiveDepartment(tx: Tx, departmentId: string | null | undefined) {
  if (!departmentId) throw fieldError('departmentId', 'Bạn chọn một ban nhé.')
  const department = await tx.department.findUnique({ where: { id: departmentId }, select: { status: true } })
  if (department?.status !== 'ACTIVE') throw fieldError('departmentId', 'Bạn chọn một ban đang hoạt động nhé.')
}

/**
 * Ngày hết hạn ở tương lai, không muộn hơn ngày kết thúc nhiệm kỳ. Vai trò đặc quyền bắt buộc có (RP-03, QĐ-6), và chưa
 * cấu hình `SiteSetting.termEndsAt` thì 409. Trưởng ban không bắt buộc: bỏ trống là không có hạn.
 */
async function parseExpiry(tx: Tx, role: Role, expiresAt: string | null | undefined, now: Date) {
  const privileged = role !== 'DEPARTMENT_MANAGER'
  if (!privileged && !expiresAt) return null
  const setting = await tx.siteSetting.findFirst({ select: { termEndsAt: true } })
  if (privileged && !setting?.termEndsAt) throw conflict('CLB chưa có ngày hết nhiệm kỳ. Bạn điền ngày này ở Website, mục Thiết lập trước nhé.')
  if (!expiresAt) throw fieldError('expiresAt', 'Vai này cần ngày hết hạn, bạn chọn giúp nhé.')
  const expiry = new Date(expiresAt)
  if (expiry <= now) throw fieldError('expiresAt', 'Bạn chọn một ngày sau hôm nay nhé.')
  if (setting?.termEndsAt && expiry > setting.termEndsAt) {
    throw fieldError('expiresAt', 'Ngày này đã qua nhiệm kỳ hiện tại, bạn chọn ngày sớm hơn nhé.')
  }
  return expiry
}

/**
 * BR-21, RP-19: không vừa BOARD vừa TECH_ADMIN (kể cả dòng PENDING hoặc quyết định đang chờ),
 * và không gán trùng một vai trò đặc quyền đang có.
 */
async function assertPrivilegedExclusive(tx: Tx, actor: Actor, userId: string, role: 'BOARD' | 'TECH_ADMIN', now: Date) {
  const held = await tx.userRole.findMany({
    where: { userId, role: { in: ['BOARD', 'TECH_ADMIN'] }, status: { in: ['PENDING', 'ACTIVE'] }, ...effectiveRoleWindow(now) },
    select: { role: true },
  })
  const pendingGrant = await tx.roleDecision.findFirst({
    where: { userId, action: 'GRANT', status: 'PENDING' },
    select: { role: true },
  })
  const roles = new Set([...held.map((grant) => grant.role), ...(pendingGrant ? [pendingGrant.role] : [])])
  const other = role === 'BOARD' ? 'TECH_ADMIN' : 'BOARD'
  if (roles.has(other)) {
    const message = 'Một bạn không giữ cùng lúc Ban Chủ nhiệm và quyền kỹ thuật được.'
    await recordDenied(actor, userId, message, { rule: 'BR-21', role })
    throw conflict(message)
  }
  if (roles.has(role)) throw conflict(`Bạn này đã có hoặc đang chờ nhận vai ${ROLE_LABEL[role]} rồi.`)
}

/**
 * Giao một ghế hoặc một ban đang có người: gỡ vai người cũ trong CÙNG transaction, sau khi người mới đã có dòng của mình
 * (để ngưỡng tối thiểu tính cả người mới). Dòng đó đã đổi từ lúc mở hộp thì 409.
 */
async function replaceHolder(tx: Tx, actor: Actor, body: GrantInput, options: RoleOptions) {
  if (!body.replaceRoleId) return
  const row = await tx.userRole.findUnique({ where: { id: body.replaceRoleId } })
  const sameSeat = body.role === 'BOARD' ? row?.position === body.position : row?.departmentId === body.departmentId
  if (!row || row.role !== body.role || !sameSeat || (row.status !== 'PENDING' && row.status !== 'ACTIVE')) {
    throw conflict('Người đang giữ vai này vừa thay đổi. Bạn tải lại trang rồi thử lại nhé.')
  }
  if (row.userId === actorId(actor)) {
    await recordDenied(actor, row.userId, SELF_CHANGE, { rule: 'RP-05' })
    throw forbidden(SELF_CHANGE)
  }
  await revokeRow(tx, actor, row, body.reason, options, { replaced: true })
}

// Cột `users.totpEnabledAt` do B3 thêm (PR #36). Trước khi B3 merge cột chưa có: coi như chưa ai bật 2 lớp.
// Kiểm tra bằng information_schema (không gây lỗi) vì một câu SQL lỗi sẽ hủy cả transaction đang chạy.

/**
 * Tài khoản đã thiết lập 2 lớp chưa (`totpEnabledAt` khác null) — quyết định vai trò đặc quyền ACTIVE ngay hay PENDING
 * (RP-13). Người chưa thiết lập thì B3 tự chuyển PENDING → ACTIVE khi họ thiết lập xong.
 * Khi B3 đã merge, có thể thay bằng `tx.user.findUnique({ select: { totpEnabledAt: true } })`.
 */
export async function hasTwoFactorEnrolled(tx: Tx, userId: string) {
  const [column] = await tx.$queryRaw<{ exists: boolean }[]>`
    SELECT EXISTS (
      SELECT 1 FROM information_schema.columns
      WHERE table_schema = current_schema() AND table_name = 'users' AND column_name = 'totpEnabledAt'
    ) AS "exists"`
  if (!column?.exists) return false
  const [user] = await tx.$queryRaw<{ enabled: boolean }[]>`
    SELECT "totpEnabledAt" IS NOT NULL AS "enabled" FROM "users" WHERE "id" = ${userId}`
  return user?.enabled ?? false
}

const roleAudit = (
  action: (typeof AUDIT_ACTIONS)['ROLE_GRANT' | 'ROLE_REVOKE' | 'ROLE_UPDATE_SCOPE' | 'ROLE_EXTEND'],
  userId: string,
  reason: string,
  metadata: Record<string, unknown>,
) => ({
  action,
  targetType: 'USER',
  targetId: userId,
  category: AuditCategory.SECURITY,
  result: AuditResult.SUCCESS,
  reason,
  metadata,
})

// ─── GÁN ────────────────────────────────────────────────────────────────────

/**
 * BOARD gán vai trò; `replaceRoleId` thì người đang giữ thôi vai ngay lúc đó. DEPARTMENT_MANAGER: ACTIVE ngay. BOARD: ACTIVE ngay (thu hồi phiên cũ) nếu đã có 2 lớp,
 * không thì PENDING đến khi xong B3. TECH_ADMIN: chỉ ghi quyết định, chờ TECH_ADMIN khác thực hiện.
 */
export async function grantRoleInTx(tx: Tx, actor: Actor, userId: string, input: unknown, options: RoleOptions) {
  const body = grantSchema.parse(input ?? {})
  const now = options.now ?? new Date()
  await lockPrivilegedRoles(tx)
  await loadTarget(tx, actor, userId, { mustBeActive: true })

  if (body.role === 'DEPARTMENT_MANAGER') {
    await assertActiveDepartment(tx, body.departmentId)
    const duplicate = await tx.userRole.count({
      where: { userId, role: 'DEPARTMENT_MANAGER', departmentId: body.departmentId!, status: { in: ['PENDING', 'ACTIVE'] }, ...effectiveRoleWindow(now) },
    })
    if (duplicate > 0) throw conflict('Bạn này đang là trưởng ban đó rồi.')
    const expiresAt = await parseExpiry(tx, body.role, body.expiresAt, now)
    const row = await tx.userRole.create({
      data: { userId, role: 'DEPARTMENT_MANAGER', departmentId: body.departmentId!, status: 'ACTIVE', startsAt: now, expiresAt, reason: body.reason, grantedById: actorId(actor) },
    })
    await replaceHolder(tx, actor, body, options)
    await audit(actor, roleAudit(AUDIT_ACTIONS.ROLE_GRANT, userId, body.reason, { role: row.role, departmentId: row.departmentId, userRoleId: row.id }), tx)
    return { kind: 'role' as const, id: row.id, status: row.status }
  }

  const expiresAt = await parseExpiry(tx, body.role, body.expiresAt, now)
  await assertPrivilegedExclusive(tx, actor, userId, body.role, now)

  if (body.role === 'TECH_ADMIN') {
    if (body.replaceRoleId) throw fieldError('replaceRoleId', 'Quyền kỹ thuật cần giao cho người mới trước, rồi mới gỡ người cũ.')
    const decision = await tx.roleDecision.create({
      data: { action: 'GRANT', role: 'TECH_ADMIN', userId, expiresAt, reason: body.reason, decidedById: actorId(actor)! },
    })
    await audit(actor, roleAudit(AUDIT_ACTIONS.ROLE_GRANT, userId, body.reason, { role: 'TECH_ADMIN', stage: 'decided', decisionId: decision.id }), tx)
    return { kind: 'decision' as const, id: decision.id, status: decision.status }
  }

  const position = body.position ?? null
  if (position) {
    // Mỗi ghế một người; đã giữ `lockPrivilegedRoles` nên hai bạn giao cùng lúc thì người sau thấy người trước.
    const holder = await tx.userRole.findFirst({
      where: { role: 'BOARD', position, id: { not: body.replaceRoleId ?? '' }, status: { in: ['PENDING', 'ACTIVE'] }, ...effectiveRoleWindow(now) },
      select: { user: { select: { fullName: true } } },
    })
    if (holder) throw conflict(`${holder.user.fullName} đang giữ chức ${SEAT_LABEL[position]}. Bạn tải lại trang rồi thử lại nhé.`)
  }
  const enrolled = await hasTwoFactorEnrolled(tx, userId)
  const row = await tx.userRole.create({
    data: { userId, role: 'BOARD', position, status: enrolled ? 'ACTIVE' : 'PENDING', startsAt: now, expiresAt, reason: body.reason, grantedById: actorId(actor) },
  })
  await replaceHolder(tx, actor, body, options)
  if (enrolled) await revokeAllSessions(tx, userId, now)
  await audit(actor, roleAudit(AUDIT_ACTIONS.ROLE_GRANT, userId, body.reason, { role: 'BOARD', position, status: row.status, userRoleId: row.id }), tx)
  return { kind: 'role' as const, id: row.id, status: row.status }
}

// ─── THU HỒI ────────────────────────────────────────────────────────────────

/** Đánh dấu REVOKED chỉ khi dòng còn PENDING/ACTIVE; thao tác khác vừa thu hồi trước thì 409. */
async function markRevoked(tx: Tx, actor: Actor, roleId: string, reason: string, now: Date) {
  const { count } = await tx.userRole.updateMany({
    where: { id: roleId, status: { in: ['PENDING', 'ACTIVE'] } },
    data: { status: 'REVOKED', revokedAt: now, revokedById: actorId(actor), revokeReason: reason },
  })
  if (count !== 1) throw conflict('Vai này vừa được người khác đổi. Bạn tải lại trang rồi thử lại nhé.')
}

const ENDED = 'Vai này đã hết hạn hoặc đã được gỡ rồi.'

async function loadRoleRow(tx: Tx, userId: string, roleId: string) {
  const row = await tx.userRole.findUnique({ where: { id: roleId } })
  if (!row || row.userId !== userId) throw notFound()
  if (row.status !== 'PENDING' && row.status !== 'ACTIVE') throw conflict(ENDED)
  return row
}

/**
 * Vai đã quá hạn thì phải giao lại, không kéo dài: từ lúc đó người này, hoặc ghế này, có thể đã nhận vai khác (RP-19). Riêng
 * BOARD, TECH_ADMIN đang giữ thì quá hạn vẫn còn hiệu lực nên kéo dài được.
 */
async function assertExtendable(tx: Tx, roleId: string, now: Date) {
  if ((await tx.userRole.count({ where: { id: roleId, ...effectiveRoleWindow(now) } })) === 0) throw conflict(ENDED)
}

async function revokeRow(tx: Tx, actor: Actor, row: { id: string; userId: string; role: Role }, reason: string, options: RoleOptions, extra: Record<string, unknown> = {}) {
  const now = options.now ?? new Date()
  if (options.enforcePrivilegedMinimum && (row.role === 'BOARD' || row.role === 'TECH_ADMIN')) {
    await assertPrivilegedMinimum(tx, row.userId, [row.role], now)
  }
  await markRevoked(tx, actor, row.id, reason, now)
  await revokeAllSessions(tx, row.userId, now)
  await audit(actor, roleAudit(AUDIT_ACTIONS.ROLE_REVOKE, row.userId, reason, { role: row.role, userRoleId: row.id, ...extra }), tx)
}

/** BOARD thu hồi vai trò. TECH_ADMIN: chỉ ghi quyết định thu hồi (DUAL). Ngưỡng tối thiểu áp cho BOARD/TECH_ADMIN. */
export async function revokeRoleInTx(tx: Tx, actor: Actor, userId: string, roleId: string, input: unknown, options: RoleOptions) {
  const { reason } = reasonOnly.parse(input ?? {})
  await lockPrivilegedRoles(tx)
  await loadTarget(tx, actor, userId, { mustBeActive: false })
  const row = await loadRoleRow(tx, userId, roleId)

  if (row.role === 'TECH_ADMIN') {
    await assertNoPendingDecision(tx, row.id)
    const decision = await tx.roleDecision.create({
      data: { action: 'REVOKE', role: 'TECH_ADMIN', userId, userRoleId: row.id, reason, decidedById: actorId(actor)! },
    })
    await audit(actor, roleAudit(AUDIT_ACTIONS.ROLE_REVOKE, userId, reason, { role: 'TECH_ADMIN', stage: 'decided', decisionId: decision.id }), tx)
    return { kind: 'decision' as const, id: decision.id, status: decision.status }
  }
  await revokeRow(tx, actor, row, reason, options)
  return { kind: 'role' as const, id: row.id, status: 'REVOKED' as const }
}

async function assertNoPendingDecision(tx: Tx, userRoleId: string) {
  const pending = await tx.roleDecision.count({ where: { userRoleId, status: 'PENDING' } })
  if (pending > 0) throw conflict('Vai này đang có một yêu cầu chờ người thứ hai duyệt. Bạn rút yêu cầu đó trước nhé.')
}

// ─── SỬA HẠN ────────────────────────────────────────────────────────────────

/** Ghi ngày hết hạn mới, chỉ khi dòng còn hiệu lực và hạn chưa bị ai đổi từ lúc đọc. */
async function writeExpiry(tx: Tx, row: { id: string; expiresAt: Date | null }, expiresAt: Date) {
  const { count } = await tx.userRole.updateMany({
    where: { id: row.id, status: { in: ['PENDING', 'ACTIVE'] }, expiresAt: row.expiresAt },
    data: { expiresAt },
  })
  if (count !== 1) throw conflict('Vai này vừa được người khác đổi. Bạn tải lại trang rồi thử lại nhé.')
}

/** BOARD đổi ngày hết hạn của một vai. TECH_ADMIN: chỉ ghi quyết định, chờ TECH_ADMIN khác duyệt (DUAL). */
export async function changeExpiryInTx(tx: Tx, actor: Actor, userId: string, roleId: string, input: unknown, options: RoleOptions) {
  const body = expirySchema.parse(input ?? {})
  const now = options.now ?? new Date()
  await lockPrivilegedRoles(tx)
  await loadTarget(tx, actor, userId, { mustBeActive: true })
  const row = await loadRoleRow(tx, userId, roleId)
  await assertExtendable(tx, row.id, now)
  const expiresAt = (await parseExpiry(tx, row.role, body.expiresAt, now))!
  if (row.expiresAt?.getTime() === expiresAt.getTime()) throw fieldError('expiresAt', 'Đây đang là hạn hiện tại rồi, bạn chọn ngày khác nhé.')

  if (row.role === 'TECH_ADMIN') {
    await assertNoPendingDecision(tx, row.id)
    const decision = await tx.roleDecision.create({
      data: { action: 'EXTEND', role: 'TECH_ADMIN', userId, userRoleId: row.id, expiresAt, reason: body.reason, decidedById: actorId(actor)! },
    })
    await audit(actor, roleAudit(AUDIT_ACTIONS.ROLE_EXTEND, userId, body.reason, { role: row.role, stage: 'decided', decisionId: decision.id }), tx)
    return { kind: 'decision' as const, id: decision.id, status: decision.status }
  }
  await writeExpiry(tx, row, expiresAt)
  await audit(actor, roleAudit(AUDIT_ACTIONS.ROLE_EXTEND, userId, body.reason, { role: row.role, userRoleId: row.id, from: row.expiresAt, to: expiresAt }), tx)
  return { kind: 'role' as const, id: row.id, status: row.status }
}

// ─── ĐỔI BAN ────────────────────────────────────────────────────────────────

/**
 * Đổi ban của DEPARTMENT_MANAGER (RP-08): thu hồi phạm vi cũ rồi cấp phạm vi mới trong CÙNG transaction,
 * nên không có lúc nào người đó có quyền ở cả hai ban.
 */
export async function changeDepartmentInTx(tx: Tx, actor: Actor, userId: string, roleId: string, input: unknown, options: RoleOptions) {
  const body = changeDepartmentSchema.parse(input ?? {})
  const now = options.now ?? new Date()
  await lockPrivilegedRoles(tx)
  await loadTarget(tx, actor, userId, { mustBeActive: true })
  const row = await loadRoleRow(tx, userId, roleId)
  if (row.role !== 'DEPARTMENT_MANAGER') throw conflict('Chỉ vai Trưởng ban mới đổi ban được.')
  if (row.departmentId === body.departmentId) throw fieldError('departmentId', 'Bạn chọn một ban khác ban hiện tại nhé.')
  await assertActiveDepartment(tx, body.departmentId)
  // Không chuyển sang ban người đó đang quản lý sẵn ở một dòng khác (sẽ thành hai dòng trùng ban).
  const alreadyManaged = await tx.userRole.count({
    where: { userId, role: 'DEPARTMENT_MANAGER', departmentId: body.departmentId, status: { in: ['PENDING', 'ACTIVE'] }, ...effectiveRoleWindow(now) },
  })
  if (alreadyManaged > 0) throw conflict('Bạn này đang là trưởng ban đó rồi.')

  await markRevoked(tx, actor, row.id, body.reason, now)
  const next = await tx.userRole.create({
    data: {
      userId,
      role: 'DEPARTMENT_MANAGER',
      departmentId: body.departmentId,
      status: 'ACTIVE',
      startsAt: now,
      expiresAt: row.expiresAt,
      reason: body.reason,
      grantedById: actorId(actor),
    },
  })
  await audit(
    actor,
    roleAudit(AUDIT_ACTIONS.ROLE_UPDATE_SCOPE, userId, body.reason, {
      fromDepartmentId: row.departmentId,
      toDepartmentId: next.departmentId,
      revokedUserRoleId: row.id,
      userRoleId: next.id,
    }),
    tx,
  )
  return { kind: 'role' as const, id: next.id, status: next.status }
}

// ─── QUYẾT ĐỊNH TECH_ADMIN (DUAL) ───────────────────────────────────────────

const HANDLED = 'Yêu cầu này đã được xử lý rồi.'

/** Hạn ghi trong yêu cầu còn dùng được không: chưa qua, và không muộn hơn nhiệm kỳ hiện tại (BOARD có thể đã rút ngắn). */
async function assertDecisionExpiry(tx: Tx, expiresAt: Date | null, now: Date) {
  const setting = await tx.siteSetting.findFirst({ select: { termEndsAt: true } })
  if (!expiresAt || expiresAt <= now || !setting?.termEndsAt || expiresAt > setting.termEndsAt) {
    throw conflict('Ngày hết hạn trong yêu cầu này không còn hợp nhiệm kỳ hiện tại. Bạn nhờ Ban Chủ nhiệm rút lại rồi gửi yêu cầu mới nhé.')
  }
  return expiresAt
}

/**
 * Một TECH_ADMIN đang hoạt động (không phải người được gán) thực hiện quyết định của BOARD.
 * Kiểm lại ngay lúc thực hiện: quyết định còn PENDING (giành bằng updateMany, hai người bấm cùng lúc thì một người 409),
 * chưa quá ngày hết hạn, và ngày hết hạn vẫn không muộn hơn `termEndsAt` hiện tại (BOARD có thể đã rút ngắn nhiệm kỳ).
 */
export async function executeDecisionInTx(tx: Tx, actor: Actor, decisionId: string, options: RoleOptions) {
  const now = options.now ?? new Date()
  await lockPrivilegedRoles(tx)
  const decision = await tx.roleDecision.findUnique({ where: { id: decisionId } })
  if (!decision) throw notFound()
  if (actorId(actor) === decision.userId) {
    const message = 'Yêu cầu này về chính bạn nên cần một bạn khác giữ quyền kỹ thuật duyệt.'
    await recordDenied(actor, decision.userId, message, { rule: 'RP-05', decisionId })
    throw forbidden(message)
  }
  // Người gửi có thể đã chuyển từ BOARD sang TECH_ADMIN trong lúc chờ: vẫn phải là hai người khác nhau.
  if (actorId(actor) === decision.decidedById) {
    const message = 'Bạn là người gửi yêu cầu này nên cần một bạn khác duyệt.'
    await recordDenied(actor, decision.userId, message, { rule: 'DUAL', decisionId })
    throw forbidden(message)
  }
  // Người gửi đã bị gỡ khỏi Ban Chủ nhiệm hoặc bị khóa thì yêu cầu của họ không còn giá trị. Yêu cầu sinh ra từ bàn giao thì
  // vẫn còn: người lên lịch thường rời ghế đúng hôm đó.
  const fromHandover = await tx.handoverItem.count({ where: { roleDecisionId: decisionId } })
  const decidedByBoard = fromHandover || await tx.userRole.count({ where: { userId: decision.decidedById, role: 'BOARD', user: { status: 'ACTIVE' }, ...activeRoleWhere(now) } })
  if (decision.status === 'PENDING' && decidedByBoard === 0) throw conflict('Người gửi yêu cầu không còn trong Ban Chủ nhiệm. Bạn nhờ Ban Chủ nhiệm rút lại rồi gửi yêu cầu mới nhé.')
  const claimed = await tx.roleDecision.updateMany({
    where: { id: decision.id, status: 'PENDING' },
    data: { status: 'EXECUTED', executedById: actorId(actor), executedAt: now },
  })
  if (claimed.count !== 1) throw conflict(HANDLED)
  const meta = { stage: 'executed', decisionId: decision.id, decidedById: decision.decidedById }

  if (decision.action === 'GRANT') {
    await loadTarget(tx, actor, decision.userId, { mustBeActive: true })
    await assertPrivilegedExclusive(tx, actor, decision.userId, 'TECH_ADMIN', now)
    await assertDecisionExpiry(tx, decision.expiresAt, now)
    const enrolled = await hasTwoFactorEnrolled(tx, decision.userId)
    const row = await tx.userRole.create({
      data: {
        userId: decision.userId,
        role: 'TECH_ADMIN',
        status: enrolled ? 'ACTIVE' : 'PENDING',
        startsAt: now,
        expiresAt: decision.expiresAt,
        reason: decision.reason,
        grantedById: decision.decidedById,
      },
    })
    if (enrolled) await revokeAllSessions(tx, decision.userId, now)
    await tx.roleDecision.update({ where: { id: decision.id }, data: { userRoleId: row.id } })
    await audit(actor, roleAudit(AUDIT_ACTIONS.ROLE_GRANT, decision.userId, decision.reason, { role: 'TECH_ADMIN', status: row.status, userRoleId: row.id, ...meta }), tx)
    return { status: 'EXECUTED' as const, userRoleId: row.id }
  }

  const row = await loadRoleRow(tx, decision.userId, decision.userRoleId ?? '')
  if (decision.action === 'EXTEND') {
    await assertExtendable(tx, row.id, now)
    const expiresAt = await assertDecisionExpiry(tx, decision.expiresAt, now)
    await writeExpiry(tx, row, expiresAt)
    await audit(actor, roleAudit(AUDIT_ACTIONS.ROLE_EXTEND, decision.userId, decision.reason, { role: row.role, userRoleId: row.id, from: row.expiresAt, to: expiresAt, ...meta }), tx)
    return { status: 'EXECUTED' as const, userRoleId: row.id }
  }
  await revokeRow(tx, actor, row, decision.reason, options, meta)
  return { status: 'EXECUTED' as const, userRoleId: row.id }
}

/** BOARD hủy quyết định chưa thực hiện (giành bằng updateMany: đã được thực hiện cùng lúc thì 409). */
export async function cancelDecisionInTx(tx: Tx, actor: Actor, decisionId: string, input: unknown, options: RoleOptions) {
  const { reason } = reasonOnly.parse(input ?? {})
  await lockPrivilegedRoles(tx)
  const decision = await tx.roleDecision.findUnique({ where: { id: decisionId } })
  if (!decision) throw notFound()
  const { count } = await tx.roleDecision.updateMany({
    where: { id: decisionId, status: 'PENDING' },
    data: { status: 'CANCELLED', cancelledAt: options.now ?? new Date() },
  })
  if (count !== 1) throw conflict(HANDLED)
  const action = { GRANT: AUDIT_ACTIONS.ROLE_GRANT, REVOKE: AUDIT_ACTIONS.ROLE_REVOKE, EXTEND: AUDIT_ACTIONS.ROLE_EXTEND }[decision.action]
  await audit(actor, roleAudit(action, decision.userId, reason, { role: decision.role, stage: 'cancelled', decisionId }), tx)
}

// Bọc transaction cho route.
export const grantRole = (actor: Actor, userId: string, input: unknown, options: RoleOptions) =>
  db.$transaction((tx) => grantRoleInTx(tx, actor, userId, input, options))
export const revokeRole = (actor: Actor, userId: string, roleId: string, input: unknown, options: RoleOptions) =>
  db.$transaction((tx) => revokeRoleInTx(tx, actor, userId, roleId, input, options))
export const changeDepartment = (actor: Actor, userId: string, roleId: string, input: unknown, options: RoleOptions) =>
  db.$transaction((tx) => changeDepartmentInTx(tx, actor, userId, roleId, input, options))
export const changeExpiry = (actor: Actor, userId: string, roleId: string, input: unknown, options: RoleOptions) =>
  db.$transaction((tx) => changeExpiryInTx(tx, actor, userId, roleId, input, options))
export const executeDecision = (actor: Actor, decisionId: string, options: RoleOptions) =>
  db.$transaction((tx) => executeDecisionInTx(tx, actor, decisionId, options))
export const cancelDecision = (actor: Actor, decisionId: string, input: unknown, options: RoleOptions) =>
  db.$transaction((tx) => cancelDecisionInTx(tx, actor, decisionId, input, options))

// ─── ĐỌC ────────────────────────────────────────────────────────────────────

const person = { select: { id: true, username: true, fullName: true } } as const

/**
 * PAGE-MGT-MEM-06: vai trò, phạm vi, ngày hiệu lực/hết hạn, lý do và lịch sử; kèm quyết định DUAL của tài khoản.
 * TECH_ADMIN (không có BOARD) chỉ thấy phần DUAL: các dòng TECH_ADMIN và quyết định về TECH_ADMIN, không thấy khóa và ban.
 */
export async function getAccountRoles(viewer: AuthUser, userId: string) {
  const dualOnly = !hasRole(viewer, 'BOARD')
  const user = await db.user.findUnique({
    where: { id: userId },
    select: { id: true, username: true, fullName: true, avatarUrl: true, status: true, cohort: !dualOnly, department: dualOnly ? false : { select: { name: true } } },
  })
  if (!user) throw notFound()
  const [roles, decisions, setting, departments] = await db.$transaction([
    db.userRole.findMany({
      where: { userId, ...(dualOnly ? { role: 'TECH_ADMIN' as const } : {}) },
      orderBy: [{ createdAt: 'desc' }],
      select: {
        id: true,
        role: true,
        position: true,
        status: true,
        startsAt: true,
        expiresAt: true,
        reason: true,
        revokedAt: true,
        revokeReason: true,
        createdAt: true,
        department: { select: { id: true, name: true } },
        grantedBy: person,
        revokedBy: person,
      },
    }),
    db.roleDecision.findMany({ where: { userId, ...(dualOnly ? { role: 'TECH_ADMIN' as const } : {}) }, orderBy: { createdAt: 'desc' }, include: { decidedBy: person, executedBy: person } }),
    db.siteSetting.findFirst({ select: { termEndsAt: true } }),
    db.department.findMany({ where: { status: 'ACTIVE' }, orderBy: [{ order: 'asc' }, { name: 'asc' }], select: { id: true, name: true } }),
  ])
  return { user, roles, decisions, termEndsAt: setting?.termEndsAt ?? null, departments, viewerId: viewer.id }
}

/** PAGE-MGT-MEM-07: quyết định về TECH_ADMIN đang chờ người thứ hai. */
export async function listDecisions() {
  const face = { select: { id: true, username: true, fullName: true, avatarUrl: true } } as const
  const rows = await db.roleDecision.findMany({
    where: { status: 'PENDING' },
    orderBy: { createdAt: 'asc' },
    select: {
      id: true,
      action: true,
      role: true,
      expiresAt: true,
      reason: true,
      createdAt: true,
      user: { select: { ...face.select, totpEnabledAt: true } },
      decidedBy: face,
    },
  })
  return {
    pending: rows.map(({ user: { totpEnabledAt, ...user }, ...decision }) => ({ ...decision, user: { ...user, twoFactorEnabled: totpEnabledAt !== null } })),
  }
}

/**
 * Trang Phân quyền: ai đang giữ vai nào, tới khi nào. TECH_ADMIN (không có BOARD) chỉ thấy các dòng TECH_ADMIN và không thấy
 * số điện thoại. `warning`: `overdue` là quá hạn mà chưa ai nhận, `soon` là còn không quá 30 ngày.
 */
export async function listRoleHolders(viewer: AuthUser, now = new Date()) {
  const board = hasRole(viewer, 'BOARD')
  const [rows, expiring, setting, memberCount, departments] = await Promise.all([
    db.userRole.findMany({
      where: { role: board ? { in: [...MANAGED_ROLES] } : 'TECH_ADMIN', status: { in: ['PENDING', 'ACTIVE'] }, ...effectiveRoleWindow(now) },
      orderBy: [{ position: { sort: 'asc', nulls: 'last' } }, { department: { order: 'asc' } }, { startsAt: 'asc' }, { id: 'asc' }],
      select: {
        id: true,
        userId: true,
        role: true,
        position: true,
        status: true,
        expiresAt: true,
        department: { select: { id: true, name: true } },
        user: { select: { fullName: true, avatarUrl: true, status: true, phoneNumber: board } },
      },
    }),
    listExpiringRoles(now),
    db.siteSetting.findFirst({ select: { termEndsAt: true } }),
    db.user.count({ where: { status: { not: 'INACTIVE' }, memberStatus: { in: ['ACTIVE', 'PAUSED'] } } }),
    board ? listActiveDepartments() : [],
  ])
  const privileged = new Map(expiring.map((row) => [row.id, row.overdue ? ('overdue' as const) : ('soon' as const)]))
  const soon = now.getTime() + 30 * 24 * 3600 * 1000
  return {
    termEndsAt: setting?.termEndsAt ?? null,
    memberCount,
    departments,
    holders: rows.map(({ id, user: { status: accountStatus, ...user }, ...row }) => ({
      roleId: id,
      ...row,
      ...user,
      accountStatus,
      warning: privileged.get(id) ?? (row.role === 'DEPARTMENT_MANAGER' && row.expiresAt && row.expiresAt.getTime() <= soon ? ('soon' as const) : null),
    })),
  }
}
