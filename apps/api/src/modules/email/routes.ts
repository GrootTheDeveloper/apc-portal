import type { FastifyInstance } from 'fastify'

import type { AppConfig } from '../../config.js'
import { db } from '../../db/client.js'
import { notFound } from '../../lib/errors.js'
import { getClubContact } from '../about/service.js'
import { currentUser, requireRole, requireScope } from '../auth/rbac.js'
import { listMessages, resetMessage, saveMessage, testMessage } from './messages.service.js'
import {
  enqueueEmail, getDelivery, getDeliveryAsIncident, listDeliveries, retryDelivery, searchDeliveriesAsIncident,
} from './service.js'

export const emailRoutes = (config: AppConfig) => async (app: FastifyInstance) => {
  const operators = requireRole('BOARD', 'TECH_ADMIN')
  const testLimit = { rateLimit: { max: 5, timeWindow: '1 minute' } }

  // Gửi email thử tới chính người bấm để kiểm tra hộp thư gửi. Đi qua hàng đợi như email thật.
  app.post(
    '/admin/email/test',
    { preHandler: operators, config: testLimit },
    async (request, reply) => {
      const { id } = currentUser(request)
      const user = await db.user.findUnique({ where: { id }, select: { email: true } })
      if (!user) throw notFound()
      const delivery = await enqueueEmail(db, { type: 'TEST', to: user.email, refType: 'USER', refId: id })
      return reply.code(202).send({ id: delivery.id })
    },
  )

  // Chỉ địa chỉ gửi, không trả tài khoản hay mật khẩu SMTP.
  app.get('/admin/email/status', { preHandler: operators }, async () => {
    const [contact, last] = await Promise.all([
      getClubContact(),
      db.notificationDelivery.findFirst({
        where: { status: { in: ['SENT', 'FAILED', 'RETRY'] }, attempts: { gt: 0 } }, orderBy: { updatedAt: 'desc' }, select: { lastError: true },
      }),
    ])
    return {
      from: /<([^>]+)>/.exec(config.SMTP_FROM)?.[1] ?? config.SMTP_FROM,
      configured: config.SMTP_FROM !== '',
      /** lượt gửi gần nhất không nối hoặc không đăng nhập được máy chủ thư */
      failing: /EAUTH|ECONN|ETIMEDOUT|ESOCKET|EDNS|EAI_AGAIN/.test(last?.lastError ?? ''),
      /** địa chỉ nhận thư trả lời; trống là về chính hộp thư gửi */
      replyTo: contact?.contactEmail ?? null,
    }
  })

  // Lời nhắn dùng chung cho email và Zalo (NTF-06): chỉ Ban Chủ nhiệm.
  const board = requireRole('BOARD')
  app.get('/admin/message-templates', { preHandler: board }, () => listMessages())
  app.put('/admin/message-templates/:key', { preHandler: board }, (request) => saveMessage(request, request.params, request.body))
  app.delete('/admin/message-templates/:key', { preHandler: board }, async (request, reply) => {
    await resetMessage(request, request.params, request.body)
    return reply.code(204).send()
  })
  app.post('/admin/message-templates/:key/test', { preHandler: board, config: testLimit }, async (request, reply) => {
    const { id } = await testMessage(currentUser(request).id, request.params)
    return reply.code(202).send({ id })
  })

  // Theo dõi email (O3, NTF-04). Trưởng ban: ban mình; BOARD: tất cả.
  const viewers = requireRole('DEPARTMENT_MANAGER', 'BOARD')
  app.get('/admin/email-deliveries', { preHandler: viewers }, (request) => listDeliveries(currentUser(request), request.query))
  app.get(
    '/admin/email-deliveries/:id',
    {
      preHandler: [
        viewers,
        requireScope(({ id }) => db.notificationDelivery.findUnique({ where: { id }, select: { departmentId: true } })),
      ],
    },
    (request) => getDelivery(currentUser(request), request.params),
  )
  // TECH_ADMIN chỉ theo quyền INCIDENT: mã sự cố và lý do nằm trong body (không đặt trên URL).
  app.post('/admin/email-deliveries/search', { preHandler: requireRole('TECH_ADMIN') }, (request) =>
    searchDeliveriesAsIncident(request, request.body),
  )
  app.post('/admin/email-deliveries/:id/metadata', { preHandler: requireRole('TECH_ADMIN') }, (request) =>
    getDeliveryAsIncident(request, request.params, request.body),
  )
  app.post('/admin/email-deliveries/:id/retry', { preHandler: requireRole('BOARD', 'TECH_ADMIN') }, (request) =>
    retryDelivery(request, currentUser(request), request.params, request.body),
  )
}
