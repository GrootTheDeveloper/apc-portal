import type { FastifyInstance } from 'fastify'

import { requireAuth } from '../auth/rbac.js'
import { archiveTask, createTask, getDepartmentView, setTaskDone } from './service.js'

const idOf = (request: { params: unknown }) => (request.params as { id: string }).id

export async function departmentRoutes(app: FastifyInstance) {
  app.get('/portal/department', { preHandler: requireAuth }, (request) => getDepartmentView(request, request.query))

  app.post('/portal/department/tasks', { preHandler: requireAuth }, async (request, reply) => {
    reply.code(201)
    return createTask(request, request.body)
  })
  app.post('/portal/department/tasks/:id/done', { preHandler: requireAuth }, (request) =>
    setTaskDone(request, idOf(request), request.body),
  )
  app.post('/portal/department/tasks/:id/archive', { preHandler: requireAuth }, (request) =>
    archiveTask(request, idOf(request)),
  )
}
