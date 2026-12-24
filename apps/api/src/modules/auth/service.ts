import { setTimeout as sleep } from 'node:timers/promises'

import { z } from 'zod'

import { db } from '../../db/client.js'
import { AppError, conflict, rateLimited, unauthenticated } from '../../lib/errors.js'
import { hashPassword, verifyPassword } from '../../lib/password.js'
import { activeRoleWhere, NEEDS_TWO_FACTOR, privilegedRoleWhere } from '../accounts/privileged.js'
import { AUDIT_ACTIONS, type AuditActionName, audit, AuditCategory, type AuditRequestLike, AuditResult } from '../audit/service.js'
import { fieldError, newPasswordSchema, PASSWORD_MAX, passwordString } from './password-policy.js'
import { type AuthUser, canPublishWeb, type RoleGrant } from './rbac.js'

/** Vai trò đặc quyền chỉ có hiệu lực khi phiên đã nhập mã 2 lớp (RP-13, BR-19). */
const PRIVILEGED_ROLES = new Set(NEEDS_TWO_FACTOR)

/**
 * Dựng `request.user` từ database (docs/06 mục 5, quyết định 3). Hook đọc phiên (A2) gọi hàm này.
 * `roles` = `{ role: 'MEMBER', departmentId: <ban của người dùng> }` + các dòng user_roles có trạng thái ACTIVE,
 * đã tới `startsAt` và chưa qua `expiresAt` (dòng quá hạn không tính dù chưa chuyển EXPIRED).
 * Phiên chưa `twoFactorVerified` thì bỏ BOARD, TECH_ADMIN (Vai trò & quyền mục 12.1), và nếu tài khoản còn phải nhập mã
 * hoặc thiết lập 2 lớp thì gắn `pendingTwoFactor`: chỉ có mật khẩu thì chưa dùng được API nào khác (FLOW-10, RP-13).
 * Tester nhận quyền của BOARD và TECH_ADMIN kèm cờ `tester`: rbac.ts chặn phần không được thử, còn chức danh và mọi danh sách
 * đọc thẳng user_roles nên không thấy bạn ấy là Ban Chủ nhiệm.
 * Cựu thành viên chỉ còn vai trò nền và cờ `alumni` (docs/02 mục 8.9).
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

  const alumni = user.memberStatus === 'ALUMNI'
  // Ra trường là hết vai quản lý, kể cả khi còn sót dòng vai chưa thu hồi.
  const stored = user.roles.filter(
    (grant) => !alumni && grant.status === 'ACTIVE' && grant.role !== 'MEMBER' && (session.twoFactorVerified || !PRIVILEGED_ROLES.has(grant.role)),
  )
  const tester = stored.some((grant) => grant.role === 'TESTER')
  const real = stored.filter((grant) => grant.role !== 'TESTER')
  const roles: RoleGrant[] = [
    { role: 'MEMBER', departmentId: user.departmentId },
    ...(tester ? (['BOARD', 'TECH_ADMIN'] as const).filter((role) => !real.some((grant) => grant.role === role)).map((role) => ({ role, departmentId: null })) : []),
    ...real.map((grant) => ({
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
    ...(alumni ? { alumni: true as const } : {}),
    // Đã là Ban Chủ nhiệm thật thì vai Tester không lấy bớt quyền nào.
    ...(tester && !real.some((grant) => grant.role === 'BOARD') ? { tester: true as const } : {}),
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

// Không có tài khoản, sai mật khẩu, tài khoản đang bị chặn tạm thời, bị khóa: cùng một phản hồi (SEC-08). Câu nào cũng nhắc
// mốc 5 lần, để ai đang bị chặn hiểu vì sao gõ đúng mà chưa vào được.
export const invalidCredentials = () =>
  unauthenticated('Email hoặc mật khẩu chưa khớp, bạn kiểm tra lại nhé. Nếu dùng mật khẩu tạm, bạn chép cả tin nhắn Zalo rồi dán vào ô mật khẩu. Sai 5 lần liền thì bạn đợi 15 phút rồi thử lại nhé.')
const TEMPORARY_PASSWORD_EXPIRED = 'Mật khẩu tạm này đã quá 72 giờ nên hết hạn rồi. Bạn nhắn CLB để tụi mình gửi mật khẩu mới nhé.'

/** Dấu vết một lần sai mật khẩu hoặc mã. Không ghi chữ người dùng gõ: có người gõ nhầm mật khẩu vào ô email. */
export const auditFailure = (actor: AuditRequestLike, action: AuditActionName, userId: string | null, reason: string, locked = false) =>
  audit(actor, {
    action,
    targetType: 'USER',
    targetId: userId,
    category: AuditCategory.SECURITY,
    result: AuditResult.FAILURE,
    reason: locked ? `${reason}, đủ ${MAX_FAILED_LOGINS} lần nên tài khoản bị chặn 15 phút` : reason,
  })

