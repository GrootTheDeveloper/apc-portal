import type { FastifyInstance } from 'fastify'

import type { AppConfig } from '../../config.js'
import { db } from '../../db/client.js'
import {
  createBodyEmailRateLimitKey,
  createLookupAttemptLimiter,
  createSourceIpLimiter,
} from '../../lib/rateLimit.js'
import { requireAuth, requireRole, requireScope, currentUser } from '../auth/rbac.js'
import type { FileStorage } from '../files/storage.js'
import { registerAttendanceRoutes } from './attendance.routes.js'
import { registerCheckInRoutes } from './checkIn.routes.js'
import { registerContestRoutes, registerPublicContestRoutes } from './contest.routes.js'
import { getEventNotices, markNoticed, postponeEvent, repeatEvent, requestPublish, restoreEvent } from './lifecycle.service.js'
import { getPortalEvent, listPortalEvents } from './member-events.service.js'
import { registerPrepRoutes } from './prep.routes.js'
import { registerSurveyRoutes } from './survey.routes.js'
import {
  archiveEvent,
  cancelEvent,
  cancelGuestRegistration,
  cancelMemberRegistration,
  createEvent,
  getAdminEvent,
  getPublicEventBySlug,
  listAdminEvents,
  listPublicEvents,
  publishEvent,
  registerGuest,
  registerMember,
  setContestPublicName,
  updateContestRegistration,
  updateEvent,
} from './service.js'
import { exportEventRegistrations, listEventRegistrations, listRegistrationEmails } from './registrations.service.js'

// Cả phòng máy hay cả trường có thể đi chung một địa chỉ mạng.
const readLimit = { config: { rateLimit: { max: 300, timeWindow: '1 minute' } } }

