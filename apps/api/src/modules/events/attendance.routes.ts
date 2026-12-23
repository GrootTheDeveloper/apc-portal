import type { FastifyInstance, preHandlerAsyncHookHandler } from 'fastify'

import type { AppConfig } from '../../config.js'
import {
  addPerson,
  answerAppeal,
  finalizeAttendance,
  getAttendance,
  markAttendance,
  searchPeople,
  updateAttendance,
} from './attendance.service.js'
import { getCheckInScreen, openCheckIn } from './checkIn.service.js'

type EventParams = { Params: { id: string } }
type RowParams = { Params: { id: string; registrationId: string } }

/** Điểm danh, chiếu mã, chốt. Mọi route `/admin/events/:id/*` ở đây dùng `preHandler` nhận vào: đúng vai, đúng ban. */
export function registerAttendanceRoutes(app: FastifyInstance, config: AppConfig, preHandler: preHandlerAsyncHookHandler[]) {
  app.get<EventParams>('/admin/events/:id/attendance', { preHandler }, async ({ params }) => getAttendance(params.id))

  /** Lưu một hoặc nhiều lượt bấm trước khi chốt. */
  app.patch<EventParams>('/admin/events/:id/attendance', { preHandler }, async (request) =>
    markAttendance(request, request.params.id, request.body),
  )

  /** Chốt điểm danh; chốt hai lần trả 409, sau chốt chỉ BOARD sửa kèm lý do. */
  app.post<EventParams>('/admin/events/:id/attendance/finalize', { preHandler }, async (request) =>
    finalizeAttendance(request, request.params.id),
  )

  /** Điểm danh một người; sau khi chốt chỉ BOARD kèm lý do (403, 422). */
  app.patch<RowParams>('/admin/events/:id/registrations/:registrationId/attendance', { preHandler }, async (request) =>
    updateAttendance(request, request.params.id, request.params.registrationId, request.body),
  )

  /** Trả lời lời báo "có đến mà bị ghi vắng", chỉ BOARD. */
  app.post<RowParams>('/admin/events/:id/claims/:registrationId', { preHandler }, async (request) =>
    answerAppeal(request, request.params.id, request.params.registrationId, request.body),
  )

  /** Tìm người để thêm nhanh. Tên và MSSV nằm trong body để không vào log (OPS-11). */
  app.post<EventParams>('/admin/events/:id/people/search', { preHandler }, async ({ params, body }) => searchPeople(params.id, body))

  /** Thêm người chưa giữ chỗ; đã có trong danh sách thì trả 200 kèm dòng cũ. */
  app.post<EventParams>('/admin/events/:id/registrations', { preHandler }, async (request, reply) => {
    const result = await addPerson(request, request.params.id, request.body)
    return reply.code(result.added ? 201 : 200).send(result)
  })

  /** Mở mã 6 số để chiếu, và số liệu của màn chiếu. */
  app.post<EventParams>('/admin/events/:id/check-in/open', { preHandler }, async (request) =>
    openCheckIn(request, request.params.id, config.WEB_URL),
  )
  app.get<EventParams>('/admin/events/:id/screen', { preHandler }, async ({ params }) => getCheckInScreen(params.id))
}