type Attempt = { locked: boolean }

/**
 * Tính một lượt thử TRƯỚC khi so mật khẩu hoặc mã 2 lớp, đúng thì trả lại: gửi nhiều lượt cùng lúc, đổi IP cũng chỉ được so
 * MAX_FAILED_LOGINS lượt rồi chặn LOCKOUT_MS (SEC-05). Mật khẩu và mã dùng chung một bộ đếm. `null`: đang bị chặn.
 * Dùng SQL thẳng để không đổi `updatedAt`, nếu không quản trị viên đang mở trang tài khoản gặp 409 dù không ai sửa gì.
 */
async function takeAttempt(userId: string, now: Date): Promise<Attempt | null> {
  const until = new Date(now.getTime() + LOCKOUT_MS)
  const [attempt] = await db.$queryRaw<Attempt[]>`
    UPDATE users SET
      "failedLoginAttempts" = CASE WHEN "failedLoginAttempts" + 1 >= ${MAX_FAILED_LOGINS} THEN 0 ELSE "failedLoginAttempts" + 1 END,
      "lockoutUntil" = CASE WHEN "failedLoginAttempts" + 1 >= ${MAX_FAILED_LOGINS} THEN ${until}::timestamptz AT TIME ZONE 'UTC' END
    WHERE id = ${userId} AND ("lockoutUntil" IS NULL OR "lockoutUntil" <= ${now}::timestamptz AT TIME ZONE 'UTC')
    RETURNING "lockoutUntil" IS NOT NULL AS locked`
  return attempt ?? null
}

/** Trả lại đúng lượt vừa tính, giữ nguyên các lượt sai trước đó. */
export async function giveBackAttempt(userId: string, { locked }: Attempt) {
  if (locked) {
    await db.$executeRaw`UPDATE users SET "failedLoginAttempts" = ${MAX_FAILED_LOGINS - 1}, "lockoutUntil" = NULL WHERE id = ${userId}`
  } else {
    await db.$executeRaw`UPDATE users SET "failedLoginAttempts" = GREATEST("failedLoginAttempts" - 1, 0) WHERE id = ${userId}`
  }
}

/** `takeAttempt` cho nơi người gọi đã đăng nhập: đang bị chặn thì ghi dấu vết và trả 429. */
export async function startAttempt(actor: AuditRequestLike, action: AuditActionName, userId: string, now = new Date()): Promise<Attempt> {
  const attempt = await takeAttempt(userId, now)
  if (attempt) return attempt
  await auditFailure(actor, action, userId, 'Tài khoản đang bị chặn tạm thời')
  throw rateLimited('Bạn nhập sai nhiều lần quá rồi. Bạn đợi 15 phút rồi thử lại nhé.', LOCKOUT_MS / 1000)
}

/** Xóa bộ đếm khi đã chứng minh đủ là chính chủ. */
export const clearAttempts = (userId: string) =>
  db.$executeRaw`UPDATE users SET "failedLoginAttempts" = 0, "lockoutUntil" = NULL WHERE id = ${userId}`

/**
 * Hỏi lại mật khẩu của người đang đăng nhập: đang bị chặn thì 429, sai thì tính một lượt sai và trả 422 ở ô `field`.
 * `action`: việc đang làm, để nhật ký ghi lượt sai đúng tên việc.
 */
