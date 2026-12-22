import type { FastifyInstance } from 'fastify'

import { requireRole } from '../auth/rbac.js'
import { correctResult, decideApplications, notifyResult, recordOfferReply, resultMessage } from './results.service.js'

type Params = { id: string; applicationId: string }

/** Chốt, báo, ghi trả lời, sửa kết quả tuyển: chỉ Ban Chủ nhiệm (docs/02 mục 8.1). */
export async function resultRoutes(app: FastifyInstance) {
  const board = { preHandler: requireRole('BOARD') }
  const path = '/admin/recruitment/:id/applications/:applicationId'

  app.post<{ Params: Params }>('/admin/recruitment/:id/decisions', board, (request) => decideApplications(request, request.params.id, request.body))
  app.get<{ Params: Params }>(`${path}/message`, board, (request) => resultMessage(request.params.id, request.params.applicationId, request.query))
  app.post<{ Params: Params }>(`${path}/result-notified`, board, (request) => notifyResult(request, request.params.id, request.params.applicationId, request.body))
  app.post<{ Params: Params }>(`${path}/reply`, board, (request) => recordOfferReply(request, request.params.id, request.params.applicationId, request.body))
  app.post<{ Params: Params }>(`${path}/correct-result`, board, (request) => correctResult(request, request.params.id, request.params.applicationId, request.body))
}
