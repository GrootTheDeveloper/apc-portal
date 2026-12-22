import { z } from 'zod'
import type { FastifyInstance } from 'fastify'
import type { AppConfig } from '../../config.js'
import { createS3Storage, type FileStorage } from '../files/storage.js'
import { currentUser, requireAuth, requireRole } from '../auth/rbac.js'
import {
  createBodyEmailRateLimitKey,
  createLookupAttemptLimiter,
  createSourceIpLimiter,
} from '../../lib/rateLimit.js'
import { interviewRoutes } from './interviews.routes.js'
import { resultRoutes } from './results.routes.js'
import { commitImport, importState, markImportCleaned, validateImport } from './import.service.js'
import { cancelInvite, createInvite, listInvites, openInvite } from './invites.service.js'
import { cancelReminder, createReminder, listReminders, markReminded } from './reminders.service.js'
import {
  changeApplicationStatus,
  changeRecruitmentRoundStatus,
  convertApplicationToMember,
  createRecruitmentRound,
  exportApplicationsCsv,
  getAdminApplicationById,
  getAdminRecruitmentRoundById,
  getPublicRecruitmentRoundBySlug,
  listAdminApplications,
  listAdminRecruitmentRounds,
  listPublicRecruitmentRounds,
  replyToOffer,
  previewRecruitmentRound,
  submitApplication,
  updateApplicationReview,
  updateRecruitmentRound,
  withdrawApplication,
} from './service.js'
import { publishQuestions, saveQuestionsDraft } from './questions.service.js'