export async function requirePassword(
  actor: AuditRequestLike,
  action: AuditActionName,
  user: { id: string; passwordHash: string },
  password: string,
  field: string,
  now = new Date(),
) {
  const attempt = await startAttempt(actor, action, user.id, now)
  if (await verifyPassword(user.passwordHash, password)) return giveBackAttempt(user.id, attempt)
  await auditFailure(actor, action, user.id, 'Sai mật khẩu khi được hỏi lại', attempt.locked)
  throw fieldError(field, 'Mật khẩu hiện tại không đúng, bạn thử lại nhé.')
}

// Băm giả để thời gian trả lời khi không có tài khoản giống khi sai mật khẩu. Tính sẵn lúc nạp module, nếu không thì
// lần gọi đầu tiên chậm gấp đôi.
const dummyHash = hashPassword('mat-khau-gia-de-can-bang-thoi-gian')

// Mọi lần đăng nhập hỏng trả lời sau cùng một mốc, để thời gian không lộ email nào có tài khoản.
export const FAILED_LOGIN_MS = 150

/**
 * Kiểm tra mật khẩu và trả về id tài khoản kèm băm vừa kiểm, để `createSession` so lại (SEC-05, SEC-08). Sai 5 lần liên tiếp thì chặn 15 phút;
 * trong lúc bị chặn, đúng mật khẩu vẫn nhận cùng một câu lỗi chung.
 */
export async function verifyLogin(actor: AuditRequestLike, input: z.infer<typeof loginSchema>, now = new Date()) {
  const started = performance.now()
  try {
    return await checkLogin(actor, input, now)
  } catch (error) {
    await sleep(Math.max(0, FAILED_LOGIN_MS - (performance.now() - started)))
    throw error
  }
}

async function checkLogin(actor: AuditRequestLike, input: z.infer<typeof loginSchema>, now: Date) {
  const failed = (userId: string | null, reason: string, locked = false) =>
    auditFailure(actor, AUDIT_ACTIONS.AUTH_LOGIN, userId, reason, locked)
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
  const attempt = user && (await takeAttempt(user.id, now))
  if (!user || !attempt) {
    // Vẫn băm để máy chủ làm cùng một lượng việc như khi tài khoản tồn tại.
    await verifyPassword(await dummyHash, input.password)
    await failed(user?.id ?? null, user ? 'Tài khoản đang bị chặn tạm thời' : 'Không có tài khoản này')
    throw invalidCredentials()
  }
  if (!(await verifyPassword(user.passwordHash, input.password))) {
    await failed(user.id, 'Sai mật khẩu', attempt.locked)
    throw invalidCredentials()
  }
  // Tài khoản còn bước nhập mã thì chỉ trả lại lượt này, nếu không người biết mật khẩu cứ đăng nhập lại là dò mã tiếp được;
  // nhập đúng mã mới xóa cả bộ đếm (verifyTwoFactorChallenge).
  if (user.totpEnabledAt) await giveBackAttempt(user.id, attempt)
  else await clearAttempts(user.id)

  // Tài khoản khóa/ngừng hoạt động: không tạo phiên, vẫn báo chung (FLOW-10).
  if (user.status === 'LOCKED' || user.status === 'INACTIVE') {
    await failed(user.id, 'Tài khoản đã khóa hoặc ngừng hoạt động')
    throw invalidCredentials()
  }
  // Mật khẩu tạm quá 72 giờ (BR-04, FLOW-09). Tới đây mật khẩu đã đúng nên nói rõ được; web nhận ra nhờ mã lỗi riêng.
  if (user.isTemporaryPassword && user.temporaryPasswordExpiresAt && user.temporaryPasswordExpiresAt <= now) {
    await failed(user.id, 'Mật khẩu tạm đã hết hạn')
    throw new AppError(401, 'temporary_password_expired', TEMPORARY_PASSWORD_EXPIRED)
  }
  return { id: user.id, passwordHash: user.passwordHash }
}

