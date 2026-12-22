import { z } from 'zod'

import { db } from '../../db/client.js'
import { AppError, conflict, forbidden, rateLimited, unauthenticated } from '../../lib/errors.js'
import { hashPassword, verifyPassword } from '../../lib/password.js'
import { activeRoleWhere, effectiveRoleWindow } from '../accounts/privileged.js'
import { AUDIT_ACTIONS, audit, AuditCategory, type AuditRequestLike, AuditResult } from '../audit/service.js'
import { fieldError, newPasswordSchema, PASSWORD_MAX, passwordString } from './password-policy.js'
import { type AuthUser, canPublishWeb, type RoleGrant } from './rbac.js'

/** Vai trò đặc quyền chỉ có hiệu lực khi phiên đã nhập mã 2 lớp (RP-13, BR-19). */
const PRIVILEGED_ROLES = new Set(['BOARD', 'TECH_ADMIN'])

/**
 * Dựng `request.user` từ database (docs/06 mục 5, quyết định 3). Hook đọc phiên (A2) gọi hàm này.
 * `roles` = `{ role: 'MEMBER', departmentId: <ban của người dùng> }` + các dòng user_roles có trạng thái ACTIVE,
 * đã tới `startsAt` và chưa qua `expiresAt` (dòng quá hạn không tính dù chưa chuyển EXPIRED).
 * Phiên chưa `twoFactorVerified` thì bỏ BOARD, TECH_ADMIN (Vai trò & quyền mục 12.1).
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
      roles: {
        where: activeRoleWhere(now),
        select: { role: true, departmentId: true, department: { select: { code: true } } },
      },
    },
  })
  if (!user || user.status === 'LOCKED' || user.status === 'INACTIVE') return null

  const stored = user.roles.filter(
    (grant) => grant.role !== 'MEMBER' && (session.twoFactorVerified || !PRIVILEGED_ROLES.has(grant.role)),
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
  return {
    id: user.id,
    departmentId: user.departmentId,
    roles,
    ...(pending ? { pendingActivation: true as const } : {}),
    ...(user.memberStatus === 'ALUMNI' ? { alumni: true as const } : {}),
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

/** Câu 429 khi đang bị chặn; chỉ dùng ở những nơi người gọi đã đăng nhập. */
export const lockedOut = () => rateLimited('Bạn nhập sai nhiều lần quá rồi. Bạn đợi 15 phút rồi thử lại nhé.', LOCKOUT_MS / 1000)

/**
 * Cộng một lần nhập sai mật khẩu hoặc mã 2 lớp và trả về đây là lần thứ mấy (Infinity: một lượt chạy song song vừa làm
 * tài khoản bị chặn); đủ MAX_FAILED_LOGINS lần thì chặn LOCKOUT_MS. Mọi nơi kiểm mật khẩu và mã 2 lớp dùng chung một bộ đếm.
 */
export async function recordFailedAttempt(userId: string, now: Date): Promise<number> {
  const [counted] = await db.user.updateManyAndReturn({
    where: { id: userId, OR: [{ lockoutUntil: null }, { lockoutUntil: { lte: now } }] },
    data: { failedLoginAttempts: { increment: 1 } },
    select: { failedLoginAttempts: true },
  })
  if (!counted) return Infinity
  if (counted.failedLoginAttempts >= MAX_FAILED_LOGINS) {
    await db.user.update({
      where: { id: userId },
      data: { failedLoginAttempts: 0, lockoutUntil: new Date(now.getTime() + LOCKOUT_MS) },
    })
  }
  return counted.failedLoginAttempts
}

/** Hỏi lại mật khẩu của người đang đăng nhập: đang bị chặn thì 429, sai thì tính một lượt sai và trả 422 ở ô `field`. */
export async function requirePassword(
  user: { id: string; passwordHash: string; lockoutUntil: Date | null },
  password: string,
  field: string,
  now = new Date(),
) {
  if (user.lockoutUntil && user.lockoutUntil > now) throw lockedOut()
  if (await verifyPassword(user.passwordHash, password)) return
  await recordFailedAttempt(user.id, now)
  throw fieldError(field, 'Mật khẩu hiện tại không đúng, bạn thử lại nhé.')
}

// Băm giả để thời gian trả lời khi không có tài khoản giống khi sai mật khẩu. Tính sẵn lúc nạp module, nếu không thì
// lần gọi đầu tiên chậm gấp đôi.
const dummyHash = hashPassword('mat-khau-gia-de-can-bang-thoi-gian')

/** Dấu vết lần đăng nhập hỏng. Không ghi chữ người dùng gõ: có người gõ nhầm mật khẩu vào ô email. */
const auditFailedLogin = (actor: AuditRequestLike, userId: string | null, reason: string) =>
  audit(actor, {
    action: AUDIT_ACTIONS.AUTH_LOGIN,
    targetType: 'USER',
    targetId: userId,
    category: AuditCategory.SECURITY,
    result: AuditResult.FAILURE,
    reason,
  })

