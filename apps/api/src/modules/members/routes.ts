import type { FastifyInstance } from 'fastify'

import type { AppConfig } from '../../config.js'
import type { FileStorage } from '../files/storage.js'
import { currentUser, requireRole } from '../auth/rbac.js'
import { exportMembers, importMembers, inspectMemberImport, memberCsvTemplate } from './import.js'
import { getHandover } from './handover.js'
import { addMemberNote, markForFollowUp } from './notes.service.js'
import { countMembers, getMemberDetail, listMembers, updateMember } from './service.js'
import { cancelScheduledChange, changeMemberStatus } from './status.service.js'

const BOARD = requireRole('BOARD')
const MANAGER_OR_BOARD = requireRole('DEPARTMENT_MANAGER', 'BOARD')

type IdParams = { Params: { id: string } }

export function memberRoutes(config: AppConfig, exportsContext: { storage: FileStorage }) {
  const options = () => ({ enforcePrivilegedMinimum: config.ENFORCE_PRIVILEGED_MINIMUM })

  return async function registerMemberRoutes(app: FastifyInstance) {
    app.get('/admin/members/import/template', { preHandler: BOARD }, async (_request, reply) => {
      return reply
        .header('Content-Disposition', 'attachment; filename="mau-nhap-thanh-vien.csv"')
        .type('text/csv; charset=utf-8')
        .send(await memberCsvTemplate())
    })

    app.post('/admin/members/import/validate', { preHandler: BOARD }, async (request) => inspectMemberImport(request.body))

    app.post('/admin/members/import/commit', { preHandler: BOARD }, async (request, reply) => {
      return reply.code(201).send(await importMembers(request, request.body))
    })

    app.post('/admin/members/export', { preHandler: BOARD }, async (request, reply) => {
      return reply.code(201).send(await exportMembers(request, request.body, exportsContext))
    })

    // POST để tên và MSSV đang tìm không nằm trên URL, nơi hay bị ghi vào log.
    app.post('/admin/members/search', { preHandler: MANAGER_OR_BOARD }, async (request) => {
      return listMembers(currentUser(request), request.body)
    })

    app.get('/admin/members/counts', { preHandler: MANAGER_OR_BOARD }, async (request) => countMembers(currentUser(request)))

    app.get<IdParams>('/admin/members/:id', { preHandler: MANAGER_OR_BOARD }, async (request) => {
      return getMemberDetail(request, request.params.id)
    })

    app.patch<IdParams>('/admin/members/:id', { preHandler: BOARD }, async (request) => {
      return updateMember(request, request.params.id, request.body)
    })

    // Đang giữ những gì, giao được cho ai: mở ở hộp Ra trường, Rời CLB.
    app.get<IdParams>('/admin/members/:id/handover', { preHandler: BOARD }, async (request) => getHandover(request.params.id))

    app.post<IdParams>('/admin/members/:id/status', { preHandler: BOARD }, async (request) => changeMemberStatus(request, request.params.id, request.body, options()))

    app.post<{ Params: { id: string; changeId: string } }>('/admin/members/:id/status/:changeId/cancel', { preHandler: BOARD }, async (request, reply) => {
      await cancelScheduledChange(request, request.params.id, request.params.changeId)
      return reply.code(204).send()
    })

    app.post<IdParams>('/admin/members/:id/notes', { preHandler: BOARD }, async (request, reply) => reply.code(201).send(await addMemberNote(request, request.params.id, request.body)))

    app.post<IdParams>('/admin/members/:id/follow-ups', { preHandler: BOARD }, async (request, reply) => reply.code(201).send(await markForFollowUp(request, request.params.id, request.body)))
  }
}
