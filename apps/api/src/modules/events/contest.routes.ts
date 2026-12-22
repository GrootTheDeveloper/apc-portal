import type { FastifyInstance, preHandlerAsyncHookHandler } from 'fastify'

/** Thí sinh, điểm, giải của cuộc thi. Mọi route `/admin/events/:id/*` ở đây dùng `preHandler` nhận vào: đúng vai, đúng ban. */
export function registerContestRoutes(_app: FastifyInstance, _preHandler: preHandlerAsyncHookHandler[]) {}
