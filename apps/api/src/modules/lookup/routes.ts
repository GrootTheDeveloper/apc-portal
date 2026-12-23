import type { FastifyInstance } from 'fastify'

import type { AppConfig } from '../../config.js'
import { createLookupAttemptLimiter, createSourceIpLimiter } from '../../lib/rateLimit.js'
import { lookupByCode } from './service.js'

export function lookupRoutes(config: AppConfig) {
  return async function registerLookupRoutes(app: FastifyInstance) {
    const limitPerSourceIp = createSourceIpLimiter(app, {
      prefix: 'lookup',
      message: 'Mạng này đã tra cứu nhiều lần rồi. Bạn nghỉ khoảng 15 phút rồi thử lại, hoặc nhắn fanpage để tụi mình tìm giúp nhé.',
    })
    // Chỉ lượt sai mới tính, để người gõ đúng xem lại bao nhiêu lần cũng được (SEC-05).
    const attempts = createLookupAttemptLimiter({
      prefix: 'lookup',
      maxAttempts: config.LOOKUP_MAX_ATTEMPTS,
      message: 'Bạn gõ chưa khớp nhiều lần rồi. Bạn nghỉ khoảng 15 phút rồi thử lại, hoặc nhắn fanpage để tụi mình tìm giúp nhé.',
    })

    /** Xem lại đơn vào CLB hoặc vé sự kiện bằng email và mã; mã nằm trong body để không vào log (OPS-11). */
    app.post('/public/lookup', { preHandler: [limitPerSourceIp, attempts.limit] }, attempts.wrap(async (request) => lookupByCode(request.body)))
  }
}
