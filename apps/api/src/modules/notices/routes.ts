import type { FastifyInstance } from 'fastify'

import { currentUser, requireAuth } from '../auth/rbac.js'
import { listNotices, markRead } from './service.js'

/** Chuông: thông báo của chính người đang đăng nhập. */
export async function noticeRoutes(app: FastifyInstance) {
  app.get('/portal/notifications', { preHandler: requireAuth }, (request) => listNotices(currentUser(request), request.query))
  app.post('/portal/notifications/read', { preHandler: requireAuth }, (request) => markRead(currentUser(request), request.body))
}
