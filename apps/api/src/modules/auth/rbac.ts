import type { FastifyInstance, FastifyRequest } from 'fastify'

import type { Role } from '../../db/generated/enums.js'
import { type AppError, forbidden, notFound, unauthenticated } from '../../lib/errors.js'
import { AUDIT_ACTIONS, audit, AuditCategory, AuditResult } from '../audit/service.js'
import { SESSION_COOKIE } from './session.js'

// Phân quyền dùng chung cho mọi API (docs/02 mục 12). Không tự viết kiểm quyền riêng trong module.
//
//   app.get('/portal/me', { preHandler: requireAuth }, handler)                        → 401 nếu chưa đăng nhập
//   app.post('/admin/events', { preHandler: requireRole('DEPARTMENT_MANAGER', 'BOARD') }, handler)  → 403 nếu sai vai trò
//   app.get('/admin/events/:id', {
//     preHandler: [
//       requireRole('DEPARTMENT_MANAGER', 'BOARD'),
//       requireScope(({ id }) => db.event.findUnique({ where: { id }, select: { departmentId: true } })),
//     ],
//   }, handler)                                                                           → 404 nếu ngoài phạm vi ban
//
// Trong handler: `const user = currentUser(request)`. Danh sách: `where: { ...departmentScope(user) }`.

/**
 * `roles` luôn có `{ role: 'MEMBER', departmentId: <ban của người dùng> }` (RP-01, MEMBER không lưu trong database),
 * cộng các dòng user_roles đang hiệu lực. Cách tính nằm ở `loadAuthUser` (service.ts).
 */
export type RoleGrant = {
  role: Role
  departmentId: string | null
  /** mã ban của vai có phạm vi, để nhận ra ban có thêm quyền (`canPublishWeb`) */
  departmentCode?: string
}
export type AuthUser = {
  id: string
  departmentId: string | null
  roles: RoleGrant[]
  /** Có khi tài khoản chờ kích hoạt hoặc phải đổi mật khẩu tạm (FLOW-09): chỉ dùng được các API `requireSession`. */
  pendingActivation?: true
  /** Cựu thành viên: chỉ dùng được các API `requireSelf`, không giữ vai trò quản lý nào (docs/02 mục 8.9). */
  alumni?: true
  /** Giữ vai Tester: có quyền như Ban Chủ nhiệm và người giữ quyền kỹ thuật, trừ các việc ở `TESTER_LOCKED`. */
  tester?: true
  /** Có khi phiên mới qua mật khẩu mà còn phải nhập mã hoặc thiết lập 2 lớp (FLOW-10): chỉ dùng được API `requireSession`, `requirePasswordSession`. */
  pendingTwoFactor?: true
}

declare module 'fastify' {
  interface FastifyRequest {
    /** Người đang đăng nhập; null khi chưa có phiên hợp lệ. Gắn ở hook phiên (A2). */
    user: AuthUser | null
  }
}

export function registerAuth(app: FastifyInstance) {
  app.decorateRequest('user', null)
}

/**
 * Request bị từ chối 401/403 ghi audit loại SECURITY / FAILURE (FLOW-20), chờ ghi xong rồi trả lỗi để ném.
 * 401 không kèm cookie phiên chỉ là khách chưa đăng nhập (web hỏi /auth/me mỗi lần mở trang), không phải
 * sự kiện bảo mật nên không ghi, tránh bảng nhật ký phình theo lượt truy cập. Có cookie mà phiên sai/hết hạn thì vẫn ghi.
 * Ghi audit lỗi không được biến 401/403 thành 500: chỉ log kỹ thuật.
 */
export async function denied(request: FastifyRequest, error: AppError): Promise<AppError> {
  // Mẫu route (/admin/events/:id), không dùng URL thật vì có thể chứa query string (OPS-11).
  const route = request.routeOptions?.url ?? request.url.split('?')[0] ?? request.url
  request.log.warn({ userId: request.user?.id ?? null, route, status: error.statusCode }, 'auth denied')
  if (error.statusCode === 401 && !request.cookies?.[SESSION_COOKIE]) return error
  await audit(request, {
    action: AUDIT_ACTIONS.AUTH_DENIED,
    targetType: 'ROUTE',
    targetId: route,
    category: AuditCategory.SECURITY,
    result: AuditResult.FAILURE,
    reason: error.message,
    metadata: { status: error.statusCode },
  }).catch((err) => request.log.error({ err }, 'failed to write audit log for denied request'))
  return error
}

