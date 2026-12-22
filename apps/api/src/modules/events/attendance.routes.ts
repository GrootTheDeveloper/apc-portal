import type { FastifyInstance, preHandlerAsyncHookHandler } from 'fastify'

/** Điểm danh, chiếu mã, chốt. Mọi route `/admin/events/:id/*` ở đây dùng `preHandler` nhận vào: đúng vai, đúng ban. */
export function registerAttendanceRoutes(_app: FastifyInstance, _preHandler: preHandlerAsyncHookHandler[]) {}
