import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify'

import type { AppConfig } from '../../config.js'
import { unauthenticated } from '../../lib/errors.js'
import { AUDIT_ACTIONS, audit, AuditCategory, AuditResult } from '../audit/service.js'
import { currentUser, requireAuth, requireSession, requireTwoFactorStep } from './rbac.js'
import { activateAccount, changePassword, getMe, loadAuthUser, loginSchema, verifyLogin } from './service.js'
import {
  clearSessionCookie,
  createSession,
  endSession,
  hashToken,
  revokeSession,
  SESSION_COOKIE,
  sessionCookieOptions,
} from './session.js'
import {
  confirmTwoFactorSchema,
  confirmTwoFactorSetup,
  initiateTwoFactorSetup,
  regenerateRecoveryCodes,
  setupTwoFactorSchema,
  verifyTwoFactorChallenge,
  verifyTwoFactorSchema,
} from './twoFactorService.js'

// Đổi mật khẩu cần đúng mật khẩu hiện tại: giới hạn để không dò được (SEC-05). Đếm theo PHIÊN (băm token cookie),
// nên đổi IP cũng không lách được; request không có phiên thì đếm theo IP.
const PASSWORD_CHANGE_LIMIT = {
  config: {
    rateLimit: {
      max: 10,
      timeWindow: '1 minute',
      keyGenerator: (request: FastifyRequest) => {
        const token = request.cookies?.[SESSION_COOKIE]
        return token ? `session:${hashToken(token)}` : `ip:${request.ip}`
      },
    },
  },
}

export function authRoutes(config: AppConfig) {
  return async function registerAuthRoutes(app: FastifyInstance) {
    /** Cấp phiên mới cho tài khoản và trả về thông tin như /auth/me. */
    async function startSession(userId: string, request: FastifyRequest, reply: FastifyReply) {
      const session = await createSession(userId, { ipAddress: request.ip, userAgent: request.headers['user-agent'] })
      // Vai trò tính theo trạng thái 2 lớp của chính phiên vừa tạo (createSession quyết định, không ghi cứng ở đây).
      const user = await loadAuthUser(userId, { twoFactorVerified: session.twoFactorVerified })
      if (!user) throw unauthenticated()
      request.user = user
      reply.setCookie(SESSION_COOKIE, session.token, sessionCookieOptions(config))
      return getMe(user, { twoFactorVerified: session.twoFactorVerified })
    }

    /** Như /auth/me, đọc lại sau khi phiên vừa qua bước 2 lớp để web khỏi hỏi thêm một lượt. */
    async function verifiedMe(userId: string) {
      const session = { twoFactorVerified: true }
      const user = await loadAuthUser(userId, session)
      if (!user) throw unauthenticated()
      return getMe(user, session)
    }

    // Giới hạn thô theo IP (SEC-05); khóa 15 phút sau 5 lần sai theo tài khoản nằm trong verifyLogin.
    app.post(
      '/auth/login',
      { config: { rateLimit: { max: 20, timeWindow: '1 minute' } } },
      async (request, reply) => {
        const input = loginSchema.parse(request.body)
        const userId = await verifyLogin(request, input)
        // Đăng nhập lại trên cùng trình duyệt: bỏ phiên cũ trước khi cấp phiên mới.
        if (request.sessionId) await revokeSession(request.sessionId)
        const me = await startSession(userId, request, reply)
        await audit(request, {
          action: AUDIT_ACTIONS.AUTH_LOGIN,
          targetType: 'USER',
          targetId: userId,
          category: AuditCategory.SECURITY,
          result: AuditResult.SUCCESS,
        })
        return me
      },
    )

    app.post('/auth/logout', { preHandler: requireSession }, async (request, reply) => {
      if (request.sessionId) await endSession(request, request.sessionId)
      clearSessionCookie(reply, config)
      return reply.code(204).send()
    })

    app.get('/auth/me', { preHandler: requireSession }, async (request) =>
      getMe(currentUser(request), { twoFactorVerified: request.twoFactorVerified }),
    )

    // A4 — FLOW-09: đổi mật khẩu tạm, thu hồi phiên cũ (kể cả phiên đang dùng) và cấp phiên mới.
    app.post('/auth/activate', { preHandler: requireSession, ...PASSWORD_CHANGE_LIMIT }, async (request, reply) => {
      const userId = currentUser(request).id
      await activateAccount(request, userId, request.body)
      return startSession(userId, request, reply)
    })

    // A4 — FLOW-10: đổi mật khẩu khi đang đăng nhập; các phiên khác bị đăng xuất, phiên này giữ nguyên.
    app.post('/auth/change-password', { preHandler: requireAuth, ...PASSWORD_CHANGE_LIMIT }, async (request, reply) => {
      await changePassword(request, currentUser(request).id, request.sessionId ?? '', request.body)
      return reply.code(204).send()
    })

    // ─────────────────────────────────────────────────────────────────────────
    // XÁC THỰC 2 LỚP (TOTP) — B3
    // ─────────────────────────────────────────────────────────────────────────

    /** Bước 1: Xác minh lại mật khẩu và khởi tạo mã QR / khóa nhập tay */
    // Ba route kiểm mật khẩu hoặc mã dưới đây: giới hạn để không dò được (SEC-05).
    const guessLimit = { rateLimit: { max: 10, timeWindow: '15 minutes' } }

    app.post(
      '/auth/two-factor/setup',
      { preHandler: requireTwoFactorStep, config: guessLimit },
      async (request) => {
        const user = currentUser(request)
        const input = setupTwoFactorSchema.parse(request.body)
        return initiateTwoFactorSetup(user.id, input.password, config, request)
      },
    )

    /** Bước 2: Xác nhận mã 6 số đầu tiên -> kích hoạt 2FA, sinh 10 mã khôi phục */
    app.post(
      '/auth/two-factor/confirm',
      { preHandler: requireTwoFactorStep, config: guessLimit },
      async (request) => {
        const user = currentUser(request)
        const input = confirmTwoFactorSchema.parse(request.body)
        if (!request.sessionId) throw unauthenticated()
        const result = await confirmTwoFactorSetup(user.id, request.sessionId, input.code, config, request)
        return { ...result, me: await verifiedMe(user.id) }
      },
    )

    /** Xác thực bước 2 khi đăng nhập: nhận mã 6 số hoặc 1 mã khôi phục. Ngoài giới hạn theo IP còn khóa theo tài khoản. */
    app.post(
      '/auth/two-factor/verify',
      {
        preHandler: requireTwoFactorStep,
        config: { rateLimit: { max: 10, timeWindow: '1 minute' } },
      },
      async (request) => {
        const user = currentUser(request)
        const input = verifyTwoFactorSchema.parse(request.body)
        if (!request.sessionId) throw unauthenticated()

        const result = await verifyTwoFactorChallenge(request.sessionId, user.id, input.code, config, request)
        return { ...result, me: await verifiedMe(user.id) }
      },
    )

    /** Tạo lại 10 mã khôi phục mới (yêu cầu mật khẩu) */
    app.post(
      '/auth/two-factor/recovery-codes',
      { preHandler: requireAuth, config: guessLimit },
      async (request) => {
        const user = currentUser(request)
        const input = setupTwoFactorSchema.parse(request.body)
        const result = await regenerateRecoveryCodes(user.id, input.password, config, request)
        return { ...result, me: await verifiedMe(user.id) }
      },
    )
  }
}
