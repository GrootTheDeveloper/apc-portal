import type { FastifyInstance } from 'fastify'

import { requireRole } from '../auth/rbac.js'
import { getToday } from './service.js'

export async function overviewRoutes(app: FastifyInstance) {
  /** Trang Hôm nay (PAGE-MGT-01): sự kiện hôm nay, việc đang chờ theo vai và phạm vi của người gọi. */
  app.get('/admin/today', { preHandler: requireRole('DEPARTMENT_MANAGER', 'BOARD', 'TECH_ADMIN') }, (request) => getToday(request))
}
