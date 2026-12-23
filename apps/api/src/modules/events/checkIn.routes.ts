import type { FastifyInstance, FastifyRequest } from 'fastify'

import type { AppConfig } from '../../config.js'
import { createBodyCodeRateLimitKey, createLookupAttemptLimiter, createSourceIpLimiter } from '../../lib/rateLimit.js'
import { requireAuth } from '../auth/rbac.js'
import { getMyAttendance, reportBusy, sendAppeal, withdrawAppeal, withdrawBusy } from './absence.service.js'
import { checkInGuest, checkInMember, lookupGuestCheckIn, lookupMemberCheckIn } from './selfCheckIn.service.js'

type EventParams = { Params: { id: string } }

const TOO_MANY = 'Bạn nhập sai mã hơi nhiều lần. Bạn chờ 15 phút rồi thử lại, hoặc ra bàn đón khách để tụi mình ghi tên giúp nhé.'

/** Người tới buổi tự điểm danh, báo bận, báo bị ghi vắng. Mã luôn nằm trong body để không vào log (OPS-11). */
export function registerCheckInRoutes(app: FastifyInstance, config: AppConfig) {
  // Lượt đúng không xóa ô đếm: ai có sẵn một mã đúng cũng không xen kẽ để dò mã của buổi khác được.
  const memberGuesses = createLookupAttemptLimiter({
    prefix: 'check-in',
    maxAttempts: config.LOOKUP_MAX_ATTEMPTS,
    extractEmail: (request) => request.user?.id ?? '',
    message: TOO_MANY,
    clearOnSuccess: false,
  })
  // Cả phòng thường chung một địa chỉ mạng của trường, nên khách có trần rộng hơn, đếm chung theo địa chỉ.
  const guestGuesses = createLookupAttemptLimiter({
    prefix: 'check-in-guest',
    maxAttempts: config.LOOKUP_MAX_ATTEMPTS * 10,
    extractEmail: () => '',
    message: TOO_MANY,
    clearOnSuccess: false,
  })
  const limitPerSourceIp = createSourceIpLimiter(app, { prefix: 'check-in-guest', max: 300 })
  /** Trần cho mỗi buổi từ mọi địa chỉ gộp lại. */
  const limitPerEvent = {
    rateLimit: { max: 600, timeWindow: '15 minutes', hook: 'preHandler' as const, keyGenerator: createBodyCodeRateLimitKey('check-in-event') },
  }

  /** Trần theo tài khoản, đếm mọi lượt: đổi địa chỉ mạng hay gửi cùng lúc cũng không dò thêm được. */
  const limitPerAccount = {
    rateLimit: { max: 30, timeWindow: '15 minutes', hook: 'preHandler' as const, keyGenerator: (request: FastifyRequest) => `check-in-account:${request.user?.id ?? request.ip}` },
  }

  const member = { preHandler: [requireAuth, memberGuesses.limit], config: limitPerAccount }
  /** Thành viên xem mã này là buổi nào, mình đã có mặt chưa. */
  app.post('/portal/check-in/lookup', member, memberGuesses.wrap(async (request) => lookupMemberCheckIn(request, request.body)))
  /** Thành viên ghi mình có mặt; gửi lại trả giờ vào lần đầu. */
  app.post('/portal/check-in', member, memberGuesses.wrap(async (request) => checkInMember(request, request.body)))

  const guest = { preHandler: [limitPerSourceIp, guestGuesses.limit], config: limitPerEvent }
  /** Khách kiểm mã trước khi điền email. */
  app.post('/public/check-ins/lookup', guest, guestGuesses.wrap(async (request) => lookupGuestCheckIn(request.body)))
  /** Khách ghi có mặt bằng email; chưa giữ chỗ thì NEEDS_INFO, gửi lại kèm `guest`. */
  app.post('/public/check-ins', guest, guestGuesses.wrap(async (request) => checkInGuest(request.body)))

  /** Phần của mình ở một buổi: báo bận, kết quả, lời báo bị ghi vắng. */
  app.get<EventParams>('/portal/events/:id/my-attendance', { preHandler: requireAuth }, async (request) => getMyAttendance(request, request.params.id))
  app.post<EventParams>('/portal/events/:id/busy', { preHandler: requireAuth }, async (request) => reportBusy(request, request.params.id, request.body))
  app.post<EventParams>('/portal/events/:id/busy/cancel', { preHandler: requireAuth }, async (request) => withdrawBusy(request, request.params.id))
  app.post<EventParams>('/portal/events/:id/appeal', { preHandler: requireAuth }, async (request, reply) => {
    reply.code(201)
    return sendAppeal(request, request.params.id, request.body)
  })
  app.post<EventParams>('/portal/events/:id/appeal/cancel', { preHandler: requireAuth }, async (request) => withdrawAppeal(request, request.params.id))
}
