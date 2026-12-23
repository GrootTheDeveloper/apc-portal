import type { FastifyInstance, FastifyRequest } from 'fastify'

import type { FilesContext } from '../files/service.js'
import { requireAuth, requireRole } from '../auth/rbac.js'
import {
  archivePost,
  createComment,
  createPost,
  hideComment,
  hidePost,
  listAudiences,
  listComments,
  listFeed,
  restoreComment,
  restorePost,
  sendPostImage,
  setPinned,
  toggleCommentLike,
  toggleLike,
  updatePost,
} from './service.js'

const idOf = (request: { params: unknown }) => (request.params as { id: string }).id
// Đếm theo người, không theo địa chỉ: cả CLB hay dùng chung wifi của trường. Chạy ở preHandler để đã biết là ai.
const limit = {
  config: { rateLimit: { max: 30, timeWindow: '1 minute', hook: 'preHandler' as const, keyGenerator: (request: FastifyRequest) => request.user?.id ?? request.ip } },
}

const canPost = requireRole('DEPARTMENT_MANAGER', 'BOARD')

export const feedRoutes = (context: FilesContext) =>
  async function registerFeedRoutes(app: FastifyInstance) {
    app.get('/portal/feed', { preHandler: requireAuth }, (request) => listFeed(request, request.query))

    app.post('/portal/feed', { preHandler: canPost }, async (request, reply) => {
      reply.code(201)
      return createPost(request, request.body)
    })

    app.get('/portal/feed/audiences', { preHandler: canPost }, (request) => listAudiences(request))

    app.patch('/portal/feed/:id', { preHandler: requireAuth }, (request) => updatePost(request, idOf(request), request.body))
    app.post('/portal/feed/:id/hide', { preHandler: requireAuth }, (request) => hidePost(request, idOf(request)))
    app.post('/portal/feed/:id/restore', { preHandler: requireAuth }, (request) => restorePost(request, idOf(request)))
    app.post('/portal/feed/:id/archive', { preHandler: requireAuth }, (request) => archivePost(request, idOf(request)))
    app.post('/portal/feed/:id/pin', { preHandler: requireAuth }, (request) => setPinned(request, idOf(request), true))
    app.post('/portal/feed/:id/unpin', { preHandler: requireAuth }, (request) => setPinned(request, idOf(request), false))
    app.post('/portal/feed/:id/like', { preHandler: requireAuth, ...limit }, (request) => toggleLike(request, idOf(request)))

    app.get('/portal/feed/:id/comments', { preHandler: requireAuth }, (request) =>
      listComments(request, idOf(request), request.query),
    )
    app.post('/portal/feed/:id/comments', { preHandler: requireAuth, ...limit }, async (request, reply) => {
      reply.code(201)
      return createComment(request, idOf(request), request.body)
    })
    app.post('/portal/feed/comments/:id/like', { preHandler: requireAuth, ...limit }, (request) =>
      toggleCommentLike(request, idOf(request)),
    )
    app.get('/portal/feed/:id/image', { preHandler: requireAuth }, (request, reply) =>
      sendPostImage(context, request, reply, idOf(request)),
    )
    app.post('/portal/feed/comments/:id/hide', { preHandler: requireAuth }, (request) => hideComment(request, idOf(request)))
    app.post('/portal/feed/comments/:id/restore', { preHandler: requireAuth }, (request) => restoreComment(request, idOf(request)))
  }
