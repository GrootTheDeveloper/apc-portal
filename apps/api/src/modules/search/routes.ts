import type { FastifyInstance } from 'fastify'

import { requireRole } from '../auth/rbac.js'
import { searchAdmin } from './service.js'

export async function searchRoutes(app: FastifyInstance) {
  // POST để từ khóa (có thể là MSSV, số Zalo) không nằm trên URL và trong nhật ký truy cập (OPS-11).
  app.post('/admin/search', { preHandler: requireRole('DEPARTMENT_MANAGER', 'BOARD') }, (request) => searchAdmin(request))
}
