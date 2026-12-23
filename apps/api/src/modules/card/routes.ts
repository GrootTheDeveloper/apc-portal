import type { FastifyInstance } from 'fastify'

import type { AppConfig } from '../../config.js'
import { requireAuth, requireSelf } from '../auth/rbac.js'
import { getMyCard, rotateMyCard } from './service.js'

/** Thẻ thành viên của chính mình. Phần công khai theo mã chia sẻ nằm ở modules/faces. */
export function cardRoutes(config: AppConfig) {
  return async function registerCardRoutes(app: FastifyInstance) {
    app.get('/portal/me/card', { preHandler: requireSelf }, async (request) => getMyCard(request, config.WEB_URL))
    app.post('/portal/me/card/rotate', { preHandler: requireAuth }, async (request) => rotateMyCard(request, config.WEB_URL))
  }
}