/** Tester chỉ xem, không đổi: tài khoản, vai trò, hồ sơ người khác, bàn giao và sang năm (đổi vai trò), xóa dữ liệu cá nhân. */
const TESTER_LOCKED = /^\/admin\/(accounts|access-control|members|data-requests|system|years\/:startYear\/(handover|rollover|lock|reopen))(\/|$)/
/** Gọi bằng POST nhưng chỉ đọc, hoặc chỉ tạo tệp xuất. */
const ONLY_READS = /\/(search|validate|preview|metadata|export)$/

function testerLocked(request: FastifyRequest) {
  if (!request.user?.tester || request.method === 'GET' || request.method === 'HEAD') return false
  const route = request.routeOptions?.url ?? ''
  return TESTER_LOCKED.test(route) && !ONLY_READS.test(route)
}

/**
 * Người đang đăng nhập, hoặc ghi audit rồi ném 401. Dùng trong preHandler. Còn thiếu bước nào của việc đăng nhập (đổi mật
 * khẩu tạm, xác minh 2 bước) thì 403, trừ khi route thuộc chính bước đó. Cựu thành viên chỉ qua được khi `allow.alumni`.
 */
async function authedUser(request: FastifyRequest, allow: { activation?: true; twoFactor?: true; alumni?: true } = {}): Promise<AuthUser> {
  if (!request.user) throw await denied(request, unauthenticated())
  if (request.user.pendingActivation && !allow.activation) {
    throw await denied(request, forbidden('Bạn đang dùng mật khẩu tạm. Bạn đặt mật khẩu riêng trước rồi dùng tiếp nhé.'))
  }
  if (request.user.pendingTwoFactor && !allow.twoFactor) {
    throw await denied(request, forbidden('Bạn cần xác minh 2 bước trước khi dùng tài khoản.'))
  }
  if (testerLocked(request)) {
    throw await denied(request, forbidden('Vai Tester xem được trang này nhưng không đổi được tài khoản, vai trò hay dữ liệu cá nhân của người khác. Bạn nhờ Ban Chủ nhiệm giúp nhé.'))
  }
  if (request.user.alumni && !allow.alumni) {
    throw await denied(request, forbidden('Phần này dành cho các bạn đang sinh hoạt ở CLB. Hồ sơ, hành trình và giấy của bạn thì vẫn xem được nhé.'))
  }
  return request.user
}

/** Người đang đăng nhập, hoặc ném 401. Dùng trong handler sau `requireAuth`/`requireRole` (đã chặn và ghi audit ở đó). */
export function currentUser(request: FastifyRequest): AuthUser {
  if (!request.user) throw unauthenticated()
  return request.user
}

export function hasRole(user: AuthUser, role: Role): boolean {
  return user.roles.some((grant) => grant.role === role)
}

/** Chỉ giữ quyền kỹ thuật: không đọc nội dung nghiệp vụ (docs/02 §8.5). Vừa ở Ban Chủ nhiệm thì đọc như Ban Chủ nhiệm (RP-19). */
export const isTechOnly = (user: AuthUser) => hasRole(user, 'TECH_ADMIN') && !hasRole(user, 'BOARD')

/**
 * Người dùng được xem dữ liệu nghiệp vụ thuộc ban này không (docs/02 mục 5, 7):
 * BOARD được toàn câu lạc bộ (ALL); DEPARTMENT_MANAGER chỉ ban mình quản lý (SCOPE);
 * TECH_ADMIN và MEMBER không có quyền nghiệp vụ theo ban. Dữ liệu không thuộc ban nào (null) chỉ BOARD.
 */
export function canAccessDepartment(user: AuthUser, departmentId: string | null): boolean {
  if (hasRole(user, 'BOARD')) return true
  if (departmentId === null) return false
  return user.roles.some((grant) => grant.role === 'DEPARTMENT_MANAGER' && grant.departmentId === departmentId)
}