/**
 * Bước 2 lớp web cần đưa người dùng tới (Sitemap mục 6.2, 11.1):
 * - `verify`: đã bật 2 lớp nhưng phiên này chưa nhập mã → `/account/two-factor`.
 * - `setup`: có BOARD/TECH_ADMIN (ACTIVE hoặc PENDING) mà chưa bật 2 lớp → `/account/setup-two-factor`.
 * - `regenerate`: vừa đăng nhập bằng mã khôi phục, bộ mã cũ đã hết hiệu lực → `/account/recovery-codes` (FLOW-27).
 * - `null`: không cần.
 */
export type TwoFactorStep = 'setup' | 'verify' | 'regenerate' | null

export async function twoFactorStep(userId: string, sessionVerified: boolean, now: Date, tx: Pick<typeof db, 'user' | 'userRole'> = db): Promise<TwoFactorStep> {
  const [user, privileged] = await Promise.all([
    tx.user.findUniqueOrThrow({
      where: { id: userId },
      select: { totpEnabledAt: true, _count: { select: { recoveryCodes: { where: { usedAt: null } } } } },
    }),
    tx.userRole.count({ where: { userId, ...privilegedRoleWhere(now) } }),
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
    alumni: user.alumni === true,
    tester: user.tester === true,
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

// Trong lúc băm mật khẩu mới, Ban Chủ nhiệm có thể vừa khóa tài khoản hoặc cấp mật khẩu tạm khác: không được ghi đè.
const CHANGED_ELSEWHERE = 'Tài khoản vừa được thay đổi ở nơi khác. Bạn đăng nhập lại giúp tụi mình nhé.'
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
    throw new AppError(403, 'temporary_password_expired', TEMPORARY_PASSWORD_EXPIRED)
  }

  const { newPassword } = newPasswordSchema(user).parse(input)
  if (await verifyPassword(user.passwordHash, newPassword)) {
    throw fieldError('newPassword', 'Bạn chọn mật khẩu khác mật khẩu tạm nhé.')
  }

  const passwordHash = await hashPassword(newPassword)
  await db.$transaction(async (tx) => {
    // Trong lúc băm, tài khoản có thể vừa bị khóa hoặc cấp lại mật khẩu tạm: không được ghi đè lên việc đó.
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
    if (saved.count === 0) throw conflict(CHANGED_ELSEWHERE)
    const { count } = await tx.session.updateMany({ where: { userId, revokedAt: null }, data: { revokedAt: now } })
    await audit(actor, passwordAudit(AUDIT_ACTIONS.AUTH_ACTIVATE, userId, count), tx)
  })
  return passwordHash
}

/** Đặt được mật khẩu riêng thì không còn là mật khẩu tạm; xóa luôn bộ đếm sai. */
export const ownPassword = (passwordHash: string, now: Date) => ({
  passwordHash,
  passwordChangedAt: now,
  mustChangePassword: false,
  isTemporaryPassword: false,
  temporaryPasswordExpiresAt: null,
  failedLoginAttempts: 0,
  lockoutUntil: null,
})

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
  await requirePassword(actor, AUDIT_ACTIONS.AUTH_PASSWORD_CHANGE, user, currentPassword, 'currentPassword', now)
  if (newPassword === currentPassword) throw fieldError('newPassword', 'Bạn chọn mật khẩu khác mật khẩu đang dùng nhé.')

  const passwordHash = await hashPassword(newPassword)
  await db.$transaction(async (tx) => {
    const saved = await tx.user.updateMany({
      where: { id: userId, passwordHash: user.passwordHash, status: 'ACTIVE' },
      data: ownPassword(passwordHash, now),
    })
    if (saved.count === 0) throw conflict(CHANGED_ELSEWHERE)
    const { count } = await tx.session.updateMany({
      where: { userId, revokedAt: null, id: { not: currentSessionId } },
      data: { revokedAt: now },
    })
    await audit(actor, passwordAudit(AUDIT_ACTIONS.AUTH_PASSWORD_CHANGE, userId, count), tx)
  })
}
