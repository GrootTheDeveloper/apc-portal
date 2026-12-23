import type { FastifyInstance } from 'fastify'

import { currentUser, requireRole, requireSelf } from '../auth/rbac.js'
import { addAchievement, approveAchievement, archiveAchievement, getShowcase, listAchievements, returnAchievement, saveShowcase, updateAchievement } from './service.js'

type IdParams = { Params: { id: string } }

/** Thành tích trên trang cá nhân: bạn ấy tự thêm, ghim, ẩn; Ban Chủ nhiệm xác nhận. */
export async function achievementRoutes(app: FastifyInstance) {
  const member = { preHandler: requireSelf }
  app.get('/portal/me/showcase', member, async (request) => getShowcase(currentUser(request).id))
  app.put('/portal/me/showcase', member, async (request) => saveShowcase(currentUser(request).id, request.body))
  app.post('/portal/me/achievements', member, async (request, reply) => reply.code(201).send(await addAchievement(currentUser(request).id, request.body)))
  app.patch<IdParams>('/portal/me/achievements/:id', member, async (request) => updateAchievement(currentUser(request).id, request.params.id, request.body))
  app.delete<IdParams>('/portal/me/achievements/:id', member, async (request) => archiveAchievement(currentUser(request).id, request.params.id))

  const board = { preHandler: requireRole('BOARD') }
  app.get('/admin/achievements', board, async (request) => listAchievements(request.query))
  app.post<IdParams>('/admin/achievements/:id/approve', board, async (request) => approveAchievement(request, request.params.id))
  app.post<IdParams>('/admin/achievements/:id/return', board, async (request) => returnAchievement(request, request.params.id))
}
