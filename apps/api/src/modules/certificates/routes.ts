import type { FastifyInstance } from 'fastify'

import type { AppConfig } from '../../config.js'
import { createLookupAttemptLimiter, createSourceIpLimiter } from '../../lib/rateLimit.js'
import { requireAuth } from '../auth/rbac.js'
import { getGuestCertificate, getMyCertificate, issueTenure, verifyCertificate } from './service.js'

/** Giấy xác nhận: xem để in, tự lấy giấy thời gian và vai trò, và kiểm giấy bằng mã. */
export function certificateRoutes(config: AppConfig) {
  return async function registerCertificateRoutes(app: FastifyInstance) {
    app.get<{ Params: { id: string } }>('/portal/certificates/:id', { preHandler: requireAuth }, async (request) =>
      getMyCertificate(request, request.params.id, config.WEB_URL),
    )
    app.post('/portal/certificates', { preHandler: requireAuth }, async (request) => issueTenure(request))

    // Văn phòng khoa có thể kiểm cả xấp giấy từ một địa chỉ.
    const limitVerify = createSourceIpLimiter(app, { prefix: 'certificate-verify', max: 120 })
    app.post('/public/certificates/verify', { preHandler: limitVerify }, async (request) => verifyCertificate(request.body))

    const limitPerSourceIp = createSourceIpLimiter(app, { prefix: 'guest-certificate' })
    const attempts = createLookupAttemptLimiter({ prefix: 'guest-certificate', maxAttempts: config.LOOKUP_MAX_ATTEMPTS })
    /** Email và mã vé nằm trong body để không vào log (OPS-11). */
    app.post(
      '/public/event-registrations/certificate',
      { preHandler: [limitPerSourceIp, attempts.limit] },
      attempts.wrap(async (request) => getGuestCertificate(request.body, config.WEB_URL)),
    )
  }
}
