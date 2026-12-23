import type { FastifyInstance } from 'fastify'

import { requireRole } from '../auth/rbac.js'
import type { ExportsContext } from '../exports/service.js'
import { createEntry, exportLedger, exportSettlement, getLedger, getLedgerOptions, sendReceipt, updateEntry } from './service.js'

type Entry = { Params: { id: string } }

/** Sổ thu chi của CLB: chỉ Ban Chủ nhiệm. */
export const ledgerRoutes = (context: ExportsContext) =>
  async function register(app: FastifyInstance) {
    const board = { preHandler: requireRole('BOARD') }

    app.get('/admin/ledger', board, (request) => getLedger(request.query))
    app.get('/admin/ledger/options', board, (request) => getLedgerOptions(request.query))
    app.post('/admin/ledger', board, async (request, reply) => reply.code(201).send(await createEntry(request)))
    app.patch<Entry>('/admin/ledger/:id', board, (request) => updateEntry(request, request.params.id))
    app.get<Entry>('/admin/ledger/:id/receipt', board, (request, reply) => sendReceipt(context, reply, request.params.id))
    app.post('/admin/ledger/export', board, async (request, reply) => reply.code(201).send(await exportLedger(request, context)))
    app.post<{ Params: { eventId: string } }>('/admin/ledger/events/:eventId/export', board, async (request, reply) =>
      reply.code(201).send(await exportSettlement(request, request.params.eventId, context)))
  }
