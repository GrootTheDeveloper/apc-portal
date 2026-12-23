import { randomBytes } from 'node:crypto'

import { z } from 'zod'

import { db } from '../../db/client.js'
import { type AccountStatus, Prisma } from '../../db/generated/client.js'
import { conflict, forbidden, notFound } from '../../lib/errors.js'
import { pageArgs, toPage, wholeListQuery } from '../../lib/pagination.js'
import { idsWith } from '../../lib/searchText.js'
import { hashPassword } from '../../lib/password.js'
import { AUDIT_ACTIONS, audit, AuditCategory, type AuditRequestLike, AuditResult } from '../audit/service.js'
import { fieldError } from '../auth/password-policy.js'
import { dropPasswordLinks } from '../auth/passwordLinkToken.js'
import { type AuthUser, hasRole } from '../auth/rbac.js'
import { SESSION_IDLE_MS, SESSION_MAX_MS } from '../auth/session.js'
import { memberFields } from '../members/fields.js'
import { assertPrivilegedMinimum } from './privileged.js'
import { uniqueUsername } from './username.js'

export { assertPrivilegedMinimum } from './privileged.js'

// Quản lý tài khoản (A5, FLOW-11, Vai trò & quyền §8.2). Hàm dùng chung cho mảng khác:
//   createAccount(tx, actor, {...})          — R6 (chuyển ứng viên thành thành viên), A7 (bootstrap)
//   deactivateAccount(tx, actor, userId, { reason, enforcePrivilegedMinimum }) — T5 (thành viên Ngừng tham gia, QĐ-3)
//     `enforcePrivilegedMinimum` BẮT BUỘC: truyền `config.ENFORCE_PRIVILEGED_MINIMUM` (RP-06/07).
//   assertPrivilegedMinimum(tx, userId, ...) — A6 (thu hồi vai trò đặc quyền), ở ./privileged.ts
// Mật khẩu tạm chỉ trả về MỘT lần trong phản hồi API tạo / cấp lại (STATE-03); không ghi log, audit hay email.

type Tx = Prisma.TransactionClient
const TEMP_PASSWORD_HOURS = 72 // BR-04

// ─── DỮ LIỆU ĐẦU VÀO ────────────────────────────────────────────────────────

export const reasonSchema = z.string({ error: 'Bạn ghi lý do giúp nhé.' }).trim().min(3, 'Bạn ghi lý do giúp nhé, ít nhất 3 ký tự.').max(500, 'Lý do tối đa 500 ký tự.')
// Sổ sự cố nằm ngoài hệ thống (O5) nên chỉ kiểm dạng mã (README kế hoạch §7.2).
export const incidentIdSchema = z.string({ error: 'Bạn nhập mã sự cố theo dạng INC-YYYYMMDD-NN nhé.' }).trim().regex(/^INC-\d{8}-\d{2}$/, 'Mã sự cố có dạng INC-YYYYMMDD-NN.')

/** `updatedAt` của bản đang xem, BẮT BUỘC: khác bản trên server thì 409, không ghi đè (STATE-09). */
const updatedAtSchema = z.iso.datetime({ error: 'Tụi mình chưa rõ bạn đang sửa bản nào. Bạn tải lại trang rồi thử lại nhé.' })
export const actionBase = z.object({ reason: reasonSchema, updatedAt: updatedAtSchema })

export const createAccountSchema = z.object({
  username: z
    .string()
    .trim()
    .toLowerCase()
    .min(3, 'Tên đăng nhập cần ít nhất 3 ký tự.')
    .max(50, 'Tên đăng nhập tối đa 50 ký tự.')
    .regex(/^[a-z0-9._-]+$/, 'Tên đăng nhập chỉ gồm chữ không dấu, số, dấu chấm, gạch dưới, gạch ngang.')
    .optional(), // không gửi thì tự sinh từ họ tên
  email: memberFields.email,
  fullName: memberFields.fullName,
  departmentId: z.string().trim().min(1, 'Bạn chọn ban cho bạn ấy nhé.').nullish(),
  // Hồ sơ: không gửi thì để trống, thành viên bổ sung sau.
  studentId: memberFields.studentId.optional(),
  className: memberFields.className.optional(),
  cohort: memberFields.cohort,
  faculty: memberFields.faculty,
  major: memberFields.major,
  phoneNumber: memberFields.phoneNumber,
})
export type CreateAccountInput = z.input<typeof createAccountSchema>

