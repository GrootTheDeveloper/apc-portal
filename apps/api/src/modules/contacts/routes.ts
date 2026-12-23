import type { FastifyInstance } from 'fastify'

import { requireRole } from '../auth/rbac.js'
import { comparePeople, markDifferent, mergeContacts, searchPeople, splitContact } from './merge.js'
import { createContact, getContact, inviteContact, recordKeepConsent, searchContacts, stopContact, updateContact } from './service.js'

type IdParams = { Params: { id: string } }

/** Người quanh CLB: cựu thành viên, khách quen, diễn giả, đối tác (MEM-16). Chỉ Ban Chủ nhiệm. */
export async function contactRoutes(app: FastifyInstance) {
  const board = { preHandler: requireRole('BOARD') }

  // POST để tên, số Zalo, email đang tìm không nằm trên URL.
  app.post('/admin/contacts/search', board, async (request) => searchContacts(request.body))
  app.post('/admin/people/search', board, async (request) => searchPeople(request.body))
  app.post('/admin/contacts', board, async (request, reply) => reply.code(201).send(await createContact(request)))
  app.post('/admin/contacts/merge', board, async (request) => mergeContacts(request))
  app.post('/admin/contacts/not-same', board, async (request) => markDifferent(request))

  app.get<IdParams>('/admin/contacts/:id', board, async (request) => getContact(request.params.id))
  app.get<{ Params: { id: string; otherId: string } }>('/admin/contacts/:id/compare/:otherId', board, async (request) => comparePeople(request.params.id, request.params.otherId))
  app.patch<IdParams>('/admin/contacts/:id', board, async (request) => updateContact(request, request.params.id))
  app.post<IdParams>('/admin/contacts/:id/invite', board, async (request) => inviteContact(request, request.params.id))
  app.post<IdParams>('/admin/contacts/:id/stop-contact', board, async (request) => stopContact(request, request.params.id))
  app.post<IdParams>('/admin/contacts/:id/consent', board, async (request) => recordKeepConsent(request, request.params.id))
  app.post<IdParams>('/admin/contacts/:id/split', board, async (request) => splitContact(request, request.params.id))
}
