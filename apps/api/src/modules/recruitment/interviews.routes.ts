import type { FastifyInstance } from 'fastify'

import { currentUser, requireAuth, requireRole } from '../auth/rbac.js'
import {
  listInterviewers,
  listInterviews,
  markInvited,
  markNoShow,
  rescheduleInterview,
  saveAssessment,
  scheduleInterviews,
} from './interviews.service.js'

type RoundParams = { Params: { id: string } }
type InterviewParams = { Params: { id: string; interviewId: string } }

/** Lịch hẹn và phiếu phỏng vấn (REC-17). Phạm vi đơn từng người được đụng tới do `applicationScope` quyết trong service. */
export function interviewRoutes(app: FastifyInstance) {
  const guard = { preHandler: [requireAuth, requireRole('BOARD', 'DEPARTMENT_MANAGER')] }
  const base = '/admin/recruitment/:id'

  app.get<RoundParams>(`${base}/interviewers`, guard, (request) => listInterviewers(currentUser(request), request.params.id))
  app.get<RoundParams>(`${base}/interviews`, guard, (request) => listInterviews(currentUser(request), request.params.id))
  app.post<RoundParams>(`${base}/interviews`, guard, async (request, reply) => {
    const created = await scheduleInterviews(request, currentUser(request), request.params.id, request.body)
    return reply.code(201).send(created)
  })
  app.patch<InterviewParams>(`${base}/interviews/:interviewId`, guard, (request) => rescheduleInterview(request, currentUser(request), request.params, request.body))
  app.post<InterviewParams>(`${base}/interviews/:interviewId/invited`, guard, (request) => markInvited(currentUser(request), request.params, request.body))
  app.post<InterviewParams>(`${base}/interviews/:interviewId/no-show`, guard, (request) => markNoShow(request, currentUser(request), request.params, request.body))
  app.put<InterviewParams>(`${base}/interviews/:interviewId/assessment`, guard, (request) => saveAssessment(request, currentUser(request), request.params, request.body))
}