export function eventsRoutes(config: AppConfig, deps: { storage: FileStorage }) {
  return async function registerEventsRoutes(app: FastifyInstance) {
    /**
     * Lớp 2 của chặn lạm dụng (SEC-05): bên cạnh các giới hạn theo route, giới hạn theo mỗi địa chỉ nguồn —
     * một IP xoay email vẫn chỉ gửi được tối đa 30 lượt/15 phút trên cả ba route công khai của mảng sự kiện.
     */
    const limitPerSourceIp = createSourceIpLimiter(app, { prefix: 'event-public' })

    /**
     * Chặn dò mã của khách (SEC-05, cùng quy tắc R4): CHỈ lượt SAI (404 — sai email hoặc sai mã) mới tính
     * vào ô đếm của cặp (IP, email); lượt đúng giải tỏa ô đếm nên không tốn hạn mức. Sai quá
     * `LOOKUP_MAX_ATTEMPTS` lần trong 15 phút thì nhận 429 trong 15 phút.
     */
    const guestAttempts = createLookupAttemptLimiter({
      prefix: 'event-guest',
      maxAttempts: config.LOOKUP_MAX_ATTEMPTS,
    })

    /**
     * Danh sách sự kiện công khai (E2). Không yêu cầu đăng nhập (public/*).
     * Query: page, pageSize, type (tùy chọn), month=YYYY-MM (chế độ lịch, theo ngày Việt Nam),
     * when=upcoming|past (tab Sắp tới, Đã qua).
     * Chỉ trả sự kiện audience = PUBLIC ở trạng thái PUBLISHED, CANCELLED, ENDED.
     */
    app.get('/public/events', readLimit, async (request) => {
      return listPublicEvents(request.query)
    })

    /**
     * Chi tiết sự kiện công khai theo slug. Không yêu cầu đăng nhập (public/*).
     * 404 nếu không tồn tại, DRAFT, ARCHIVED, hoặc audience nội bộ (CLUB/DEPARTMENT).
     */
    app.get('/public/events/:slug', readLimit, async (request) => {
      const { slug } = request.params as { slug: string }
      return getPublicEventBySlug(slug)
    })

    /**
     * Khách đăng ký sự kiện công khai (E3, FLOW-14). Mã điều kiện gửi qua body, không đặt trên URL (OPS-11).
     * Tạo dữ liệu mới nên đếm MỌI lượt (cả lượt thành công) theo hai lớp: mỗi IP tối đa 30 lượt/15 phút
     * (preHandler bên dưới) và mỗi cặp (IP, email) tối đa 10 lượt/15 phút (config.rateLimit), vượt trả 429 (SEC-05).
     */
    app.post(
      '/public/events/:slug/registrations',
      {
        preHandler: limitPerSourceIp,
        config: {
          rateLimit: {
            max: 10,
            timeWindow: '15 minutes',
            hook: 'preHandler',
            keyGenerator: createBodyEmailRateLimitKey('event-register'),
          },
        },
      },
      async (request, reply) => {
        const { slug } = request.params as { slug: string }
        const result = await registerGuest(request.body, slug)
        return reply.code(201).send(result)
      },
    )

    /** Hủy đăng ký của khách (E3, AC-09): trả về bản ghi vừa cập nhật; quy tắc chặn dò mã như tra cứu. */
    app.post(
      '/public/event-registrations/cancel',
      { preHandler: [limitPerSourceIp, guestAttempts.limit] },
      guestAttempts.wrap(async (request) => cancelGuestRegistration(request.body)),
    )

    /** Thí sinh tự sửa thông tin, và cho hoặc thôi cho hiện tên ở trang cuộc thi. */
    app.post(
      '/public/event-registrations/update',
      { preHandler: [limitPerSourceIp, guestAttempts.limit] },
      guestAttempts.wrap(async (request) => updateContestRegistration(request.body)),
    )
    app.post(
      '/public/event-registrations/public-name',
      { preHandler: [limitPerSourceIp, guestAttempts.limit] },
      guestAttempts.wrap(async (request) => setContestPublicName(request.body)),
    )
    registerPublicContestRoutes(app, readLimit)

    // ─── PORTAL: THÀNH VIÊN (E5) ───────────────────────────────────────────
    // Thành viên đã đăng nhập (requireAuth — tài khoản chờ kích hoạt bị chặn 403). Phạm vi xem lọc
    // ngay trong truy vấn theo docs/plan E5: PUBLIC, CLUB, và DEPARTMENT của ban mình; mở thẳng link
    // ngoài phạm vi trả 404, không trả 403 (docs/02 mục 12). Không cần giới hạn tần suất như các
    // route công khai: mỗi lượt đều gắn tài khoản, lạm dụng truy được về người.

    /** Danh sách sự kiện cho thành viên (PAGE-MEM-04). Query: page, pageSize, type (tùy chọn), month=YYYY-MM (chế độ lịch), when=upcoming|past. */
    app.get('/portal/events', { preHandler: requireAuth }, async (request) =>
      listPortalEvents(request, request.query),
    )

    /** Chi tiết sự kiện cho thành viên (PAGE-MEM-05), kèm đăng ký hiện có của chính người xem. */
    app.get('/portal/events/:id', { preHandler: requireAuth }, async (request) => {
      const { id } = request.params as { id: string }
      return getPortalEvent(request, id)
    })

    /**
     * Thành viên đăng ký sự kiện (FLOW-14 luồng 1): gắn userId, cùng các kiểm tra với khách (thời gian,
     * sức chứa, phạm vi xem). Idempotent: đã đăng ký trả 200 kèm trạng thái hiện tại, chưa thì 201.
     */
    app.post('/portal/events/:id/registrations', { preHandler: requireAuth }, async (request, reply) => {
      const { id } = request.params as { id: string }
      const result = await registerMember(request, id)
      return reply.code(result.alreadyRegistered ? 200 : 201).send(result)
    })

    /** Thành viên hủy đăng ký (AC-09): chỉ đến hết registrationClosesAt (BR-08); trả về bản ghi vừa cập nhật. */
    app.post('/portal/events/:id/registrations/cancel', { preHandler: requireAuth }, async (request) => {
      const { id } = request.params as { id: string }
      return cancelMemberRegistration(request, id)
    })

    registerCheckInRoutes(app, config)

    // ─── QUẢN TRỊ (E4) ─────────────────────────────────────────────────────
    // Vai trò theo docs/02 §8.3: DEPARTMENT_MANAGER làm được với sự kiện ban mình (requireScope → 404
    // nếu mở sự kiện ban khác), BOARD làm được với tất cả. Riêng công bố CLUB/PUBLIC chặn thêm ở service.

    /** Phạm vi ban của sự kiện theo id trên URL: không tồn tại và ngoài phạm vi ban cùng trả 404 (docs/02 mục 12). */
    const loadEventScope = ({ id }: { id: string }) =>
      db.event.findUnique({ where: { id }, select: { departmentId: true } })
    const adminPreHandler = [requireRole('DEPARTMENT_MANAGER', 'BOARD'), requireScope(loadEventScope)]

    /** Danh sách sự kiện cho trang quản trị. Query: page, pageSize, view, status, q, type, year, audience, departmentId. */
    app.get('/admin/events', { preHandler: requireRole('DEPARTMENT_MANAGER', 'BOARD') }, async (request) =>
      listAdminEvents(request, request.query),
    )

    /** Tạo sự kiện mới ở trạng thái DRAFT; quản lý ban tự gán ban mình, BOARD chọn được ban khác (ORG-06). */
    app.post('/admin/events', { preHandler: requireRole('DEPARTMENT_MANAGER', 'BOARD') }, async (request, reply) => {
      const event = await createEvent(request, request.body)
      return reply.code(201).send(event)
    })

    /** Chi tiết sự kiện cho trang quản trị, kèm `registeredCount` (FLOW-15). */
    app.get('/admin/events/:id', { preHandler: adminPreHandler }, async (request) => {
      const { id } = request.params as { id: string }
      return getAdminEvent(id)
    })

    /** Sửa nội dung sự kiện; chỉ DRAFT và PUBLISHED sửa được (sai trạng thái trả 409). */
    app.patch('/admin/events/:id', { preHandler: adminPreHandler }, async (request) => {
      const { id } = request.params as { id: string }
      return updateEvent(request, id, request.body)
    })

    /** Công bố (DRAFT → PUBLISHED); sai bước trả 409, sai đối tượng với quản lý ban trả 403. */
    app.post('/admin/events/:id/publish', { preHandler: adminPreHandler }, async (request) => {
      const { id } = request.params as { id: string }
      return publishEvent(request, id, request.body)
    })

    /** Hủy (PUBLISHED → CANCELLED) với lý do bắt buộc trong body; giữ đăng ký và gửi email báo hủy (EVT-09). */
    app.post('/admin/events/:id/cancel', { preHandler: adminPreHandler }, async (request) => {
      const { id } = request.params as { id: string }
      return cancelEvent(request, id, request.body)
    })

    /** Lưu trữ (từ CANCELLED hoặc ENDED); PUBLISHED → ENDED do tác vụ nền 'event-end' làm, không có route. */
    app.post('/admin/events/:id/archive', { preHandler: adminPreHandler }, async (request) => {
      const { id } = request.params as { id: string }
      return archiveEvent(request, id)
    })

    /** Quản lý ban gửi Ban Chủ nhiệm duyệt bản nháp; không đổi trạng thái. */
    app.post('/admin/events/:id/request-publish', { preHandler: adminPreHandler }, async (request) => {
      const { id } = request.params as { id: string }
      return requestPublish(id)
    })

    /** Hoãn buổi đang công bố, giữ nguyên chỗ đã giữ. */
    app.post('/admin/events/:id/postpone', { preHandler: adminPreHandler }, async (request) => {
      const { id } = request.params as { id: string }
      return postponeEvent(request, id, request.body)
    })

    /** Lấy lại buổi đã hủy trong 30 ngày (CANCELLED → DRAFT). */
    app.post('/admin/events/:id/restore', { preHandler: adminPreHandler }, async (request) => {
      const { id } = request.params as { id: string }
      return restoreEvent(request, id)
    })

    /** Lặp lại buổi này vào nhiều ngày, mỗi ngày một bản nháp. */
    app.post('/admin/events/:id/repeat', { preHandler: adminPreHandler }, async (request, reply) => {
      const { id } = request.params as { id: string }
      return reply.code(201).send(await repeatEvent(request, id, request.body))
    })

    /** Ai cần báo sau khi đổi giờ, hoãn, hủy; và đánh dấu đã báo từng khách. */
    app.get('/admin/events/:id/notices', { preHandler: adminPreHandler }, async (request) => {
      const { id } = request.params as { id: string }
      return getEventNotices(id)
    })
    app.post('/admin/events/:id/notices/:registrationId', { preHandler: adminPreHandler }, async (request) => {
      const { id, registrationId } = request.params as { id: string; registrationId: string }
      return markNoticed(id, registrationId, request.body)
    })

    registerAttendanceRoutes(app, config, adminPreHandler)
    registerPrepRoutes(app, adminPreHandler, deps)
    registerContestRoutes(app, adminPreHandler)

    registerSurveyRoutes(app, config, adminPreHandler)

    // ─── QUẢN TRỊ: DANH SÁCH ĐĂNG KÝ (E6, FLOW-16) ────────────────────────
    // Cùng adminPreHandler (requireRole + requireScope theo :id sự kiện): quản lý ban mở sự kiện
    // ban khác nhận 404 ở preHandler, BOARD làm được với tất cả (docs/02 mục 8.3).

    /**
     * Tìm danh sách đăng ký (PAGE-MGT-EVT-05). Body POST vì ô tìm kiếm chứa tên/email (OPS-11),
     * cùng cách làm của danh sách hồ sơ ứng tuyển (R5). Body: page, pageSize, status, who, attendanceStatus, search.
     */
    app.post('/admin/events/:id/registrations/search', { preHandler: adminPreHandler }, async (request) => {
      const { id } = request.params as { id: string }
      return listEventRegistrations(id, request.body, currentUser(request))
    })

    /**
     * Xuất danh sách đăng ký ra CSV (EVT-06) qua createExport của D6: BOM UTF-8 cho Excel, file chỉ
     * người tạo tải được (downloaderId), audit `event.export` ghi bên trong createExport. Bộ lọc qua
     * body như route search (OPS-11); tải file ở GET /portal/exports/:id/download có sẵn (D6).
     */
    app.post('/admin/events/:id/registrations/export', { preHandler: adminPreHandler }, async (request) => {
      const { id } = request.params as { id: string }
      return exportEventRegistrations(request, id, request.body, currentUser(request), { storage: deps.storage })
    })

    /** Email của danh sách đang lọc, để dán vào ô Bcc. */
    app.post('/admin/events/:id/registrations/emails', { preHandler: adminPreHandler }, async (request) => {
      const { id } = request.params as { id: string }
      return listRegistrationEmails(request, id, request.body)
    })
  }
}
