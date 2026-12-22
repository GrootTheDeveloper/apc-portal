import { setTimeout as delay } from 'node:timers/promises'

import { z } from 'zod'

import { db } from '../../db/client.js'
import { AppError, conflict, rateLimited, unauthenticated } from '../../lib/errors.js'
import { hashPassword, verifyPassword } from '../../lib/password.js'
import { activeRoleWhere, privilegedRoleWhere } from '../accounts/privileged.js'
import { AUDIT_ACTIONS, audit, type AuditActionName, AuditCategory, type AuditRequestLike, AuditResult } from '../audit/service.js'
import { fieldError, newPasswordSchema, PASSWORD_MAX, passwordString } from './password-policy.js'
import { type AuthUser, canPublishWeb, type RoleGrant } from './rbac.js'

/** Vai trò đặc quyền chỉ có hiệu lực khi phiên đã nhập mã 2 lớp (RP-13, BR-19). */
const PRIVILEGED_ROLES = new Set(['BOARD', 'TECH_ADMIN'])

/**
 * Dựng `request.user` từ database (docs/06 mục 5, quyết định 3). Hook đọc phiên (A2) gọi hàm này.
 * `roles` = `{ role: 'MEMBER', departmentId: <ban của người dùng> }` + các dòng user_roles có trạng thái ACTIVE,
 * đã tới `startsAt` và chưa qua `expiresAt` (dòng quá hạn không tính dù chưa chuyển EXPIRED).
 * Phiên chưa `twoFactorVerified` thì bỏ BOARD, TECH_ADMIN (Vai trò & quyền mục 12.1); còn thiếu bước 2 lớp thì gắn
 * `pendingTwoFactor`, cùng luật với `twoFactorStep`.
 * Tài khoản bị khóa hoặc ngừng hoạt động trả về null, kể cả khi phiên cũ chưa hết hạn (mục 12.5).
 */
export async function loadAuthUser(
  userId: string,
  session: { twoFactorVerified: boolean },
  now = new Date(),
): Promise<AuthUser | null> {
  const user = await db.user.findUnique({
    where: { id: userId },
    select: {
      id: true,
      status: true,
      memberStatus: true,
      mustChangePassword: true,
      departmentId: true,
      totpEnabledAt: true,
      roles: {
        where: { OR: [activeRoleWhere(now), privilegedRoleWhere(now)] },
        select: { role: true, status: true, departmentId: true, department: { select: { code: true } } },
      },
    },
  })
  if (!user || user.status === 'LOCKED' || user.status === 'INACTIVE') return null

  const stored = user.roles.filter(
    (grant) => grant.status === 'ACTIVE' && grant.role !== 'MEMBER' && (session.twoFactorVerified || !PRIVILEGED_ROLES.has(grant.role)),
  )
  const roles: RoleGrant[] = [
    { role: 'MEMBER', departmentId: user.departmentId },
    ...stored.map((grant) => ({
      role: grant.role,
      departmentId: grant.departmentId,
      ...(grant.department ? { departmentCode: grant.department.code } : {}),
    })),
  ]
  // Chờ kích hoạt hoặc đang dùng mật khẩu tạm (kể cả tài khoản ACTIVE vừa được cấp lại mật khẩu tạm ở A5):
  // chỉ được gọi /auth/me, /auth/logout, /auth/activate (FLOW-09 bước 2).
  const pending = user.status === 'PENDING_ACTIVATION' || user.mustChangePassword
  const pendingTwoFactor = user.totpEnabledAt ? !session.twoFactorVerified : user.roles.some((grant) => PRIVILEGED_ROLES.has(grant.role))
  return {
    id: user.id,
    departmentId: user.departmentId,
    roles,
    ...(pending ? { pendingActivation: true as const } : {}),
    ...(user.memberStatus === 'ALUMNI' ? { alumni: true as const } : {}),
    ...(pendingTwoFactor ? { pendingTwoFactor: true as const } : {}),
  }
}

// ĐĂNG NHẬP (A2) ─────────────────────────────────────────────────────────────

// Khi đăng nhập chỉ chặn độ dài tối đa (tránh băm chuỗi quá dài); mật khẩu ngắn vẫn đi đường "sai mật khẩu".
// Mật khẩu chuẩn hóa NFC ngay trong schema. Giới hạn rộng hơn PASSWORD_MAX (đếm theo ký tự) vì Zod đếm theo
// đơn vị UTF-16: 128 ký tự ngoài BMP (emoji) dài 256 đơn vị nhưng vẫn là mật khẩu hợp lệ.
export const LOGIN_PASSWORD_MAX = PASSWORD_MAX * 4
export const loginSchema = z.object({
  // Email, hoặc tên đăng nhập cũ. Cả hai đều lưu chữ thường nên gõ hoa hay thường đều khớp.
  username: z.string().trim().toLowerCase().min(1).max(254),
  password: passwordString(LOGIN_PASSWORD_MAX).pipe(z.string().min(1)),
})

