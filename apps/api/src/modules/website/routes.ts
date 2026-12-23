import type { FastifyPluginAsync } from 'fastify'

import { currentUser, requireWebEditor } from '../auth/rbac.js'
import { getDraftSite, getOverview, getPage, getPublicSite, getVersion, publish, restoreVersion, savePage } from './service.js'

type Id = { Params: { id: string } }
type Key = { Params: { key: string } }

export const websiteRoutes: FastifyPluginAsync = async (app) => {
  app.get('/public/site', () => getPublicSite())

  app.register(async (admin) => {
    admin.addHook('preHandler', requireWebEditor)
    admin.get('/admin/website', (request) => getOverview(currentUser(request)))
    admin.get('/admin/website/preview', () => getDraftSite())
    admin.get<Key>('/admin/website/pages/:key', (request) => getPage(currentUser(request), request.params.key))
    admin.put<Key>('/admin/website/pages/:key', (request) => savePage(currentUser(request), request.params.key, request.body))
    admin.post('/admin/website/publish', (request) => publish(request, request.body))
    admin.get<Id>('/admin/website/versions/:id', (request) => getVersion(request.params.id))
    admin.post<Id>('/admin/website/versions/:id/restore', (request) => restoreVersion(request, request.params.id, request.body))
  })
}
