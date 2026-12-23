import type { FastifyInstance } from 'fastify'

import { type AppConfig, canSendEmail } from '../../config.js'
import { conflict } from '../../lib/errors.js'
import { requireRole } from '../auth/rbac.js'
import { audienceOptions } from './audience.js'
import { archiveMailing, createMailing, getMailing, listMailings, previewAudience, sendMailing, testMailing, updateMailing } from './service.js'

/** Soạn thư gửi nhiều người: chỉ Ban Chủ nhiệm. */
export const mailingRoutes = (config: AppConfig) => async (app: FastifyInstance) => {
  const board = { preHandler: requireRole('BOARD') }
  const mailbox = () => {
    if (!canSendEmail(config)) throw conflict('Máy chủ chưa kết nối hộp thư nên chưa gửi được. Bản nháp của bạn vẫn còn nhé.')
  }

  app.get('/admin/mailings', board, (request) => listMailings(request.query))
  app.get('/admin/mailings/options', board, () => audienceOptions())
  app.post('/admin/mailings/audience', board, (request) => previewAudience(request.body))
  app.get('/admin/mailings/:id', board, (request) => getMailing(request.params))
  app.post('/admin/mailings', board, async (request, reply) => reply.code(201).send(await createMailing(request, request.body)))
  app.patch('/admin/mailings/:id', board, (request) => updateMailing(request.params, request.body))
  app.delete('/admin/mailings/:id', board, async (request, reply) => {
    await archiveMailing(request.params)
    return reply.code(204).send()
  })
  app.post('/admin/mailings/:id/test', { ...board, config: { rateLimit: { max: 5, timeWindow: '1 minute' } } }, async (request, reply) => {
    mailbox()
    return reply.code(202).send(await testMailing(request, request.params))
  })
  app.post('/admin/mailings/:id/send', board, async (request, reply) => {
    mailbox()
    return reply.code(202).send(await sendMailing(request, request.params, request.body))
  })
}