export const MAX_FAILED_LOGINS = 5
export const LOCKOUT_MS = 15 * 60 * 1000

// Không có tài khoản, sai mật khẩu, tài khoản đang bị chặn tạm thời, bị khóa: cùng một phản hồi (SEC-08).
const invalidCredentials = () =>
  unauthenticated('Email hoặc mật khẩu chưa khớp, bạn kiểm tra lại nhé. Nếu dùng mật khẩu tạm, bạn chép rồi dán nguyên từ tin nhắn Zalo.')
const TEMPORARY_PASSWORD_EXPIRED = 'Mật khẩu tạm này đã quá 72 giờ nên hết hạn rồi. Bạn nhắn CLB để tụi mình gửi mật khẩu mới nhé.'

const temporaryPasswordExpired = (user: { isTemporaryPassword: boolean; temporaryPasswordExpiresAt: Date | null }, now: Date) =>
  user.isTemporaryPassword && user.temporaryPasswordExpiresAt !== null && user.temporaryPasswordExpiresAt <= now

/** Câu 429 khi đang bị chặn; chỉ dùng ở những nơi người gọi đã đăng nhập. */
export const lockedOut = () => rateLimited('Bạn nhập sai nhiều lần quá rồi. Bạn đợi 15 phút rồi thử lại nhé.', LOCKOUT_MS / 1000)

// Bộ đếm viết bằng SQL thẳng để không đổi `updatedAt`: nếu đổi thì quản trị viên đang mở trang tài khoản gặp 409 (STATE-09)
// dù không ai sửa gì. Mọi nơi kiểm mật khẩu và mã 2 lớp dùng chung bộ đếm này.

/**
 * Tính một lượt thử TRƯỚC khi so mật khẩu hoặc mã, để gửi dồn cùng lúc cũng chỉ được thử MAX_FAILED_LOGINS lần. Trả về đây
 * là lượt thứ mấy, đủ MAX_FAILED_LOGINS thì chặn luôn LOCKOUT_MS; null: tài khoản đang bị chặn, không được so nữa.
 * So đúng thì gọi `clearAttempts` hoặc `refundAttempt`.
 */
export async function countAttempt(userId: string, now: Date): Promise<number | null> {
  const until = new Date(now.getTime() + LOCKOUT_MS)
  const [row] = await db.$queryRaw<{ attempt: number }[]>`
    UPDATE users SET
      "failedLoginAttempts" = CASE WHEN "lockoutUntil" IS NULL THEN "failedLoginAttempts" + 1 ELSE 1 END,
      "lockoutUntil" = CASE WHEN "lockoutUntil" IS NULL AND "failedLoginAttempts" + 1 >= ${MAX_FAILED_LOGINS}::int
        THEN ${until}::timestamptz AT TIME ZONE 'UTC' END
    WHERE id = ${userId} AND ("lockoutUntil" IS NULL OR "lockoutUntil" <= ${now}::timestamptz AT TIME ZONE 'UTC')
    RETURNING "failedLoginAttempts" AS attempt`
  return row?.attempt ?? null
}

/** Xóa bộ đếm khi đã chứng minh đủ là chính chủ. */
export const clearAttempts = (userId: string) =>
  db.$executeRaw`UPDATE users SET "failedLoginAttempts" = 0, "lockoutUntil" = NULL WHERE id = ${userId}`

/** Trả lại đúng một lượt, giữ các lượt sai trước đó; lượt này vừa làm tài khoản bị chặn thì mở chặn. */
export const refundAttempt = (userId: string) =>
  db.$executeRaw`UPDATE users SET "failedLoginAttempts" = "failedLoginAttempts" - 1, "lockoutUntil" = NULL WHERE id = ${userId} AND "failedLoginAttempts" > 0`

/** Lý do ghi nhật ký của một lượt sai; lượt làm tài khoản bị chặn thì nói rõ. */
export const failureReason = (reason: string, attempt: number) =>
  attempt >= MAX_FAILED_LOGINS ? `${reason}, tài khoản bị chặn 15 phút` : reason

