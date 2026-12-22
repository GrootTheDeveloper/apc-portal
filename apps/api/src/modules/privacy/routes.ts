import type { FastifyInstance } from 'fastify'

import { db } from '../../db/client.js'
import { forbidden } from '../../lib/errors.js'
import { currentUser, requireAuth, requireRole, requireScope } from '../auth/rbac.js'
import type { ExportsContext } from '../exports/service.js'
import { getMemberConsents, getMyConsents, setMyConsent } from './consents.service.js'
import {
  anonymizeDataRequest,
  countDataRequests,
  createDataRequest,
  eraseDataRequest,
  exportDataRequest,
  findRequestRecords,
  getDataRequest,
  getMyDataRequest,
  listDataRequests,
  listMyDataRequests,
  processDataRequest,
  recordDataRequest,
} from './dataRequests.service.js'
import { listExpiring } from '../retention/service.js'
import { exportMyData } from './selfExport.js'

type IdParams = { Params: { id: string } }

const BOARD = requireRole('BOARD')
const MEMBER_IN_SCOPE = [
  requireRole('DEPARTMENT_MANAGER', 'BOARD'),
  requireScope(({ id }) => db.user.findUnique({ where: { id }, select: { departmentId: true } })),
]

/** Quyền riêng tư của thành viên (B5, FLOW-28). */
export function privacyRoutes(context: ExportsContext) {
  return async function registerPrivacyRoutes(app: FastifyInstance) {
    app.get('/portal/privacy/consents', { preHandler: requireAuth }, async (request) =>
      getMyConsents(currentUser(request).id),
    )
    app.put('/portal/privacy/consents', { preHandler: requireAuth }, async (request) =>
      setMyConsent(currentUser(request).id, request.body),
    )

    app.get<IdParams>('/admin/members/:id/consents', { preHandler: MEMBER_IN_SCOPE }, async (request) =>
      getMemberConsents(currentUser(request), request.params.id),
    )
    // Không ai được đồng ý thay thành viên, kể cả BOARD (MEM-12): khai báo route để trả 403 rõ ràng.
    app.put<IdParams>('/admin/members/:id/consents', { preHandler: MEMBER_IN_SCOPE }, async () => {
      throw forbidden('Chỉ thành viên được tự bật hoặc tắt đồng ý công khai của mình.')
    })

    // Mật khẩu nằm trong body nên là POST; số lần trong ngày đếm theo nhật ký, xem selfExport.ts.
    app.post(
      '/portal/me/data-export',
      { preHandler: requireAuth, config: { rateLimit: { max: 10, timeWindow: '1 minute' } } },
      async (request, reply) => reply.header('Cache-Control', 'no-store').send(await exportMyData(request)),
    )

    app.get('/portal/data-requests', { preHandler: requireAuth }, async (request) =>
      listMyDataRequests(currentUser(request).id, request.query),
    )
    app.post('/portal/data-requests', { preHandler: requireAuth }, async (request, reply) =>
      reply.code(201).send(await createDataRequest(request, request.body)),
    )
    app.get<IdParams>('/portal/data-requests/:id', { preHandler: requireAuth }, async (request) =>
      getMyDataRequest(currentUser(request).id, request.params.id),
    )

    app.get('/admin/data-requests', { preHandler: BOARD }, async (request) => listDataRequests(request.query))
    app.post('/admin/data-requests', { preHandler: BOARD }, async (request, reply) => reply.code(201).send(await recordDataRequest(request, request.body)))
    app.get('/admin/data-requests/counts', { preHandler: BOARD }, async () => countDataRequests())
    app.get('/admin/data-requests/expiring', { preHandler: BOARD }, async () => listExpiring())
    app.get<IdParams>('/admin/data-requests/:id/found', { preHandler: BOARD }, async (request) => findRequestRecords(request.params.id))
    app.post<IdParams>('/admin/data-requests/:id/erase', { preHandler: BOARD }, async (request) => eraseDataRequest(request, request.params.id, request.body))
    app.get<IdParams>('/admin/data-requests/:id', { preHandler: BOARD }, async (request) =>
      getDataRequest(request.params.id),
    )
    app.patch<IdParams>('/admin/data-requests/:id', { preHandler: BOARD }, async (request) =>
      processDataRequest(request, request.params.id, request.body),
    )
    app.post<IdParams>('/admin/data-requests/:id/export', { preHandler: BOARD }, async (request) =>
      exportDataRequest(request, context, request.params.id, request.body),
    )
    app.post<IdParams>('/admin/data-requests/:id/anonymize', { preHandler: BOARD }, async (request) =>
      anonymizeDataRequest(request, request.params.id, request.body),
    )
  }
}