export const listQuery = wholeListQuery.extend({
  /** tên hoặc tên đăng nhập. Không tìm theo email: từ khóa nằm trên URL nên bị ghi log (OPS-11), trang danh sách tự lọc email */
  q: z.string().trim().max(100).optional(),
  status: z.enum(['PENDING_ACTIVATION', 'ACTIVE', 'LOCKED', 'INACTIVE']).optional(),
})

// ─── HÀM DÙNG CHUNG ─────────────────────────────────────────────────────────

/** Mật khẩu tạm ngẫu nhiên 20 ký tự, bỏ ký tự dễ nhầm (0/O, 1/l/I), chia nhóm cho dễ đọc. */
export function generateTemporaryPassword(): string {
  const alphabet = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKMNPQRSTUVWXYZ23456789'
  const bytes = randomBytes(20)
  const chars = [...bytes].map((byte) => alphabet[byte % alphabet.length])
  return [0, 5, 10, 15].map((start) => chars.slice(start, start + 5).join('')).join('-')
}

/** Mật khẩu tạm mới kèm các cột cần ghi. Băm khá lâu nên tạo nhiều tài khoản thì gọi trước khi mở transaction. */
export async function newTemporaryPassword(now = new Date()) {
  const password = generateTemporaryPassword()
  return {
    password,
    fields: {
      passwordHash: await hashPassword(password),
      isTemporaryPassword: true,
      mustChangePassword: true,
      temporaryPasswordExpiresAt: new Date(now.getTime() + TEMP_PASSWORD_HOURS * 3600 * 1000),
      failedLoginAttempts: 0,
      lockoutUntil: null,
    },
  }
}

/**
 * Chuyển trạng thái tài khoản CÓ ĐIỀU KIỆN: chỉ ghi khi trạng thái hiện tại còn nằm trong `from` (BR-16).
 * Hai thao tác bấm cùng lúc (vd khóa và ngừng hoạt động) không ghi đè nhau: thao tác đến sau thấy 0 dòng → 409.
 */
async function transitionAccount(
  tx: Tx,
  userId: string,
  from: readonly AccountStatus[],
  data: Prisma.UserUncheckedUpdateManyInput,
  message: string,
) {
  const { count } = await tx.user.updateMany({ where: { id: userId, status: { in: [...from] } }, data })
  if (count === 0) throw conflict(message)
}

/** Thu hồi mọi phiên đang mở và link đặt lại mật khẩu đang chờ của tài khoản; trả số phiên bị thu hồi. Dùng chung cho A5, A6. */
export async function revokeAllSessions(tx: Tx, userId: string, now: Date) {
  const { count } = await tx.session.updateMany({ where: { userId, revokedAt: null }, data: { revokedAt: now } })
  await dropPasswordLinks(tx, userId)
  return count
}

/**
 * Tạo tài khoản ở PENDING_ACTIVATION, chỉ có vai trò nền MEMBER (RP-01), mật khẩu tạm 72 giờ.
 * Trả mật khẩu tạm để hiện MỘT lần cho người tạo. Ban phải đang ACTIVE (ORG-06). Trùng tên/email/MSSV → 409 kèm tên ô.
 */
export async function createAccount(tx: Tx, actor: AuditRequestLike, input: CreateAccountInput, now = new Date(), temporary?: Awaited<ReturnType<typeof newTemporaryPassword>>) {
  const { departmentId, username: chosen, ...data } = createAccountSchema.parse(input)
  if (departmentId) {
    const department = await tx.department.findUnique({ where: { id: departmentId }, select: { status: true } })
    if (department?.status !== 'ACTIVE') throw fieldError('departmentId', 'Bạn chọn một ban đang hoạt động nhé.')
  }
  const username = chosen ?? (await uniqueUsername(tx, data.fullName, data.email))
  const existing = await tx.user.findFirst({
    where: { OR: [{ username }, { email: data.email }, ...(data.studentId ? [{ studentId: { equals: data.studentId, mode: 'insensitive' as const } }] : [])] },
    select: { username: true, email: true },
  })
  if (existing) {
    if (existing.email === data.email) throw conflict('Email này đã có bạn khác dùng rồi, bạn kiểm tra lại nhé.', { field: 'email' })
    if (existing.username === username) throw conflict('Tên đăng nhập này đã có bạn khác dùng rồi, bạn chọn tên khác nhé.', { field: 'username' })
    throw conflict('MSSV này đã có trong CLB rồi, bạn kiểm tra lại nhé.', { field: 'studentId' })
  }
  const { password: temporaryPassword, fields } = temporary ?? (await newTemporaryPassword(now))
  const user = await tx.user.create({
    data: {
      username,
      email: data.email,
      fullName: data.fullName,
      departmentId: departmentId ?? null,
      studentId: data.studentId ?? null,
      className: data.className ?? null,
      cohort: data.cohort ?? null,
      faculty: data.faculty ?? null,
      major: data.major ?? null,
      phoneNumber: data.phoneNumber ?? null,
      status: 'PENDING_ACTIVATION',
      onboarding: { steps: [] }, // Có giá trị này thì Bảng tin hiện thẻ Vài bước bắt đầu
      ...fields,
    },
    select: { id: true, username: true },
  })
  await audit(
    actor,
    {
      action: AUDIT_ACTIONS.ACCOUNT_CREATE,
      targetType: 'USER',
      targetId: user.id,
      category: AuditCategory.SECURITY,
      result: AuditResult.SUCCESS,
      metadata: { username: user.username },
    },
    tx,
  )
  return { user, temporaryPassword }
}