/**
 * Kiểm tra mật khẩu và trả về id tài khoản (SEC-05, SEC-08). Sai 5 lần liên tiếp thì chặn 15 phút;
 * trong lúc bị chặn, đúng mật khẩu vẫn nhận cùng một câu lỗi chung.
 */
export async function verifyLogin(actor: AuditRequestLike, input: z.infer<typeof loginSchema>, now = new Date()) {
  const user = await db.user.findUnique({
    // Tên đăng nhập không bao giờ chứa @ nên không nhầm được với email.
    where: input.username.includes('@') ? { email: input.username } : { username: input.username },
    select: {
      id: true,
      passwordHash: true,
      status: true,
      failedLoginAttempts: true,
      lockoutUntil: true,
      isTemporaryPassword: true,
      temporaryPasswordExpiresAt: true,
      totpEnabledAt: true,
    },
  })

  if (!user || (user.lockoutUntil && user.lockoutUntil > now)) {
    // Vẫn băm để thời gian phản hồi giống khi tài khoản tồn tại.
    await verifyPassword(await dummyHash, input.password)
    await auditFailedLogin(actor, user?.id ?? null, user ? 'Tài khoản đang bị chặn tạm thời' : 'Không có tài khoản này')
    throw invalidCredentials()
  }

  if (!(await verifyPassword(user.passwordHash, input.password))) {
    // Ghi song song để không lâu hơn hẳn trường hợp không có tài khoản.
    await Promise.all([recordFailedAttempt(user.id, now), auditFailedLogin(actor, user.id, 'Sai mật khẩu')])
    throw invalidCredentials()
  }

  // Tài khoản khóa/ngừng hoạt động: không tạo phiên, vẫn báo chung (FLOW-10).
  if (user.status === 'LOCKED' || user.status === 'INACTIVE') {
    await auditFailedLogin(actor, user.id, 'Tài khoản đã khóa hoặc ngừng hoạt động')
    throw invalidCredentials()
  }
  // Mật khẩu tạm quá 72 giờ (BR-04, FLOW-09). Tới đây mật khẩu đã đúng nên nói rõ được; web nhận ra nhờ mã lỗi riêng.
  if (user.isTemporaryPassword && user.temporaryPasswordExpiresAt && user.temporaryPasswordExpiresAt <= now) {
    await auditFailedLogin(actor, user.id, 'Mật khẩu tạm đã hết hạn')
    throw new AppError(401, 'temporary_password_expired', TEMPORARY_PASSWORD_EXPIRED)
  }

  // Chỉ ghi khi bộ đếm thật sự đổi: mỗi lần ghi làm đổi `updatedAt`, khiến quản trị viên đang mở trang
  // tài khoản gặp 409 (STATE-09) dù không ai sửa gì. Tài khoản còn bước nhập mã thì chưa xóa bộ đếm, nếu không người biết
  // mật khẩu cứ đăng nhập lại là dò mã tiếp được; nhập đúng mã mới xóa (verifyTwoFactorChallenge).
  if (!user.totpEnabledAt && (user.failedLoginAttempts !== 0 || user.lockoutUntil !== null)) {
    await db.user.update({ where: { id: user.id }, data: { failedLoginAttempts: 0, lockoutUntil: null } })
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
    db.userRole.count({
      where: {
        userId,
        role: { in: ['BOARD', 'TECH_ADMIN'] },
        status: { in: ['ACTIVE', 'PENDING'] },
        ...effectiveRoleWindow(now),
      },
    }),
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
        where: { role: { in: ['BOARD', 'TECH_ADMIN'] }, status: { in: ['ACTIVE', 'PENDING'] } },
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
  if (user.isTemporaryPassword && user.temporaryPasswordExpiresAt && user.temporaryPasswordExpiresAt <= now) {
    throw forbidden(TEMPORARY_PASSWORD_EXPIRED)
  }

  const { newPassword } = newPasswordSchema(user).parse(input)
  if (await verifyPassword(user.passwordHash, newPassword)) {
    throw fieldError('newPassword', 'Bạn chọn mật khẩu khác mật khẩu tạm nhé.')
  }

  const passwordHash = await hashPassword(newPassword)
  await db.$transaction(async (tx) => {
    await tx.user.update({
      where: { id: userId },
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
    select: { id: true, username: true, email: true, passwordHash: true, lockoutUntil: true },
  })
  const { currentPassword } = currentPasswordSchema.parse(input)
  const { newPassword } = newPasswordSchema(user).parse(input)
  await requirePassword(user, currentPassword, 'currentPassword', now)
  if (newPassword === currentPassword) throw fieldError('newPassword', 'Bạn chọn mật khẩu khác mật khẩu đang dùng nhé.')

  const passwordHash = await hashPassword(newPassword)
  await db.$transaction(async (tx) => {
    await tx.user.update({
      where: { id: userId },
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
    const { count } = await tx.session.updateMany({
      where: { userId, revokedAt: null, id: { not: currentSessionId } },
      data: { revokedAt: now },
    })
    await audit(actor, passwordAudit(AUDIT_ACTIONS.AUTH_PASSWORD_CHANGE, userId, count), tx)
  })
}