/** Nhật ký một lượt nhập sai mật khẩu hoặc mã của người đang đăng nhập. Không ghi chữ người dùng gõ. */
export const auditFailedAttempt = (actor: AuditRequestLike, action: AuditActionName, userId: string, reason: string) =>
  audit(actor, { action, targetType: 'USER', targetId: userId, category: AuditCategory.SECURITY, result: AuditResult.FAILURE, reason })

/**
 * Hỏi lại mật khẩu của người đang đăng nhập: đang bị chặn thì 429, sai thì tính một lượt sai và trả 422 ở ô `field`.
 * `trail`: ai đang làm việc gì, để lượt sai có trong nhật ký.
 */
export async function requirePassword(
  user: { id: string; passwordHash: string },
  password: string,
  field: string,
  now = new Date(),
  trail?: { actor: AuditRequestLike; action: AuditActionName },
) {
  const failed = (reason: string) => trail && auditFailedAttempt(trail.actor, trail.action, user.id, reason)
  const attempt = await countAttempt(user.id, now)
  if (attempt === null) {
    await failed('Tài khoản đang bị chặn tạm thời')
    throw lockedOut()
  }
  if (await verifyPassword(user.passwordHash, password)) {
    await refundAttempt(user.id)
    return
  }
  await failed(failureReason('Sai mật khẩu khi hỏi lại', attempt))
  throw fieldError(field, 'Mật khẩu hiện tại không đúng, bạn thử lại nhé.')
}

// Băm giả để thời gian trả lời khi không có tài khoản giống khi sai mật khẩu. Tính sẵn lúc nạp module, nếu không thì
// lần gọi đầu tiên chậm gấp đôi.
const dummyHash = hashPassword('mat-khau-gia-de-can-bang-thoi-gian')

// Mọi lần đăng nhập hỏng trả lời không sớm hơn mốc này, để thời gian không lộ email nào có tài khoản (SEC-08).
const FAILED_LOGIN_MS = 150

/**
 * Kiểm tra mật khẩu và trả về id tài khoản (SEC-05, SEC-08). Sai 5 lần liên tiếp thì chặn 15 phút;
 * trong lúc bị chặn, đúng mật khẩu vẫn nhận cùng một câu lỗi chung.
 */
export async function verifyLogin(actor: AuditRequestLike, input: z.infer<typeof loginSchema>, now = new Date()) {
  const earliest = delay(FAILED_LOGIN_MS)
  // Không ghi chữ người dùng gõ: có người gõ nhầm mật khẩu vào ô email.
  const refused = async (userId: string | null, reason: string, error = invalidCredentials()) => {
    await audit(actor, {
      action: AUDIT_ACTIONS.AUTH_LOGIN,
      targetType: 'USER',
      targetId: userId,
      category: AuditCategory.SECURITY,
      result: AuditResult.FAILURE,
      reason,
    })
    await earliest
    return error
  }

  const user = await db.user.findUnique({
    // Tên đăng nhập không bao giờ chứa @ nên không nhầm được với email.
    where: input.username.includes('@') ? { email: input.username } : { username: input.username },
    select: {
      id: true,
      passwordHash: true,
      status: true,
      isTemporaryPassword: true,
      temporaryPasswordExpiresAt: true,
      totpEnabledAt: true,
    },
  })
  const attempt = user && (await countAttempt(user.id, now))

  if (!user || attempt === null) {
    // Vẫn băm để thời gian phản hồi giống khi tài khoản tồn tại.
    await verifyPassword(await dummyHash, input.password)
    throw await refused(user?.id ?? null, user ? 'Tài khoản đang bị chặn tạm thời' : 'Không có tài khoản này')
  }
  if (!(await verifyPassword(user.passwordHash, input.password))) {
    throw await refused(user.id, failureReason('Sai mật khẩu', attempt))
  }
  // Tài khoản còn bước nhập mã thì chỉ trả lại lượt này: xóa cả bộ đếm thì người biết mật khẩu cứ đăng nhập lại là dò mã
  // tiếp được. Nhập đúng mã mới xóa (verifyTwoFactorChallenge).
  await (user.totpEnabledAt ? refundAttempt(user.id) : clearAttempts(user.id))

  // Tài khoản khóa/ngừng hoạt động: không tạo phiên, vẫn báo chung (FLOW-10).
  if (user.status === 'LOCKED' || user.status === 'INACTIVE') {
    throw await refused(user.id, 'Tài khoản đã khóa hoặc ngừng hoạt động')
  }
  // Mật khẩu tạm quá 72 giờ (BR-04, FLOW-09). Tới đây mật khẩu đã đúng nên nói rõ được; web nhận ra nhờ mã lỗi riêng.
  if (temporaryPasswordExpired(user, now)) {
    throw await refused(user.id, 'Mật khẩu tạm đã hết hạn', new AppError(401, 'temporary_password_expired', TEMPORARY_PASSWORD_EXPIRED))
  }
  return user.id
}