/**
 * Gỡ mọi quyền của một người trong transaction của nghiệp vụ: đăng xuất khỏi mọi máy, thôi mọi vai, hủy quyết định phân
 * quyền và yêu cầu đặt lại 2 lớp đang chờ. Trả số dòng đã đổi để ghi nhật ký.
 */
export async function endAccess(tx: Tx, actor: AuditRequestLike, userId: string, reason: string, now: Date) {
  const actorId = 'service' in actor ? null : (actor.user?.id ?? null)
  const revokedSessions = await revokeAllSessions(tx, userId, now)
  const roles = await tx.userRole.updateMany({
    where: { userId, status: { in: ['PENDING', 'ACTIVE'] } },
    data: { status: 'REVOKED', revokedAt: now, revokedById: actorId, revokeReason: reason },
  })
  // Quyết định TECH_ADMIN đang chờ về người này không còn thực hiện được nữa: hủy luôn (A6).
  const decisions = await tx.roleDecision.updateMany({ where: { userId, status: 'PENDING' }, data: { status: 'CANCELLED', cancelledAt: now } })
  // Yêu cầu khôi phục 2 lớp đang chờ (B6) cũng không còn thực hiện được.
  await tx.twoFactorReset.updateMany({
    where: { userId, status: 'PENDING' },
    data: { status: 'CANCELLED', cancelledAt: now, cancelledById: actorId, cancelReason: reason },
  })
  return { revokedSessions, revokedRoles: roles.count, cancelledDecisions: decisions.count }
}

/**
 * Ngừng hoạt động (QĐ-3, RP-09): INACTIVE + deactivatedAt, thu hồi mọi phiên, mọi vai trò quản lý/đặc quyền
 * đang PENDING/ACTIVE chuyển REVOKED, ghi audit. Gọi trong transaction của nghiệp vụ.
 */
export async function deactivateAccount(
  tx: Tx,
  actor: AuditRequestLike,
  userId: string,
  { reason, enforcePrivilegedMinimum }: { reason: string; enforcePrivilegedMinimum: boolean },
  now = new Date(),
) {
  const user = await tx.user.findUnique({ where: { id: userId }, select: { status: true } })
  if (!user) throw notFound()
  if (enforcePrivilegedMinimum) await assertPrivilegedMinimum(tx, userId)
  await transitionAccount(tx, userId, ['PENDING_ACTIVATION', 'ACTIVE', 'LOCKED'], { status: 'INACTIVE', deactivatedAt: now }, 'Tài khoản này đã ngừng hoạt động rồi.')
  const metadata = await endAccess(tx, actor, userId, reason, now)
  await audit(
    actor,
    {
      action: AUDIT_ACTIONS.ACCOUNT_DEACTIVATE,
      targetType: 'USER',
      targetId: userId,
      category: AuditCategory.SECURITY,
      result: AuditResult.SUCCESS,
      reason,
      metadata,
    },
    tx,
  )
}

// ─── THAO TÁC CỦA TRANG /admin/accounts ─────────────────────────────────────

export type Actor = AuditRequestLike & { user: AuthUser | null }
type Options = { enforcePrivilegedMinimum: boolean; now?: Date }

