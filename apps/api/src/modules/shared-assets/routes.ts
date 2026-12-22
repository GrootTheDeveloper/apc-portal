import type { FastifyInstance } from 'fastify'

import { requireRole } from '../auth/rbac.js'
import { createAsset, listAssets, updateAsset } from './service.js'

/** Đồ chung của CLB: chỉ Ban Chủ nhiệm. */
export async function sharedAssetRoutes(app: FastifyInstance) {
  const board = { preHandler: requireRole('BOARD') }

  app.get('/admin/shared-assets', board, () => listAssets())
  app.post('/admin/shared-assets', board, async (request, reply) => reply.code(201).send(await createAsset(request)))
  app.patch('/admin/shared-assets/:id', board, (request) => updateAsset(request, (request.params as { id: string }).id))
}
