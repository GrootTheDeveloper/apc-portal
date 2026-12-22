import type { FastifyInstance } from 'fastify'

import { currentUser, requireRole } from '../auth/rbac.js'
import { listFollowUps, recordFollowUp } from './follow-ups.service.js'

/** Hỏi thăm các bạn lâu không thấy: trưởng ban xem ban mình, Ban Chủ nhiệm ghi. */
export async function followUpRoutes(app: FastifyInstance) {
  app.get('/admin/follow-ups', { preHandler: requireRole('DEPARTMENT_MANAGER', 'BOARD') }, async (request) => listFollowUps(currentUser(request)))
  app.patch<{ Params: { memberId: string } }>('/admin/follow-ups/:memberId', { preHandler: requireRole('BOARD') }, async (request) => recordFollowUp(request, request.params.memberId))
}
