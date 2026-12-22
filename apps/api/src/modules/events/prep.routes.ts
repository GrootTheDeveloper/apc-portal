import type { FastifyInstance, preHandlerAsyncHookHandler } from 'fastify'

/** Chuẩn bị và tổng kết buổi. Mọi route `/admin/events/:id/*` ở đây dùng `preHandler` nhận vào: đúng vai, đúng ban. */
export function registerPrepRoutes(_app: FastifyInstance, _preHandler: preHandlerAsyncHookHandler[]) {}