/** Đọc tài khoản đích, chặn tự thao tác trên chính mình (RP-05) và kiểm `updatedAt` đã đọc. */
export async function loadTarget(tx: Tx, actor: Actor, userId: string, updatedAt: string) {
  const user = await tx.user.findUnique({ where: { id: userId }, select: { id: true, status: true, updatedAt: true } })
  if (!user) throw notFound()
  if (actor.user?.id === userId) throw forbidden('Đây là tài khoản của bạn nên bạn nhờ một bạn khác làm giúp nhé.')
  if (new Date(updatedAt).getTime() !== user.updatedAt.getTime()) {
    throw conflict('Tài khoản này vừa được người khác cập nhật. Bạn tải lại trang rồi thử lại nhé.')
  }
  return user
}

/** Bước chuyển sai sơ đồ trạng thái tài khoản (PRD §9.2) → 409 (BR-16). */
function assertFrom(status: AccountStatus, allowed: readonly AccountStatus[], message: string) {
  if (!allowed.includes(status)) throw conflict(message)
}

const accountAudit = (action: string, userId: string, extra: { reason?: string; incidentId?: string | null; metadata?: object } = {}) => ({
  action: action as (typeof AUDIT_ACTIONS)[keyof typeof AUDIT_ACTIONS],
  targetType: 'USER',
  targetId: userId,
  category: AuditCategory.SECURITY,
  result: AuditResult.SUCCESS,
  reason: extra.reason ?? null,
  incidentId: extra.incidentId ?? null,
  metadata: (extra.metadata ?? null) as Record<string, unknown> | null,
})

/**
 * Khóa (FLOW-11): chặn đăng nhập, thu hồi mọi phiên ngay. BOARD khóa được; TECH_ADMIN chỉ theo quyền INCIDENT:
 * bắt buộc mã sự cố + lý do, nhật ký ghi incidentId.
 */
export async function lockAccount(actor: Actor, userId: string, input: unknown, options: Options) {
  const isBoard = !!actor.user && hasRole(actor.user, 'BOARD')
  const body = actionBase
    .extend({ incidentId: isBoard ? incidentIdSchema.optional() : incidentIdSchema })
    .parse(input ?? {})
  const now = options.now ?? new Date()
  return db.$transaction(async (tx) => {
    const user = await loadTarget(tx, actor, userId, body.updatedAt)
    const lockable = ['PENDING_ACTIVATION', 'ACTIVE'] as const
    const message = 'Tài khoản này đã khóa hoặc đã ngừng hoạt động rồi nên không cần khóa nữa.'
    assertFrom(user.status, lockable, message)
    if (options.enforcePrivilegedMinimum) await assertPrivilegedMinimum(tx, userId)
    await transitionAccount(tx, userId, lockable, { status: 'LOCKED', lockedAt: now, lockReason: body.reason, lockedById: actor.user?.id ?? null }, message)
    const revokedSessions = await revokeAllSessions(tx, userId, now)
    await audit(
      actor,
      accountAudit(AUDIT_ACTIONS.ACCOUNT_LOCK, userId, {
        reason: body.reason,
        incidentId: body.incidentId ?? null,
        metadata: { revokedSessions },
      }),
      tx,
    )
  })
}

/** Mở khóa: LOCKED → ACTIVE; không khôi phục phiên cũ, người dùng phải đăng nhập lại. Chỉ BOARD. */
export async function unlockAccount(actor: Actor, userId: string, input: unknown) {
  const body = actionBase.parse(input ?? {})
  return db.$transaction(async (tx) => {
    const user = await loadTarget(tx, actor, userId, body.updatedAt)
    assertFrom(user.status, ['LOCKED'], 'Tài khoản này hiện không bị khóa nên không cần mở khóa.')
    await transitionAccount(
      tx,
      userId,
      ['LOCKED'],
      { status: 'ACTIVE', failedLoginAttempts: 0, lockoutUntil: null, lockedAt: null, lockReason: null, lockedById: null },
      'Tài khoản này hiện không bị khóa nên không cần mở khóa.',
    )
    await audit(actor, accountAudit(AUDIT_ACTIONS.ACCOUNT_UNLOCK, userId, { reason: body.reason }), tx)
  })
}

/**
 * Cấp lại mật khẩu tạm 72 giờ (FLOW-11 bước 6): thu hồi mọi phiên; lần đăng nhập sau phải đổi mật khẩu (A4).
 * Trả mật khẩu tạm để hiện MỘT lần cho BOARD; không gửi email. Lý do không bắt buộc. Chỉ BOARD.
 */
