import type { FastifyInstance, preHandlerAsyncHookHandler } from 'fastify'

import type { AppConfig } from '../../config.js'
import { createSourceIpLimiter } from '../../lib/rateLimit.js'
import { requireAuth } from '../auth/rbac.js'
import { answerPublicSurvey, answerSurvey, commentSurvey, getSurveyScreen, lookupSurvey, openSurvey } from './survey.service.js'

type EventParams = { Params: { id: string } }

/** Khảo sát sau buổi: chiếu mã, trả lời từ mã hoặc từ portal, góp ý thêm. `preHandler` chặn đúng vai, đúng ban. */
export function registerSurveyRoutes(app: FastifyInstance, config: AppConfig, preHandler: preHandlerAsyncHookHandler[]) {
  app.post<EventParams>('/admin/events/:id/survey/open', { preHandler }, async ({ params }) => openSurvey(params.id, config.WEB_URL))
  app.get<EventParams>('/admin/events/:id/survey/screen', { preHandler }, async ({ params }) => getSurveyScreen(params.id))

  /** Chấm cảm nhận sau buổi, mỗi người một lần. */
  app.post<EventParams>('/portal/events/:id/survey', { preHandler: requireAuth }, async (request, reply) => {
    reply.code(201)
    return answerSurvey(request, request.params.id, request.body)
  })

  // Cả phòng thường chung một địa chỉ mạng của trường, nên trần rộng hơn các form khác.
  const limit = (prefix: string, max: number) => ({ preHandler: createSourceIpLimiter(app, { prefix, max }) })
  app.post('/public/surveys/lookup', limit('survey-lookup', 300), async (request) => lookupSurvey(request, request.body))
  app.post('/public/surveys', limit('survey', 150), async (request, reply) => {
    reply.code(201)
    return answerPublicSurvey(request, request.body)
  })
  app.post('/public/surveys/comment', limit('survey-comment', 150), async (request) => commentSurvey(request.body))
}
