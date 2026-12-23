import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify'

import { type AppConfig, canSendEmail } from '../../config.js'
import { AppError, notFound, unauthenticated } from '../../lib/errors.js'
import { createEmailLimiter, createSourceIpLimiter } from '../../lib/rateLimit.js'
import { AUDIT_ACTIONS, audit, AuditCategory, AuditResult } from '../audit/service.js'
import { checkPasswordLink, requestPasswordLink, resetPasswordWithLink } from './passwordLink.js'
import { currentUser, requirePasswordSession, requireSelf, requireSession } from './rbac.js'
import { activateAccount, changePassword, getMe, loadAuthUser, loginSchema, verifyLogin } from './service.js'
import {
  clearSessionCookie,
  createSession,
  endSession,
  hashToken,
  listOwnSessions,
  revokeOtherSessions,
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
  twoFactorStatus,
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
    async function startSession(userId: string, passwordHash: string, request: FastifyRequest, reply: FastifyReply) {
      const meta = { ipAddress: request.ip, userAgent: request.headers['user-agent'] }
      const session = await createSession(userId, meta, passwordHash).catch(async (error: unknown) => {
        if (error instanceof AppError) {
          await audit(request, {
            action: AUDIT_ACTIONS.AUTH_LOGIN,
            targetType: 'USER',
            targetId: userId,
            category: AuditCategory.SECURITY,
            result: AuditResult.FAILURE,
            reason: 'Tài khoản vừa bị khóa hoặc đổi mật khẩu',
          })
        }
        throw error
      })
      // Vai trò tính theo trạng thái 2 lớp của chính phiên vừa tạo (createSession quyết định, không ghi cứng ở đây).
      const user = await loadAuthUser(userId, { twoFactorVerified: session.twoFactorVerified })
      if (!user) throw unauthenticated()
      request.user = user
      reply.setCookie(SESSION_COOKIE, session.token, sessionCookieOptions(config))
      return getMe(user, { twoFactorVerified: session.twoFactorVerified })
    }

    /** Vừa qua 2 lớp: trả luôn tài khoản với đủ vai, để web không phải hỏi thêm một lần mà mạng có thể rớt. */
    async function verifiedMe(userId: string) {
      const user = await loadAuthUser(userId, { twoFactorVerified: true })
      if (!user) throw unauthenticated()
      return getMe(user, { twoFactorVerified: true })
    }

    // Giới hạn thô theo IP (SEC-05); khóa 15 phút sau 5 lần sai theo tài khoản nằm trong verifyLogin.
    app.post(
      '/auth/login',
      { config: { rateLimit: { max: 20, timeWindow: '1 minute' } } },
      async (request, reply) => {
        const input = loginSchema.parse(request.body)
        const { id: userId, passwordHash } = await verifyLogin(request, input)
        // Đăng nhập lại trên cùng trình duyệt: bỏ phiên cũ trước khi cấp phiên mới.
        if (request.sessionId) await revokeSession(request.sessionId)
        const me = await startSession(userId, passwordHash, request, reply)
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
      const passwordHash = await activateAccount(request, userId, request.body)
      return startSession(userId, passwordHash, request, reply)
    })

    // A4 — FLOW-10: đổi mật khẩu khi đang đăng nhập; các phiên khác bị đăng xuất, phiên này giữ nguyên.
    app.post('/auth/change-password', { preHandler: requireSelf, ...PASSWORD_CHANGE_LIMIT }, async (request, reply) => {
      await changePassword(request, currentUser(request).id, request.sessionId ?? '', request.body)
      return reply.code(204).send()
    })

    // Quên mật khẩu bằng link gửi qua email (AUTH-10). Máy chủ chưa gửi được email thì coi như không có các route này.
    const needsEmail = async () => {
      if (!canSendEmail(config)) throw notFound()
    }
    // Địa chỉ mạng rộng tay hơn email: cả phòng sinh hoạt có thể chung một wifi.
    const linkPerIp = createSourceIpLimiter(app, { prefix: 'password-link', max: 10, timeWindow: '1 hour' })
    const linkSpacing = createEmailLimiter(app, {
      prefix: 'password-link-gap', max: 1, timeWindow: '1 minute',
      message: 'Bạn vừa xin link cho email này rồi. Bạn đợi đủ 60 giây rồi bấm gửi lại nhé.',
    })
    const linkPerEmail = createEmailLimiter(app, {
      prefix: 'password-link', max: 3, timeWindow: '1 hour',
      message: 'Bạn đã xin link 3 lần cho email này. Bạn tìm lại trong hộp thư, hoặc nhắn CLB để tụi mình giúp nhé.',
    })
    app.post('/auth/password-link', { onRequest: needsEmail }, async (request) => {
      await linkPerIp(request)
      await linkSpacing(request)
      await linkPerEmail(request)
      return requestPasswordLink(request, request.body)
    })

    const linkUseLimit = { rateLimit: { max: 30, timeWindow: '15 minutes' } }
    app.post('/auth/password-link/check', { onRequest: needsEmail, config: linkUseLimit }, async (request, reply) => {
      await checkPasswordLink(request.body)
      return reply.code(204).send()
    })
    app.post('/auth/password-link/use', { onRequest: needsEmail, config: linkUseLimit }, async (request, reply) => {
      await resetPasswordWithLink(request, request.body)
      return reply.code(204).send()
    })

    // Các máy đang đăng nhập của chính mình (AUTH-08).
    app.get('/auth/sessions', { preHandler: requireSelf }, async (request) => listOwnSessions(currentUser(request).id, request.sessionId))
    app.post('/auth/sessions/revoke-others', { preHandler: requireSelf }, async (request) => revokeOtherSessions(request, currentUser(request).id))
    app.post<{ Params: { id: string } }>('/auth/sessions/:id/revoke', { preHandler: requireSelf }, async (request) =>
      revokeOtherSessions(request, currentUser(request).id, request.params.id),
    )

    // ─────────────────────────────────────────────────────────────────────────
    // XÁC THỰC 2 LỚP (TOTP) — B3
    // ─────────────────────────────────────────────────────────────────────────

    /** Bước 1: Xác minh lại mật khẩu và khởi tạo mã QR / khóa nhập tay */
    // Ba route kiểm mật khẩu hoặc mã dưới đây: giới hạn để không dò được (SEC-05).
    const guessLimit = { rateLimit: { max: 10, timeWindow: '15 minutes' } }

    app.post(
      '/auth/two-factor/setup',
      { preHandler: requirePasswordSession, config: guessLimit },
      async (request) => {
        const user = currentUser(request)
        const input = setupTwoFactorSchema.parse(request.body)
        return initiateTwoFactorSetup(user.id, input.password, config, request)
      },
    )

    /** Bước 2: Xác nhận mã 6 số đầu tiên -> kích hoạt 2FA, sinh 10 mã khôi phục */
    app.post(
      '/auth/two-factor/confirm',
      { preHandler: requirePasswordSession, config: guessLimit },
      async (request) => {
        const user = currentUser(request)
        const input = confirmTwoFactorSchema.parse(request.body)
        if (!request.sessionId) throw unauthenticated()
        const { recoveryCodes } = await confirmTwoFactorSetup(user.id, request.sessionId, input.code, config, request)
        return { recoveryCodes, me: await verifiedMe(user.id) }
      },
    )

    /** Xác thực bước 2 khi đăng nhập: nhận mã 6 số hoặc 1 mã khôi phục. Ngoài giới hạn theo IP còn khóa theo tài khoản. */
    app.post(
      '/auth/two-factor/verify',
      {
        preHandler: requirePasswordSession,
        config: { rateLimit: { max: 10, timeWindow: '1 minute' } },
      },
      async (request) => {
        const user = currentUser(request)
        const input = verifyTwoFactorSchema.parse(request.body)
        if (!request.sessionId) throw unauthenticated()

        // Phiên đã qua rồi mà gửi lại (lần trước máy chủ nhận nhưng mạng rớt lúc trả lời): coi như xong, không tốn thêm mã.
        if (!request.twoFactorVerified) await verifyTwoFactorChallenge(request.sessionId, user.id, input.code, config, request)
        return verifiedMe(user.id)
      },
    )

    app.get('/auth/two-factor/status', { preHandler: requireSelf }, async (request) => twoFactorStatus(currentUser(request).id))

    /** Tạo lại 10 mã khôi phục mới (yêu cầu mật khẩu) */
    app.post(
      '/auth/two-factor/recovery-codes',
      { preHandler: requireSelf, config: guessLimit },
      async (request) => {
        const user = currentUser(request)
        const input = setupTwoFactorSchema.parse(request.body)
        const { recoveryCodes } = await regenerateRecoveryCodes(user.id, input.password, config, request)
        return { recoveryCodes, me: await verifiedMe(user.id) }
      },
    )
  }
}