export async function resetTemporaryPassword(actor: Actor, userId: string, input: unknown, options: Options) {
  const body = actionBase.extend({ reason: reasonSchema.optional() }).parse(input ?? {})
  return db.$transaction(async (tx) => {
    const user = await loadTarget(tx, actor, userId, body.updatedAt)
    // Đang khóa thì mật khẩu mới cũng không vào được, mà hạn 72 giờ vẫn chạy.
    assertFrom(user.status, ['PENDING_ACTIVATION', 'ACTIVE'], user.status === 'LOCKED' ? 'Bạn mở khóa tài khoản trước, rồi cấp lại mật khẩu nhé.' : 'Tài khoản này đã ngừng hoạt động rồi.')
    return reissueTemporaryPassword(tx, actor, userId, body.reason, options.now)
  })
}

/**
 * Đặt mật khẩu tạm mới 72 giờ, thu hồi mọi phiên, ghi audit (không ghi mật khẩu). Trả mật khẩu tạm để hiện một lần.
 * Dùng trong transaction của nghiệp vụ: trang quản trị (A5) và lệnh bootstrap (A7).
 */
export async function reissueTemporaryPassword(tx: Tx, actor: AuditRequestLike, userId: string, reason: string | undefined, now = new Date()) {
  const { password: temporaryPassword, fields } = await newTemporaryPassword(now)
  // Có điều kiện trạng thái: tài khoản vừa bị ngừng hoạt động bởi thao tác khác thì 409, không ghi đè.
  await transitionAccount(tx, userId, ['PENDING_ACTIVATION', 'ACTIVE', 'LOCKED'], fields, 'Tài khoản này đã ngừng hoạt động rồi.')
  const revokedSessions = await revokeAllSessions(tx, userId, now)
  await audit(actor, accountAudit(AUDIT_ACTIONS.ACCOUNT_RESET_PASSWORD, userId, { ...(reason ? { reason } : {}), metadata: { revokedSessions } }), tx)
  return { temporaryPassword, expiresAt: fields.temporaryPasswordExpiresAt }
}

/** Ngừng hoạt động từ trang quản trị. Chỉ BOARD. */
export async function deactivateFromAdmin(actor: Actor, userId: string, input: unknown, options: Options) {
  const body = actionBase.parse(input ?? {})
  return db.$transaction(async (tx) => {
    await loadTarget(tx, actor, userId, body.updatedAt)
    await deactivateAccount(
      tx,
      actor,
      userId,
      { reason: body.reason, enforcePrivilegedMinimum: options.enforcePrivilegedMinimum },
      options.now,
    )
  })
}

/** Thu hồi toàn bộ phiên (BOARD, TECH_ADMIN). Lý do không bắt buộc. Thu hồi phiên của chính mình được phép. */
export async function revokeSessionsFromAdmin(actor: Actor, userId: string, input: unknown) {
  const body = z.object({ reason: reasonSchema.optional() }).parse(input ?? {})
  return db.$transaction(async (tx) => {
    const user = await tx.user.findUnique({ where: { id: userId }, select: { id: true } })
    if (!user) throw notFound()
    const revokedSessions = await revokeAllSessions(tx, userId, new Date())
    await audit(
      actor,
      accountAudit(AUDIT_ACTIONS.ACCOUNT_REVOKE_SESSION, userId, {
        ...(body.reason ? { reason: body.reason } : {}),
        metadata: { revokedSessions },
      }),
      tx,
    )
    return { revokedSessions }
  })
}

/** Đăng xuất cả CLB khi có sự cố (BOARD, TECH_ADMIN), gồm cả người bấm. */
export async function revokeEverySession(actor: Actor, input: unknown, now = new Date()) {
  const body = z.object({ reason: reasonSchema.optional() }).parse(input ?? {})
  return db.$transaction(async (tx) => {
    const online = await tx.session.groupBy({ by: ['userId'], where: activeSessionWhere(now) })
    const { count } = await tx.session.updateMany({ where: { revokedAt: null }, data: { revokedAt: now } })
    await dropPasswordLinks(tx)
    const result = { users: online.length, sessions: count }
    await audit(
      actor,
      {
        action: AUDIT_ACTIONS.ACCOUNT_REVOKE_SESSION,
        targetType: 'SESSION',
        category: AuditCategory.SECURITY,
        result: AuditResult.SUCCESS,
        reason: body.reason ?? null,
        metadata: result,
      },
      tx,
    )
    return result
  })
}