/**
 * Bước 2 lớp web cần đưa người dùng tới (Sitemap mục 6.2, 11.1):
 * - `verify`: đã bật 2 lớp nhưng phiên này chưa nhập mã → `/account/two-factor`.
 * - `setup`: có BOARD/TECH_ADMIN (ACTIVE hoặc PENDING) mà chưa bật 2 lớp → `/account/setup-two-factor`.
 * - `regenerate`: vừa đăng nhập bằng mã khôi phục, bộ mã cũ đã hết hiệu lực → `/account/recovery-codes` (FLOW-27).
 * - `null`: không cần.
 */
export type TwoFactorStep = 'setup' | 'verify' | 'regenerate' | null

export async function twoFactorStep(userId: string, sessionVerified: boolean, now: Date): Promise<TwoFactorStep> {
  const [user, privileged] = await Promise.all([
    db.user.findUniqueOrThrow({
      where: { id: userId },
      select: { totpEnabledAt: true, _count: { select: { recoveryCodes: { where: { usedAt: null } } } } },
    }),
    db.userRole.count({ where: { userId, ...privilegedRoleWhere(now) } }),
  ])
  if (user.totpEnabledAt) {
    if (!sessionVerified) return 'verify'
    return user._count.recoveryCodes === 0 ? 'regenerate' : null
  }
  return privileged > 0 ? 'setup' : null
}

/** Thông tin trả về cho web ở /auth/login và /auth/me. Không bao giờ chứa passwordHash hay totpSecret. */
export async function getMe(user: AuthUser, session: { twoFactorVerified: boolean }, now = new Date()) {
  const profile = await db.user.findUniqueOrThrow({
    where: { id: user.id },
    select: {
      username: true,
      email: true,
      fullName: true,
      avatarUrl: true,
      department: { select: { name: true } },
      status: true,
      mustChangePassword: true,
      totpEnabledAt: true,
      roles: {
        where: privilegedRoleWhere(now),
        select: { role: true },
        orderBy: { role: 'asc' },
      },
    },
  })
  const twoFactor = await twoFactorStep(user.id, session.twoFactorVerified, now)
  const twoFactorEnabled = Boolean(profile.totpEnabledAt)

  return {
    id: user.id,
    departmentId: user.departmentId,
    roles: user.roles,
    canPublishWeb: canPublishWeb(user),
    username: profile.username,
    email: profile.email,
    fullName: profile.fullName,
    avatarUrl: profile.avatarUrl,
    departmentName: profile.department?.name ?? null,
    status: profile.status,
    mustChangePassword: profile.mustChangePassword,
    twoFactorEnabled,
    twoFactorVerified: session.twoFactorVerified,
    hasPrivilegedRole: profile.roles.length > 0,
    // Vai đòi xác minh 2 bước, kể cả đang chờ bật: để màn thiết lập gọi đúng tên vai, không dùng để kiểm quyền.
    privilegedRole: profile.roles[0]?.role ?? null,
    twoFactor,
  }
}

// KÍCH HOẠT & ĐỔI MẬT KHẨU (A4) ──────────────────────────────────────────────

const currentPasswordSchema = z.object({ currentPassword: passwordString(1024).pipe(z.string().min(1)) })

const passwordAudit = (
  action: typeof AUDIT_ACTIONS.AUTH_ACTIVATE | typeof AUDIT_ACTIONS.AUTH_PASSWORD_CHANGE,
  userId: string,
  revokedSessions: number,
) => ({
  action,
  targetType: 'USER',
  targetId: userId,
  category: AuditCategory.SECURITY,
  result: AuditResult.SUCCESS,
  metadata: { revokedSessions },
})

// Trong lúc băm mật khẩu mới, Ban Chủ nhiệm có thể vừa khóa tài khoản hoặc cấp mật khẩu tạm khác: không được ghi đè.
const CHANGED_MEANWHILE = 'Tài khoản của bạn vừa có thay đổi nên mật khẩu mới chưa được lưu. Bạn đăng nhập lại giúp tụi mình nhé.'

