import type { FastifyInstance } from 'fastify'

import { db } from '../../db/client.js'
import { currentUser, requireAuth, requireRole, requireScope } from '../auth/rbac.js'
import {
  changeProjectStatus,
  createAdminProject,
  getAdminProject,
  listAdminProjects,
  listProjectMemberOptions,
  reorderProjects,
  updateAdminProject,
} from './admin-projects.service.js'
import {
  addMilestone,
  addProjectLog,
  addProjectMember,
  getMyProject,
  getProjectInternal,
  updateMilestone,
  updateOperations,
  updateProjectMember,
} from './project-internal.service.js'

type Params = { id: string; milestoneId: string; userId: string }

export function adminProjectsRoutes() {
  return async function registerAdminProjectsRoutes(app: FastifyInstance) {
    const manager = { preHandler: requireRole('DEPARTMENT_MANAGER', 'BOARD') }
    const board = { preHandler: requireRole('BOARD') }
    // Dự án của ban khác trả 404 như không tồn tại (docs/02 §12.4).
    const inScope = {
      preHandler: [manager.preHandler, requireScope(({ id }) => db.project.findUnique({ where: { id }, select: { departmentId: true } }))],
    }
    const base = '/admin/content/projects'

    app.get(base, manager, (request) => listAdminProjects(currentUser(request), request.query))
    app.post(base, manager, async (request, reply) => reply.code(201).send(await createAdminProject(currentUser(request), request.body)))
    // Đăng ký trước /:id để không bị hiểu là mã dự án.
    app.get(`${base}/member-options`, manager, () => listProjectMemberOptions())
    app.put(`${base}/order`, board, (request) => reorderProjects(request))

    app.get<{ Params: Params }>(`${base}/:id`, inScope, (request) => getAdminProject(currentUser(request), request.params.id))
    app.patch<{ Params: Params }>(`${base}/:id`, inScope, (request) => updateAdminProject(currentUser(request), request.params.id, request.body))
    /** publish, unpublish, archive: chỉ BOARD. */
    app.patch<{ Params: Params }>(`${base}/:id/status`, board, (request) => changeProjectStatus(request, currentUser(request), request.params.id, request.body))

    // ─── NỘI BỘ ────────────────────────────────────────────────────────────

    app.get<{ Params: Params }>(`${base}/:id/internal`, inScope, (request) => getProjectInternal(currentUser(request), request.params.id))
    app.patch<{ Params: Params }>(`${base}/:id/internal`, inScope, (request) => updateOperations(request, request.params.id))
    app.post<{ Params: Params }>(`${base}/:id/milestones`, inScope, (request) => addMilestone(request.params.id, request.body))
    app.patch<{ Params: Params }>(`${base}/:id/milestones/:milestoneId`, inScope, (request) => updateMilestone(request.params.id, request.params.milestoneId, request.body))
    app.post<{ Params: Params }>(`${base}/:id/members`, inScope, (request) => addProjectMember(request, request.params.id))
    app.patch<{ Params: Params }>(`${base}/:id/members/:userId`, inScope, (request) => updateProjectMember(request, request.params.id, request.params.userId))

    // Người đang làm dự án: quyền kiểm trong service vì tùy từng dự án, không theo vai.
    app.get<{ Params: Params }>('/portal/projects/:id', { preHandler: requireAuth }, (request) => getMyProject(currentUser(request), request.params.id))
    app.post<{ Params: Params }>('/portal/projects/:id/logs', { preHandler: requireAuth }, (request) => addProjectLog(currentUser(request), request.params.id, request.body))
  }
}
