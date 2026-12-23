import type { FastifyInstance } from 'fastify'

import { requireRole } from '../auth/rbac.js'
import type { ExportsContext } from '../exports/service.js'
import { importYear, inspectYearImport, yearCsvTemplate } from './import.js'
import { copyPrograms, createProgram, createProgramEvent, getPlan, getPlanOptions, updateProgram } from './programs.js'
import { listPublicYears } from './public.js'
import { exportReport, getReport, saveCopiedReport, updateReport, updateTargets } from './reports.service.js'
import { certifyReviews, fillReviews, finalizeReviews, listReviews, setReview } from './reviews.service.js'
import { getRollover, rollover, setStaying } from './rollover.service.js'
import { exportYear, getYear, listYearMembers, listYears, relockYear, reopenYear, updateYear } from './service.js'

const idOf = (request: { params: unknown }) => (request.params as { id: string }).id

export const yearRoutes = (context: ExportsContext) =>
  async function register(app: FastifyInstance) {
    app.get('/public/years', { config: { rateLimit: { max: 120, timeWindow: '1 minute' } } }, () => listPublicYears())

    const board = { preHandler: requireRole('BOARD') }

    app.get('/admin/years', board, () => listYears())
    app.get('/admin/years/import/template', board, async (_request, reply) =>
      reply.header('content-type', 'text/csv; charset=utf-8').header('content-disposition', 'attachment; filename="mau-nhap-nam-cu.csv"').send(yearCsvTemplate()))
    app.post('/admin/years/import/validate', board, (request) => inspectYearImport(request.body))
    app.post('/admin/years/import/commit', board, (request) => importYear(request))
    app.get('/admin/years/rollover', board, () => getRollover())
    app.put('/admin/years/:startYear/rollover/members', board, (request) => setStaying(request))
    app.post('/admin/years/:startYear/rollover', board, (request) => rollover(request))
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

    // Sơ kết: `:term` là 1, 2, 3, hoặc 0 cho cả năm. Lúc đọc, `current` là năm và học kỳ của hôm nay.
    app.patch('/admin/years/:startYear/targets', board, (request) => updateTargets(request))
    app.get('/admin/years/:startYear/reports/:term', board, (request) => getReport(request))
    app.patch('/admin/years/:startYear/reports/:term', board, (request) => updateReport(request))
    app.post('/admin/years/:startYear/reports/:term/copy', board, (request) => saveCopiedReport(request))
    app.post('/admin/years/:startYear/reports/:term/export', board, async (request, reply) => reply.code(201).send(await exportReport(request, context)))

    // Đánh giá học kỳ: quản lý ban chọn mức cho ban mình, chỉ Ban Chủ nhiệm chốt và cấp giấy khen.
    const reviewer = { preHandler: requireRole('DEPARTMENT_MANAGER', 'BOARD') }
    app.get('/admin/years/:startYear/reviews/:term', reviewer, (request) => listReviews(request))
    app.put('/admin/years/:startYear/reviews/:term/:userId', reviewer, (request) => setReview(request))
    app.post('/admin/years/:startYear/reviews/:term/fill', reviewer, (request) => fillReviews(request))
    app.post('/admin/years/:startYear/reviews/:term/finalize', board, (request) => finalizeReviews(request))
    app.post('/admin/years/:startYear/reviews/:term/certificates', board, (request) => certifyReviews(request))
  }