/**
 * Đổi mật khẩu tạm thành mật khẩu riêng (FLOW-09). Kích hoạt xong: ACTIVE, bỏ cờ mật khẩu tạm, ghi
 * passwordChangedAt, thu hồi MỌI phiên (route cấp phiên mới ngay sau đó) và ghi audit. Lỗi thì không đổi gì.
 */
export async function activateAccount(actor: AuditRequestLike, userId: string, input: unknown, now = new Date()) {
  const user = await db.user.findUniqueOrThrow({
    where: { id: userId },
    select: {
      username: true,
      email: true,
      passwordHash: true,
      status: true,
      mustChangePassword: true,
      isTemporaryPassword: true,
      temporaryPasswordExpiresAt: true,
    },
  })
  if (user.status !== 'PENDING_ACTIVATION' && !user.mustChangePassword) throw conflict('Tài khoản này đã có mật khẩu riêng rồi, bạn đăng nhập bằng mật khẩu đó nhé.')
  if (temporaryPasswordExpired(user, now)) throw new AppError(403, 'temporary_password_expired', TEMPORARY_PASSWORD_EXPIRED)

  const { newPassword } = newPasswordSchema(user).parse(input)
  if (await verifyPassword(user.passwordHash, newPassword)) {
    throw fieldError('newPassword', 'Bạn chọn mật khẩu khác mật khẩu tạm nhé.')
  }

  const passwordHash = await hashPassword(newPassword)
  await db.$transaction(async (tx) => {
    const saved = await tx.user.updateMany({
      where: { id: userId, passwordHash: user.passwordHash, status: { in: ['PENDING_ACTIVATION', 'ACTIVE'] } },
      data: {
        passwordHash,
        // Chuyển PENDING_ACTIVATION → ACTIVE; tài khoản ACTIVE bị buộc đổi mật khẩu thì giữ ACTIVE.
        status: 'ACTIVE',
        mustChangePassword: false,
        isTemporaryPassword: false,
        temporaryPasswordExpiresAt: null,
        passwordChangedAt: now,
      },
    })
    if (saved.count === 0) throw conflict(CHANGED_MEANWHILE)
    const { count } = await tx.session.updateMany({ where: { userId, revokedAt: null }, data: { revokedAt: now } })
    await audit(actor, passwordAudit(AUDIT_ACTIONS.AUTH_ACTIVATE, userId, count), tx)
  })
}

/**
 * Thành viên tự đổi mật khẩu (FLOW-10): phải đúng mật khẩu hiện tại; xong thì thu hồi mọi phiên KHÁC,
 * giữ phiên đang dùng, ghi audit. Sai mật khẩu hiện tại hoặc mật khẩu mới không đạt thì mật khẩu cũ vẫn dùng được.
 * Sai mật khẩu hiện tại tính chung bộ đếm với đăng nhập (SEC-05): sai 5 lần thì chặn 15 phút (429), để người
 * lấy được phiên cũng không dò được mật khẩu.
 */
export async function changePassword(actor: AuditRequestLike, userId: string, currentSessionId: string, input: unknown, now = new Date()) {
  const user = await db.user.findUniqueOrThrow({
    where: { id: userId },
    select: { id: true, username: true, email: true, passwordHash: true },
  })
  const { currentPassword } = currentPasswordSchema.parse(input)
  const { newPassword } = newPasswordSchema(user).parse(input)
  await requirePassword(user, currentPassword, 'currentPassword', now, { actor, action: AUDIT_ACTIONS.AUTH_PASSWORD_CHANGE })
  if (newPassword === currentPassword) throw fieldError('newPassword', 'Bạn chọn mật khẩu khác mật khẩu đang dùng nhé.')

  const passwordHash = await hashPassword(newPassword)
  await db.$transaction(async (tx) => {
    const saved = await tx.user.updateMany({
      where: { id: userId, passwordHash: user.passwordHash, status: 'ACTIVE' },
      data: {
        passwordHash,
        passwordChangedAt: now,
        // Đặt được mật khẩu riêng thì không còn là mật khẩu tạm; xóa luôn bộ đếm sai.
        mustChangePassword: false,
        isTemporaryPassword: false,
        temporaryPasswordExpiresAt: null,
        failedLoginAttempts: 0,
        lockoutUntil: null,
      },
    })
    if (saved.count === 0) throw conflict(CHANGED_MEANWHILE)
    const { count } = await tx.session.updateMany({
      where: { userId, revokedAt: null, id: { not: currentSessionId } },
      data: { revokedAt: now },
    })
    await audit(actor, passwordAudit(AUDIT_ACTIONS.AUTH_PASSWORD_CHANGE, userId, count), tx)
  })
}
