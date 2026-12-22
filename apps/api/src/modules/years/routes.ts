import type { FastifyInstance } from 'fastify'

import { requireRole } from '../auth/rbac.js'
import type { ExportsContext } from '../exports/service.js'
import { copyPrograms, createProgram, createProgramEvent, getPlan, getPlanOptions, updateProgram } from './programs.js'
import { exportYear, getYear, listYearMembers, listYears, relockYear, reopenYear, updateYear } from './service.js'

const idOf = (request: { params: unknown }) => (request.params as { id: string }).id

export const yearRoutes = (context: ExportsContext) =>
  async function register(app: FastifyInstance) {
    const board = { preHandler: requireRole('BOARD') }

    app.get('/admin/years', board, () => listYears())
    app.get('/admin/years/:startYear', board, (request) => getYear(request))
    app.patch('/admin/years/:startYear', board, (request) => updateYear(request))
    app.post('/admin/years/:startYear/reopen', board, (request) => reopenYear(request))
    app.post('/admin/years/:startYear/lock', board, (request) => relockYear(request))
    app.get('/admin/years/:startYear/members', board, (request) => listYearMembers(request))
    app.post('/admin/years/:startYear/export', board, async (request, reply) => reply.code(201).send(await exportYear(request, context)))

    // Kế hoạch năm: quản lý ban chỉ xem (docs/02 mục 8.8). `current` là năm đang chạy.
    app.get('/admin/years/:startYear/programs', { preHandler: requireRole('DEPARTMENT_MANAGER', 'BOARD') }, (request) => getPlan(request))
    app.get('/admin/years/:startYear/programs/options', board, (request) => getPlanOptions(request))
    app.post('/admin/years/:startYear/programs', board, async (request, reply) => reply.code(201).send(await createProgram(request)))
    app.post('/admin/years/:startYear/programs/copy', board, (request) => copyPrograms(request))
    app.patch('/admin/year-programs/:id', board, (request) => updateProgram(request, idOf(request)))
    app.post('/admin/year-programs/:id/event', board, async (request, reply) => reply.code(201).send(await createProgramEvent(request, idOf(request))))
  }