const MEDIA_DEPARTMENT = 'truyen-thong'

/** Tự đăng bài công khai và sửa website, không chờ duyệt (quyền WEB, docs/02 mục 7): BOARD và Trưởng ban Truyền thông. */
export function canPublishWeb(user: AuthUser): boolean {
  return user.roles.some(
    (grant) => grant.role === 'BOARD' || (grant.role === 'DEPARTMENT_MANAGER' && grant.departmentCode === MEDIA_DEPARTMENT),
  )
}

/** Bộ lọc Prisma cho danh sách theo phạm vi ban — lọc ngay ở database (docs/02 mục 12.2). */
export function departmentScope(user: AuthUser): { departmentId?: { in: string[] } } {
  if (hasRole(user, 'BOARD')) return {}
  const managed = user.roles.flatMap((grant) =>
    grant.role === 'DEPARTMENT_MANAGER' && grant.departmentId !== null ? [grant.departmentId] : [],
  )
  return { departmentId: { in: managed } }
}

/** Ném 404 khi tài nguyên đã tải nằm ngoài phạm vi ban — dùng trong service. */
export function assertInScope(user: AuthUser, departmentId: string | null) {
  if (!canAccessDepartment(user, departmentId)) throw notFound()
}

/** preHandler: bắt buộc đã đăng nhập (401), tài khoản đã kích hoạt, phiên đã qua 2 lớp nếu cần và còn sinh hoạt ở CLB (403). */
export async function requireAuth(request: FastifyRequest) {
  await authedUser(request)
}

/**
 * preHandler: như `requireAuth` nhưng cựu thành viên cũng dùng được. Chỉ dành cho API trả dữ liệu của chính người gọi: hồ sơ,
 * hành trình, giấy, quyền riêng tư, bảo mật (docs/02 mục 8.9). Thêm route thì sửa danh sách trong auth/alumni.test.ts.
 */
export async function requireSelf(request: FastifyRequest) {
  await authedUser(request, { alumni: true })
}

/** preHandler: đã qua mật khẩu, còn bước 2 lớp cũng được. Chỉ dành cho /auth/two-factor/setup, confirm, verify. */
export async function requirePasswordSession(request: FastifyRequest) {
  await authedUser(request, { twoFactor: true, alumni: true })
}

/**
 * preHandler: chỉ cần có phiên, kể cả tài khoản chưa kích hoạt hay chưa nhập mã 2 lớp. Chỉ dành cho /auth/me, /auth/logout,
 * /auth/activate — mọi API khác dùng `requireAuth`/`requireRole`.
 */
export async function requireSession(request: FastifyRequest) {
  await authedUser(request, { activation: true, twoFactor: true, alumni: true })
}

/** preHandler: có ít nhất một trong các vai trò (403). Chưa đăng nhập vẫn là 401. */
export function requireRole(...roles: [Role, ...Role[]]) {
  return async function requireRoleHandler(request: FastifyRequest) {
    const user = await authedUser(request)
    if (!roles.some((role) => hasRole(user, role))) throw await denied(request, forbidden())
  }
}

/** preHandler: người được sửa website (`canPublishWeb`). */
export async function requireWebEditor(request: FastifyRequest) {
  if (!canPublishWeb(await authedUser(request))) throw await denied(request, forbidden())
}

/**
 * preHandler: tài nguyên trên URL phải thuộc phạm vi ban của người gọi.
 * `load` nhận params của route và trả về `{ departmentId }` của tài nguyên (hoặc null nếu không có).
 * Không tồn tại và ngoài phạm vi đều trả cùng một 404, để không lộ dữ liệu tồn tại (docs/02 mục 12.4).
 */
export function requireScope<K extends string = 'id'>(
  load: (params: Record<K, string>) => Promise<{ departmentId: string | null } | null | undefined>,
) {
  return async function requireScopeHandler(request: FastifyRequest) {
    const user = await authedUser(request)
    const resource = await load(request.params as Record<K, string>)
    if (!resource) throw notFound()
    assertInScope(user, resource.departmentId)
  }
}
