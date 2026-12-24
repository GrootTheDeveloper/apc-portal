import { createHash, randomBytes } from 'node:crypto'

import type { CookieSerializeOptions } from '@fastify/cookie'
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify'

import type { AppConfig } from '../../config.js'
import { db } from '../../db/client.js'
import { forbidden, notFound } from '../../lib/errors.js'
import { AUDIT_ACTIONS, audit, AuditCategory, AuditResult } from '../audit/service.js'
import { invalidCredentials, loadAuthUser, twoFactorStep } from './service.js'

// Phiên lưu ở server (docs/06 mục 5, quyết định 1): cookie chỉ chứa token ngẫu nhiên 32 byte,
// database chỉ lưu SHA-256 của token. Hết hạn sau 8 giờ không hoạt động, và sau 7 ngày dù vẫn đang dùng, để cookie bị lấy
// cắp không sống mãi; thu hồi bằng revokedAt.

export const SESSION_COOKIE = 'apc_session'
export const SESSION_IDLE_MS = 8 * 60 * 60 * 1000
export const SESSION_MAX_MS = 7 * 24 * 60 * 60 * 1000
// Chỉ ghi lại lastActiveAt khi đã cũ hơn 1 phút, để mỗi request không phải ghi database.
const TOUCH_AFTER_MS = 60 * 1000

declare module 'fastify' {
  interface FastifyRequest {
    /** id dòng sessions của request hiện tại; null khi chưa đăng nhập. */
    sessionId: string | null
    /** Phiên hiện tại đã nhập mã 2 lớp chưa (false khi chưa đăng nhập). */
    twoFactorVerified: boolean
  }
}

export const hashToken = (token: string) => createHash('sha256').update(token).digest('hex')

/**
 * Cấp phiên. `passwordHash` là băm vừa kiểm ở bước nhập mật khẩu: trong lúc đó mật khẩu đã đổi hoặc tài khoản vừa bị khóa thì
 * 401. Khóa dòng người dùng tới khi phiên ghi xong: đổi mật khẩu, khóa tài khoản chạy cùng lúc thì hoặc thấy phiên này để thu
 * hồi, hoặc làm lượt này bị từ chối.
 */
