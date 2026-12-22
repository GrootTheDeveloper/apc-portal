import type { FastifyInstance } from 'fastify'

import { currentUser, requireRole } from '../auth/rbac.js'
import { changePostStatus, createAdminPost, getAdminPost, listAdminPosts, listPostEvents, updateAdminPost } from './admin-posts.service.js'

type PostParams = { Params: { id: string } }

/** Quản trị bài viết. Bài ngoài phạm vi của người gọi là 404, do `loadPost` trong service lọc ngay ở truy vấn. */
export function adminPostsRoutes() {
  return async function registerAdminPostsRoutes(app: FastifyInstance) {
    const guard = { preHandler: requireRole('DEPARTMENT_MANAGER', 'BOARD') }

    app.get('/admin/content/posts', guard, async (request) => listAdminPosts(currentUser(request), request.query))

    // Khai báo trước /:id để "events" không bị hiểu là mã bài.
    app.get('/admin/content/posts/events', guard, async () => listPostEvents())

    app.get<PostParams>('/admin/content/posts/:id', guard, async (request) => getAdminPost(currentUser(request), request.params.id))

    app.post('/admin/content/posts', guard, async (request, reply) =>
      reply.code(201).send(await createAdminPost(currentUser(request), request.body)),
    )

    app.patch<PostParams>('/admin/content/posts/:id', guard, async (request) =>
      updateAdminPost(request, currentUser(request), request.params.id, request.body),
    )

    app.patch<PostParams>('/admin/content/posts/:id/status', guard, async (request) =>
      changePostStatus(request, currentUser(request), request.params.id, request.body),
    )
  }
}
