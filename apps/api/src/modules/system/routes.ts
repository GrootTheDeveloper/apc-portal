import type { FastifyInstance } from 'fastify'

import type { AppConfig } from '../../config.js'
import { currentUser, requireRole } from '../auth/rbac.js'
import type { FileStorage } from '../files/storage.js'
import { recordRestoreDrill, systemStatus } from './service.js'

/** Ban Chủ nhiệm chỉ xem; việc ghi lần thử khôi phục là của người giữ quyền kỹ thuật (docs/02 §8.6). */
export const systemRoutes = (config: AppConfig, { storage }: { storage: FileStorage }) => async (app: FastifyInstance) => {
  app.get(
    '/admin/system/status',
    { preHandler: requireRole('BOARD', 'TECH_ADMIN'), config: { rateLimit: { max: 30, timeWindow: '1 minute' } } },
    (request) => systemStatus(config, storage, currentUser(request)),
  )
  app.post('/admin/system/restore-drills', { preHandler: requireRole('TECH_ADMIN') }, async (request, reply) => {
    await recordRestoreDrill(request, request.body)
    return reply.code(204).send()
  })
}
