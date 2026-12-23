import type { FastifyInstance, preHandlerAsyncHookHandler } from 'fastify'

import type { FileStorage } from '../files/storage.js'
import { copyTemplateTasks, createEventTask, getPrep, listPrepPeople, removeOrganizer, saveOrganizer, savePaper, sendPaperFile, updateEventTask } from './prep.service.js'
import { exportPresent, getEventSummary, openRecap, saveWrapUp } from './summary.service.js'

type Event = { Params: { id: string } }
type Task = { Params: { id: string; taskId: string } }
type Organizer = { Params: { id: string; userId: string } }
type Paper = { Params: { id: string; kind: string } }

/** Chuẩn bị và tổng kết buổi. Mọi route `/admin/events/:id/*` ở đây dùng `preHandler` nhận vào: đúng vai, đúng ban. */
export function registerPrepRoutes(app: FastifyInstance, preHandler: preHandlerAsyncHookHandler[], context: { storage: FileStorage }) {
  /** Mọi thứ của tab Chuẩn bị trong một lần gọi: việc, ban tổ chức, giấy tờ, lần trước, mẫu việc. */
  app.get<Event>('/admin/events/:id/prep', { preHandler }, async (request) => getPrep(request, request.params.id))
  app.get<Event>('/admin/events/:id/prep/people', { preHandler }, async () => listPrepPeople())

  app.post<Event>('/admin/events/:id/tasks', { preHandler }, async (request, reply) => reply.code(201).send(await createEventTask(request, request.params.id, request.body)))
  app.post<Event>('/admin/events/:id/tasks/from-template', { preHandler }, async (request, reply) =>
    reply.code(201).send(await copyTemplateTasks(request, request.params.id, request.body)),
  )
  app.patch<Task>('/admin/events/:id/tasks/:taskId', { preHandler }, async (request) => updateEventTask(request, request.params.id, request.params.taskId, request.body))

  app.put<Organizer>('/admin/events/:id/organizers/:userId', { preHandler }, async (request) => saveOrganizer(request.params.id, request.params.userId, request.body))
  app.delete<Organizer>('/admin/events/:id/organizers/:userId', { preHandler }, async (request) => removeOrganizer(request.params.id, request.params.userId))

  app.put<Paper>('/admin/events/:id/papers/:kind', { preHandler }, async (request) => savePaper(request, request.params.id, request.params.kind, request.body))
  app.get<Paper>('/admin/events/:id/papers/:kind/file', { preHandler }, async (request, reply) => sendPaperFile(context, reply, request.params.id, request.params.kind))

  app.get<Event>('/admin/events/:id/summary', { preHandler }, async (request) => getEventSummary(request, request.params.id))
  app.patch<Event>('/admin/events/:id/wrap-up', { preHandler }, async (request) => saveWrapUp(request, request.params.id, request.body))
  app.post<Event>('/admin/events/:id/recap', { preHandler }, async (request) => openRecap(request, request.params.id))
  app.post<Event>('/admin/events/:id/summary/export', { preHandler }, async (request) => exportPresent(request, request.params.id, context))
}
