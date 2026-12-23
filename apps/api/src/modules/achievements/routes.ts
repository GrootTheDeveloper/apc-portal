import type { FastifyInstance } from 'fastify'

import { currentUser, requireRole, requireSelf } from '../auth/rbac.js'
import type { FilesContext } from '../files/service.js'
import { addAchievement, approveAchievement, archiveAchievement, getShowcase, listAchievements, returnAchievement, saveShowcase, sendProof, updateAchievement } from './service.js'

type IdParams = { Params: { id: string } }
type ProofParams = { Params: { id: string; proofId: string } }

/** Thành tích trên trang cá nhân: bạn ấy tự thêm, ghim, ẩn; Ban Chủ nhiệm xác nhận. */
export function achievementRoutes(context: Pick<FilesContext, 'storage'>) {
  return async (app: FastifyInstance) => {
    const member = { preHandler: requireSelf }
    app.get('/portal/me/showcase', member, async (request) => getShowcase(currentUser(request).id))
    app.put('/portal/me/showcase', member, async (request) => saveShowcase(currentUser(request).id, request.body))
    app.post('/portal/me/achievements', member, async (request, reply) => reply.code(201).send(await addAchievement(currentUser(request).id, request.body)))
    app.patch<IdParams>('/portal/me/achievements/:id', member, async (request) => updateAchievement(currentUser(request).id, request.params.id, request.body))
    app.get<ProofParams>('/portal/me/achievements/:id/proofs/:proofId', member, async (request, reply) => sendProof(context, reply, request.params.id, request.params.proofId, currentUser(request).id))
    app.delete<IdParams>('/portal/me/achievements/:id', member, async (request) => archiveAchievement(currentUser(request).id, request.params.id))

    const board = { preHandler: requireRole('BOARD') }
    app.get('/admin/achievements', board, async (request) => listAchievements(request.query))
    app.get<ProofParams>('/admin/achievements/:id/proofs/:proofId', board, async (request, reply) => sendProof(context, reply, request.params.id, request.params.proofId))
    app.post<IdParams>('/admin/achievements/:id/approve', board, async (request) => approveAchievement(request, request.params.id))
    app.post<IdParams>('/admin/achievements/:id/return', board, async (request) => returnAchievement(request, request.params.id))
  }
}
