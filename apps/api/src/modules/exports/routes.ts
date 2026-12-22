import type { FastifyInstance } from 'fastify'
import { z } from 'zod'

import { requireSelf } from '../auth/rbac.js'
import { downloadExport, type ExportsContext } from './service.js'

const exportParamsSchema = z.object({ id: z.string().min(1).max(64) })

export function exportsRoutes(context: ExportsContext) {
  return async function registerExportsRoutes(app: FastifyInstance) {
    // Cựu thành viên vẫn nhận được tệp của yêu cầu dữ liệu cá nhân; tệp quản trị cũ thì `downloadExport` kiểm lại vai trò.
    app.get('/portal/exports/:id/download', { preHandler: requireSelf }, async (request, reply) => {
      const { id } = exportParamsSchema.parse(request.params)
      return downloadExport(context, request, reply, id)
    })
  }
}