export function recruitmentRoutes(config: AppConfig, deps?: { storage?: FileStorage }) {
  const storage = deps?.storage ?? createS3Storage(config)
  return async function registerRecruitmentRoutes(app: FastifyInstance) {
    /**
     * Lớp 2 của chặn lạm dụng (SEC-05): Giới hạn theo mỗi địa chỉ nguồn (IP) —
     * Một IP xoay nhiều email vẫn chỉ gửi được tối đa 30 lượt/15 phút trên toàn bộ route công khai (E3, R3, R4).
     */
    const limitPerSourceIp = createSourceIpLimiter(app, { prefix: 'recruitment-public' })

    // Nộp đơn và ghi tên chờ nhắc đếm riêng, để người xem lại đơn không bị vạ lây khi cả phòng cùng nộp.
    const limitForms = createSourceIpLimiter(app, { prefix: 'recruitment-apply', max: config.APPLY_MAX_PER_IP })

    /**
     * Chặn dò mã của ứng viên (SEC-05, cùng quy tắc E3): CHỈ lượt SAI (404 — sai email hoặc sai mã) mới tính
     * vào ô đếm của cặp (IP, email); lượt đúng giải tỏa ô đếm nên không tốn hạn mức. Sai quá
     * `LOOKUP_MAX_ATTEMPTS` lần trong 15 phút thì nhận 429 trong 15 phút. Không dùng `config.rateLimit`
     * của plugin cho việc này vì nó đếm cả lượt đúng; ngưỡng đọc từ cấu hình để nâng lên khi chạy e2e.
     */
    const lookupAttempts = createLookupAttemptLimiter({
      prefix: 'recruitment-application',
      maxAttempts: config.LOOKUP_MAX_ATTEMPTS,
    })

    // ─── PUBLIC ROUTES ────────────────────────────────────────────────────────
    app.get('/public/recruitment-rounds', async (request) => {
      return listPublicRecruitmentRounds(request.query)
    })

    app.get('/public/recruitment-rounds/:slug', async (request) => {
      const { slug } = request.params as { slug: string }
      return getPublicRecruitmentRoundBySlug(slug)
    })
    
    // Nộp đơn ứng tuyển đợt tuyển công khai (R3, FLOW-04, SEC-05)
    app.post(
      '/public/recruitment-rounds/:slug/applications',
      {
        preHandler: limitForms, // Lớp 2: chặn IP xoay email
        config: {
          rateLimit: {
            max: 10, // Lớp 1: mỗi cặp (IP, email) tối đa 10 lần/15p
            timeWindow: '15 minutes',
            hook: 'preHandler',
            keyGenerator: createBodyEmailRateLimitKey('recruitment-apply', 'applicantEmail'),
          },
        },
      },
      async (request, reply) => {
        const { slug } = request.params as { slug: string }

        // Validate header Idempotency-Key bắt buộc chuẩn UUID nếu có gửi lên
        const rawKey = request.headers['idempotency-key']
        const idempotencyKey =
          typeof rawKey === 'string' && rawKey.trim() !== ''
            ? z.string().trim().uuid('Lần gửi này gặp trục trặc nhỏ. Bạn tải lại trang rồi thử lại nhé.').parse(rawKey)
            : undefined

        const user = request.user
        const result = await submitApplication(slug, request.body, idempotencyKey, user)
        return reply.code(201).send(result)
      },
    )

    // Nhắc khi mở đợt: ghi tên, và tự xóa tên bằng mã đã nhận (REC-20)
    app.post('/public/recruitment-reminders', { preHandler: limitForms }, async (request, reply) => reply.code(201).send(await createReminder(request.body)))
    app.post('/public/recruitment-reminders/cancel', { preHandler: limitForms }, async (request) => cancelReminder(request.body))

    // Mở link mời: mã nằm sau dấu # của link nên không vào log, web gửi lên bằng body (REC-22, OPS-11)
    app.post('/public/recruitment-invites/lookup', { preHandler: limitPerSourceIp }, async (request) => openInvite(request.body))

    // Rút hồ sơ ứng tuyển (R4, FLOW-05, SEC-05)
    app.post(
      '/public/applications/withdraw',
      { preHandler: [limitPerSourceIp, lookupAttempts.limit] },
      lookupAttempts.wrap(async (request) => withdrawApplication(request, request.body)),
    )

    // Bạn được nhận trả lời có vào CLB hay không (REC-18)
    app.post(
      '/public/applications/reply',
      { preHandler: [limitPerSourceIp, lookupAttempts.limit] },
      lookupAttempts.wrap(async (request) => replyToOffer(request, request.body)),
    )

  // ─── ADMIN ROUTES ─────────────────────────────────────────────────────────

  // Danh sách đợt tuyển: BOARD hoặc DEPARTMENT_MANAGER
  app.get(
    '/admin/recruitment',
    { preHandler: [requireAuth, requireRole('BOARD', 'DEPARTMENT_MANAGER')] },
    async (request) => {
      const user = currentUser(request)
      return listAdminRecruitmentRounds(user, request.query)
    },
  )

  // Danh sách chờ nhắc khi mở đợt (REC-20): Chỉ BOARD
  const board = { preHandler: requireRole('BOARD') }
  app.get('/admin/recruitment/reminders', board, async () => listReminders())
  app.post<{ Params: { reminderId: string } }>('/admin/recruitment/reminders/:reminderId/contacted', board, async (request) => markReminded(request.params.reminderId))

  // Chi tiết đợt tuyển & Xem trước: BOARD hoặc DEPARTMENT_MANAGER (theo ban có hồ sơ)
  app.get(
    '/admin/recruitment/:id',
    { preHandler: [requireAuth, requireRole('BOARD', 'DEPARTMENT_MANAGER')] },
    async (request) => {
      const { id } = request.params as { id: string }
      const user = currentUser(request)
      return getAdminRecruitmentRoundById(id, user)
    },
  )

  app.get(
    '/admin/recruitment/:id/preview',
    { preHandler: [requireAuth, requireRole('BOARD', 'DEPARTMENT_MANAGER')] },
    async (request) => {
      const { id } = request.params as { id: string }
      const user = currentUser(request)
      return previewRecruitmentRound(id, user)
    },
  )

  // Tạo đợt tuyển: Chỉ BOARD
  app.post(
    '/admin/recruitment',
    { preHandler: [requireAuth, requireRole('BOARD')] },
    async (request, reply) => {
      const user = currentUser(request)
      const round = await createRecruitmentRound(request, request.body, user)
      reply.status(201)
      return round
    },
  )

  // Cập nhật đợt tuyển: Chỉ BOARD
  app.patch(
    '/admin/recruitment/:id',
    { preHandler: [requireAuth, requireRole('BOARD')] },
    async (request) => {
      const { id } = request.params as { id: string }
      return updateRecruitmentRound(request, id, request.body)
    },
  )

  // Câu hỏi của đơn: tự lưu bản đang soạn, rồi đưa lên web. Chỉ BOARD
  app.patch<{ Params: { id: string } }>(
    '/admin/recruitment/:id/questions-draft',
    { preHandler: [requireAuth, requireRole('BOARD')] },
    async (request) => saveQuestionsDraft(request.params.id, request.body),
  )
  app.post<{ Params: { id: string } }>(
    '/admin/recruitment/:id/questions/publish',
    { preHandler: [requireAuth, requireRole('BOARD')] },
    async (request) => publishQuestions(request, request.params.id, request.body),
  )

  // Chuyển trạng thái (OPEN, CLOSED, ARCHIVED): Chỉ BOARD
  app.post(
    '/admin/recruitment/:id/status',
    { preHandler: [requireAuth, requireRole('BOARD')] },
    async (request) => {
      const { id } = request.params as { id: string }
      return changeRecruitmentRoundStatus(request, id, request.body)
    },
  )

  // ─── ADMIN APPLICATION ROUTES (R5) ──────────────────────────────────────────

  // Danh sách hồ sơ đợt tuyển (PAGE-MGT-REC-06, FLOW-07) - Query không chứa PII (OPS-11)
  app.get(
    '/admin/recruitment/:id/applications',
    { preHandler: [requireAuth, requireRole('BOARD', 'DEPARTMENT_MANAGER')] },
    async (request) => {
      const { id } = request.params as { id: string }
      const user = currentUser(request)
      return listAdminApplications(user, id, request.query)
    },
  )

  // Tìm kiếm hồ sơ đợt tuyển qua body POST (họ tên, email, MSSV gửi trong body theo OPS-11)
  app.post(
    '/admin/recruitment/:id/applications/search',
    { preHandler: [requireAuth, requireRole('BOARD', 'DEPARTMENT_MANAGER')] },
    async (request) => {
      const { id } = request.params as { id: string }
      const user = currentUser(request)
      return listAdminApplications(user, id, request.body)
    },
  )

  // Xuất CSV danh sách hồ sơ (REC-11) - Chỉ dùng POST, nhận bộ lọc qua body (OPS-11)
  app.post(
    '/admin/recruitment/:id/applications/export',
    { preHandler: [requireAuth, requireRole('BOARD', 'DEPARTMENT_MANAGER')] },
    async (request) => {
      const { id } = request.params as { id: string }
      const user = currentUser(request)
      return exportApplicationsCsv(request, id, request.body, user, { storage })
    },
  )

  // Chi tiết đơn tuyển (PAGE-MGT-REC-07, FLOW-07)
  app.get(
    '/admin/recruitment/:id/applications/:applicationId',
    { preHandler: [requireAuth, requireRole('BOARD', 'DEPARTMENT_MANAGER')] },
    async (request) => {
      const { id, applicationId } = request.params as { id: string; applicationId: string }
      const user = currentUser(request)
      return getAdminApplicationById(user, id, applicationId)
    },
  )

  // Cập nhật đánh giá & ghi chú nội bộ (REC-10)
  app.patch(
    '/admin/recruitment/:id/applications/:applicationId/review',
    { preHandler: [requireAuth, requireRole('BOARD', 'DEPARTMENT_MANAGER')] },
    async (request) => {
      const { id, applicationId } = request.params as { id: string; applicationId: string }
      const user = currentUser(request)
      return updateApplicationReview(request, id, applicationId, request.body, user)
    },
  )

  // Chuyển trạng thái hồ sơ ứng tuyển (REC-08, BR-16, STATE-09)
  app.post(
    '/admin/recruitment/:id/applications/:applicationId/status',
    { preHandler: [requireAuth, requireRole('BOARD', 'DEPARTMENT_MANAGER')] },
    async (request) => {
      const { id, applicationId } = request.params as { id: string; applicationId: string }
      const user = currentUser(request)
      return changeApplicationStatus(request, id, applicationId, request.body, user)
    },
  )

  // Mời thẳng vào phỏng vấn (REC-22): theo quyền chuyển trạng thái trung gian
  type RoundParams = { Params: { id: string } }
  const inviters = { preHandler: requireRole('BOARD', 'DEPARTMENT_MANAGER') }
  app.get<RoundParams>('/admin/recruitment/:id/invites', inviters, async (request) => listInvites(currentUser(request), request.params.id))
  app.post<RoundParams>('/admin/recruitment/:id/invites', inviters, async (request, reply) =>
    reply.code(201).send(await createInvite(request, currentUser(request), request.params.id, request.body)),
  )
  app.post<{ Params: { id: string; inviteId: string } }>('/admin/recruitment/:id/invites/:inviteId/cancel', inviters, async (request) =>
    cancelInvite(request, currentUser(request), request.params.id, request.params.inviteId),
  )

  // Nhập đơn từ tệp CSV của biểu mẫu ngoài (REC-21): Chỉ BOARD. Tệp có câu trả lời dài nên cần hơn 1 MB mặc định.
  const bodyLimit = 4 * 1024 * 1024
  app.get<RoundParams>('/admin/recruitment/:id/import', board, async (request) => importState(request.params.id))
  app.post<RoundParams>('/admin/recruitment/:id/import/validate', { ...board, bodyLimit }, async (request) => validateImport(request.params.id, request.body))
  app.post<RoundParams>('/admin/recruitment/:id/import/commit', { ...board, bodyLimit }, async (request) => commitImport(request, request.params.id, request.body))
  app.post<RoundParams>('/admin/recruitment/:id/import/cleanup', board, async (request) => markImportCleaned(request, request.params.id))

  interviewRoutes(app)

  // Chốt, báo, ghi trả lời, sửa kết quả
  await app.register(resultRoutes)

  // ─── CHUYỂN HỒ SƠ THÀNH THÀNH VIÊN (R6, FLOW-08, BR-06, STATE-03) ────────────

  // Chuyển ứng viên thành thành viên: Chỉ BOARD
  app.post(
    '/admin/recruitment/:id/applications/:applicationId/convert',
    { preHandler: [requireAuth, requireRole('BOARD')] },
    async (request) => {
      const { id, applicationId } = request.params as { id: string; applicationId: string }
      return convertApplicationToMember(request, id, applicationId)
    },
  )
  }
}
