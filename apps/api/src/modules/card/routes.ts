import type { FastifyInstance } from 'fastify'

import type { AppConfig } from '../../config.js'
import { requireAuth } from '../auth/rbac.js'
import type { FilesContext } from '../files/service.js'
import { getMyCard, getPublicProfile, listFeaturedMembers, publicMemberAvatar, rotateMyCard } from './service.js'

/** Thẻ thành viên và hồ sơ công khai theo mã chia sẻ. */
export function cardRoutes(config: AppConfig, context: FilesContext) {
  return async function registerCardRoutes(app: FastifyInstance) {
    app.get('/portal/me/card', { preHandler: requireAuth }, async (request) => getMyCard(request, config.WEB_URL))
    app.post('/portal/me/card/rotate', { preHandler: requireAuth }, async (request) =>
      rotateMyCard(request, config.WEB_URL),
    )

    // Mã nằm trong body POST để không vào log URL; riêng ảnh phải là GET nên mã nằm trên URL (có chủ đích, như link chia sẻ).
    app.post(
      '/public/members/by-code',
      { config: { rateLimit: { max: 30, timeWindow: '1 minute' } } },
      async (request) => getPublicProfile(request.body),
    )
    app.get('/public/members/featured', async () => listFeaturedMembers())
    app.get(
      '/public/members/:code/avatar',
      { config: { rateLimit: { max: 120, timeWindow: '1 minute' } } },
      async (request, reply) => publicMemberAvatar(context, reply, (request.params as { code: string }).code),
    )
  }
}