export async function createSession(userId: string, meta: { ipAddress: string; userAgent: string | undefined }, passwordHash?: string) {
  const token = randomBytes(32).toString('base64url')
  return db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM users WHERE id = ${userId} FOR SHARE`
    const user = await tx.user.findUnique({ where: { id: userId }, select: { passwordHash: true, status: true } })
    const changed = passwordHash !== undefined && user?.passwordHash !== passwordHash
    if (!user || changed || user.status === 'LOCKED' || user.status === 'INACTIVE') throw invalidCredentials()

    // Còn phải nhập mã hoặc thiết lập 2 lớp thì phiên mới chưa qua 2 lớp; chỉ nhập đúng mã hoặc thiết lập xong mới bật lên.
    const twoFactorVerified = (await twoFactorStep(userId, false, new Date(), tx)) === null

    await tx.session.create({
      data: { userId, tokenHash: hashToken(token), ipAddress: meta.ipAddress, userAgent: meta.userAgent ?? null, twoFactorVerified },
    })
    return { token, twoFactorVerified }
  })
}

/** Đánh dấu phiên hiện tại đã qua bước xác thực 2 lớp (B3, FLOW-27). */
export async function markSessionTwoFactorVerified(sessionId: string, tx: Pick<typeof db, 'session'> = db) {
  await tx.session.update({
    where: { id: sessionId },
    data: { twoFactorVerified: true },
  })
}

/** Thu hồi toàn bộ phiên của một người dùng (B3 khi đổi 2FA, A5 khi khóa/đổi mật khẩu). */
export async function revokeAllUserSessions(userId: string) {
  await db.session.updateMany({
    where: { userId, revokedAt: null },
    data: { revokedAt: new Date() },
  })
}

/** Phiên còn hiệu lực ứng với token trong cookie, hoặc null (không có, đã thu hồi, quá 8 giờ không hoạt động, quá 7 ngày). */
export async function findActiveSession(token: string, now = new Date()) {
  const session = await db.session.findUnique({
    where: { tokenHash: hashToken(token) },
    select: { id: true, userId: true, revokedAt: true, createdAt: true, lastActiveAt: true, twoFactorVerified: true },
  })
  if (!session || session.revokedAt || now.getTime() - session.createdAt.getTime() > SESSION_MAX_MS) return null
  const idleMs = now.getTime() - session.lastActiveAt.getTime()
  if (idleMs > SESSION_IDLE_MS) return null
  if (idleMs > TOUCH_AFTER_MS) await db.session.update({ where: { id: session.id }, data: { lastActiveAt: now } })
  return { id: session.id, userId: session.userId, twoFactorVerified: session.twoFactorVerified }
}

export async function revokeSession(sessionId: string, tx: Pick<typeof db, 'session'> = db) {
  await tx.session.updateMany({ where: { id: sessionId, revokedAt: null }, data: { revokedAt: new Date() } })
}

/** Phiên còn dùng được, cùng luật với `findActiveSession`. */
const liveWhere = (userId: string, now: Date) => ({
  userId,
  revokedAt: null,
  createdAt: { gte: new Date(now.getTime() - SESSION_MAX_MS) },
  lastActiveAt: { gte: new Date(now.getTime() - SESSION_IDLE_MS) },
})

/** Các máy đang đăng nhập của chính mình, máy này đứng đầu. Không trả IP hay token. */
export async function listOwnSessions(userId: string, currentId: string | null, now = new Date()) {
  const rows = await db.session.findMany({
    where: liveWhere(userId, now),
    select: { id: true, userAgent: true, lastActiveAt: true },
    orderBy: [{ lastActiveAt: 'desc' }, { id: 'asc' }],
  })
  const items = rows.map((row) => ({ ...row, current: row.id === currentId }))
  return { items: [...items.filter((item) => item.current), ...items.filter((item) => !item.current)] }
}

/**
 * Tự đăng xuất máy khác của mình (AUTH-08): một máy khi có `sessionId`, không thì mọi máy trừ máy đang dùng. Phiên của người
 * khác, phiên đã hết và phiên đang dùng đều là 404.
 */
export async function revokeOtherSessions(request: FastifyRequest, userId: string, sessionId?: string) {
  const now = new Date()
  return db.$transaction(async (tx) => {
    const { count } = await tx.session.updateMany({
      where: { AND: [liveWhere(userId, now), { id: { not: request.sessionId ?? '' } }, sessionId ? { id: sessionId } : {}] },
      data: { revokedAt: now },
    })
    if (sessionId && count === 0) throw notFound('Máy này đã đăng xuất từ trước rồi.')
    if (count > 0) {
      await audit(
        request,
        {
          action: AUDIT_ACTIONS.AUTH_LOGOUT,
          targetType: 'USER',
          targetId: userId,
          category: AuditCategory.SECURITY,
          result: AuditResult.SUCCESS,
          reason: 'Tự đăng xuất máy khác của mình',
          metadata: { revokedSessions: count },
        },
        tx,
      )
    }
    return { revoked: count }
  })
}

/** Người dùng tự đăng xuất: thu hồi phiên đang dùng và ghi dấu vết. */
export async function endSession(request: FastifyRequest, sessionId: string) {
  await db.$transaction(async (tx) => {
    await revokeSession(sessionId, tx)
    await audit(
      request,
      {
        action: AUDIT_ACTIONS.AUTH_LOGOUT,
        targetType: 'USER',
        targetId: request.user?.id ?? null,
        category: AuditCategory.SECURITY,
        result: AuditResult.SUCCESS,
      },
      tx,
    )
  })
}

export function sessionCookieOptions(config: AppConfig): CookieSerializeOptions {
  return { httpOnly: true, sameSite: 'lax', path: '/', secure: config.NODE_ENV === 'production' }
}

export function clearSessionCookie(reply: FastifyReply, config: AppConfig) {
  reply.clearCookie(SESSION_COOKIE, sessionCookieOptions(config))
}

const UNSAFE_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE'])

/**
 * Gắn `request.user` từ cookie `apc_session` cho mọi request, và chặn CSRF (docs/06 mục 5, quyết định 2):
 * mọi request POST/PUT/PATCH/DELETE phải có header Origin trùng WEB_URL, nếu không trả 403.
 */
export function registerSession(app: FastifyInstance, config: AppConfig) {
  app.decorateRequest('sessionId', null)
  app.decorateRequest('twoFactorVerified', false)

  app.addHook('onRequest', async (request) => {
    if (UNSAFE_METHODS.has(request.method) && request.headers.origin !== config.WEB_URL) {
      throw forbidden('Tụi mình chưa nhận được yêu cầu này. Bạn mở lại APC Portal rồi thử lại nhé.')
    }
  })

  // preHandler chạy sau onRequest của @fastify/cookie nên request.cookies đã có sẵn.
  app.addHook('preHandler', async (request, reply) => {
    const token = request.cookies[SESSION_COOKIE]
    if (!token) return

    const session = await findActiveSession(token)
    const user = session ? await loadAuthUser(session.userId, session) : null
    if (!session || !user) {
      // Tài khoản bị khóa/ngừng hoạt động: thu hồi luôn phiên cũ (docs/02 mục 12.5).
      if (session) await revokeSession(session.id)
      // Cookie bịa thì coi như khách, không để người lạ gửi cookie bừa làm đầy nhật ký (xem `denied`).
      else if ((await db.session.count({ where: { tokenHash: hashToken(token) } })) === 0) delete request.cookies[SESSION_COOKIE]
      clearSessionCookie(reply, config)
      return
    }
    // Thẻ cũ còn của người trước mà người khác vừa đăng nhập ở thẻ bên: coi như khách, không ghi dưới tên người mới, không đầy nhật ký.
    const sender = request.headers['x-sent-by']
    if (sender && sender !== user.id) {
      delete request.cookies[SESSION_COOKIE]
      return
    }
    request.user = user
    request.sessionId = session.id
    request.twoFactorVerified = session.twoFactorVerified
  })
}