// ─── ĐỌC DỮ LIỆU THEO VAI TRÒ ───────────────────────────────────────────────
// BOARD thấy thông tin nghiệp vụ, TECH_ADMIN thấy trạng thái kỹ thuật (Vai trò & quyền §8.2). Hai bên cùng thấy lần cuối
// vào và đã bật 2 bước hay chưa; IP, trình duyệt, số lần nhập sai chỉ TECH_ADMIN thấy.

/** Vai đang có, kèm chức danh, để hiện cạnh tên. */
const currentRoles = {
  where: { status: { in: ['PENDING', 'ACTIVE'] } },
  orderBy: { role: 'desc' },
  select: { role: true, status: true, position: true, department: { select: { name: true } }, expiresAt: true },
} satisfies Prisma.User$rolesArgs

const activeSessionWhere = (now: Date) => ({
  revokedAt: null,
  lastActiveAt: { gt: new Date(now.getTime() - SESSION_IDLE_MS) },
  createdAt: { gt: new Date(now.getTime() - SESSION_MAX_MS) },
})

export async function listAccounts(viewer: AuthUser, query: unknown, now = new Date()) {
  const params = listQuery.parse(query)
  const board = hasRole(viewer, 'BOARD')
  const where: Prisma.UserWhereInput = {
    ...(params.status ? { status: params.status } : {}),
    ...(params.q ? { id: { in: await idsWith(Prisma.sql`users t`, Prisma.sql`concat_ws(' ', t.username, t."fullName")`, params.q) } } : {}),
  }
  const [rows, total] = await db.$transaction([
    db.user.findMany({
      where,
      orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
      ...pageArgs(params),
      select: {
        id: true,
        username: true,
        fullName: true,
        status: true,
        updatedAt: true,
        totpEnabledAt: true,
        avatarUrl: board,
        email: board,
        phoneNumber: board,
        cohort: board,
        mustChangePassword: board,
        department: board ? { select: { id: true, name: true } } : false,
        roles: board ? currentRoles : false,
        failedLoginAttempts: !board,
        lockoutUntil: !board,
        _count: board ? false : { select: { sessions: { where: activeSessionWhere(now) } } },
      },
    }),
    db.user.count({ where }),
  ])
  // Phiên cũ chỉ bị đánh dấu thu hồi nên lần hoạt động cuối của phiên mới nhất chính là lần cuối vào.
  const seen = await db.session.groupBy({ by: ['userId'], where: { userId: { in: rows.map((row) => row.id) } }, _max: { lastActiveAt: true } })
  const lastSeen = new Map(seen.map((row) => [row.userId, row._max.lastActiveAt]))
  const items = rows.map(({ _count, totpEnabledAt, ...row }) => ({
    ...row,
    twoFactorEnabled: totpEnabledAt !== null,
    lastSeenAt: lastSeen.get(row.id) ?? null,
    ...(_count ? { activeSessions: _count.sessions } : {}),
  }))
  return toPage(items, total, params)
}

export async function getAccount(viewer: AuthUser, userId: string, now = new Date()) {
  const board = hasRole(viewer, 'BOARD')
  const user = await db.user.findUnique({
    where: { id: userId },
    select: {
      id: true,
      username: true,
      fullName: true,
      status: true,
      createdAt: true,
      updatedAt: true,
      totpEnabledAt: true,
      ...(board
        ? {
            email: true,
            avatarUrl: true,
            phoneNumber: true,
            lockedAt: true,
            lockReason: true,
            lockedBy: { select: { fullName: true } },
            twoFactorResets: { where: { status: 'PENDING' }, select: { id: true } },
            memberStatus: true,
            department: { select: { id: true, name: true } },
            mustChangePassword: true,
            isTemporaryPassword: true,
            temporaryPasswordExpiresAt: true,
            passwordChangedAt: true,
            deactivatedAt: true,
            roles: currentRoles,
          }
        : {
            failedLoginAttempts: true,
            lockoutUntil: true,
            passwordChangedAt: true,
            sessions: {
              where: activeSessionWhere(now),
              orderBy: { lastActiveAt: 'desc' },
              select: { id: true, createdAt: true, lastActiveAt: true, ipAddress: true, userAgent: true, twoFactorVerified: true },
            },
          }),
    },
  })
  if (!user) throw notFound()
  const { totpEnabledAt, ...account } = user
  return { ...account, twoFactorEnabled: totpEnabledAt !== null }
}

export async function listActiveDepartments() {
  return db.department.findMany({ where: { status: 'ACTIVE' }, orderBy: [{ order: 'asc' }, { name: 'asc' }], select: { id: true, name: true } })
}
