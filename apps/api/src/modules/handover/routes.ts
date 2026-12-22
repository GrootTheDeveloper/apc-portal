import type { FastifyInstance } from 'fastify'

import { requireAuth, requireRole } from '../auth/rbac.js'
import type { ExportsContext } from '../exports/service.js'
import { acceptItem, exportHandover, getHandover, scheduleHandover, updateHandover } from './service.js'

/** Bàn giao nhiệm kỳ: Ban Chủ nhiệm soạn và lên lịch, người nhận bấm "Đã nhận" phần của mình. */
export const handoverRoutes = (context: ExportsContext) =>
  async function register(app: FastifyInstance) {
    const board = { preHandler: requireRole('BOARD') }

    app.get('/admin/years/:startYear/handover', board, (request) => getHandover(request))
    app.patch('/admin/years/:startYear/handover', board, (request) => updateHandover(request))
    app.post('/admin/years/:startYear/handover/schedule', board, (request) => scheduleHandover(request))
    app.post('/admin/years/:startYear/handover/export', board, async (request, reply) => reply.code(201).send(await exportHandover(request, context)))
    app.post('/portal/handover/:itemId/accept', { preHandler: requireAuth }, (request) => acceptItem(request, (request.params as { itemId: string }).itemId))
  }
