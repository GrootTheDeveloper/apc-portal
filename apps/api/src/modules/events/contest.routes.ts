import type { FastifyInstance, preHandlerAsyncHookHandler, RouteShorthandOptions } from 'fastify'

import { currentUser } from '../auth/rbac.js'
import { getCurrentContest, getPublicContest } from './contestPublic.service.js'
import {
  createPrize,
  getResults,
  inspectScores,
  issueContestCertificates,
  listContestants,
  publishResults,
  saveJudgeAccounts,
  saveScores,
  setWinners,
  updateContestant,
  updatePrize,
} from './contest.service.js'

/** Trang cuộc thi, ai cũng xem được. `limit`: giới hạn đọc chung với danh sách sự kiện. */
export function registerPublicContestRoutes(app: FastifyInstance, limit: RouteShorthandOptions) {
  app.get('/public/contests', limit, async () => getCurrentContest())
  app.get<{ Params: { slug: string } }>('/public/contests/:slug', limit, async ({ params }) => getPublicContest(params.slug))
}

type EventParams = { Params: { id: string } }
type PrizeParams = { Params: { id: string; prizeId: string } }

/** Thí sinh, điểm, giải của cuộc thi. Mọi route `/admin/events/:id/*` ở đây dùng `preHandler` nhận vào: đúng vai, đúng ban. */
export function registerContestRoutes(app: FastifyInstance, preHandler: preHandlerAsyncHookHandler[]) {
  const url = (path: string) => `/admin/events/:id/${path}`

  app.get<EventParams>(url('contestants'), { preHandler }, async (request) => listContestants(request.params.id, currentUser(request)))
  app.put<EventParams>(url('judge-accounts'), { preHandler }, async (request) => saveJudgeAccounts(request, request.params.id, request.body))
  app.patch<{ Params: { id: string; registrationId: string } }>(url('contestants/:registrationId'), { preHandler }, async (request) =>
    updateContestant(request, request.params.id, request.params.registrationId, request.body),
  )

  app.get<EventParams>(url('results'), { preHandler }, async ({ params }) => getResults(params.id))
  /** Đọc thử tệp điểm, chưa lưu. */
  app.post<EventParams>(url('scores/inspect'), { preHandler }, async ({ params, body }) => inspectScores(params.id, body))
  app.put<{ Params: { id: string; round: string } }>(url('scores/:round'), { preHandler }, async (request) => saveScores(request, request.params.id, request.params.round, request.body))

  app.post<EventParams>(url('prizes'), { preHandler }, async (request, reply) => reply.code(201).send(await createPrize(request, request.params.id, request.body)))
  app.patch<PrizeParams>(url('prizes/:prizeId'), { preHandler }, async (request) => updatePrize(request, request.params.id, request.params.prizeId, request.body))
  app.put<PrizeParams>(url('prizes/:prizeId/winners'), { preHandler }, async (request) => setWinners(request, request.params.id, request.params.prizeId, request.body))

  /** Hai việc này chỉ Ban Chủ nhiệm (403). */
  app.post<EventParams>(url('results/publish'), { preHandler }, async (request) => publishResults(request, request.params.id))
  app.post<EventParams>(url('certificates'), { preHandler }, async (request) => issueContestCertificates(request, request.params.id))
}
