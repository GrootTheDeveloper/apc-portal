import { randomUUID } from 'node:crypto'

import cookie from '@fastify/cookie'
import cors from '@fastify/cors'
import rateLimit from '@fastify/rate-limit'
import Fastify from 'fastify'

import type { AppConfig } from './config.js'
import { registerErrorHandler } from './lib/errors.js'
import { registerReplay } from './lib/replay.js'
import { aboutRoutes } from './modules/about/routes.js'
import { achievementRoutes } from './modules/achievements/routes.js'
import { auditRoutes } from './modules/audit/routes.js'
import { registerAuth } from './modules/auth/rbac.js'
import { accountRoutes } from './modules/accounts/routes.js'
import { authRoutes } from './modules/auth/routes.js'
import { adminPostsRoutes } from './modules/content/admin-posts.routes.js'
import { adminProjectsRoutes } from './modules/content/admin-projects.routes.js'
import { contactRoutes } from './modules/contacts/routes.js'
import { contentRoutes } from './modules/content/routes.js'
import { portalAnnouncementsRoutes } from './modules/content/portal-announcements.routes.js'
import { registerSession } from './modules/auth/session.js'
import { emailRoutes } from './modules/email/routes.js'
import { mailingRoutes } from './modules/mailings/routes.js'
import { eventsRoutes } from './modules/events/routes.js'
import { filesRoutes } from './modules/files/routes.js'
import { createScanner } from './modules/files/scan.js'
import { createS3Storage, type FileStorage } from './modules/files/storage.js'
import { organizationRoutes } from './modules/organization/routes.js'
import { exportsRoutes } from './modules/exports/routes.js'
import { documentsRoutes } from './modules/documents/routes.js'
import { lookupRoutes } from './modules/lookup/routes.js'
import { followUpRoutes } from './modules/members/follow-ups.routes.js'
import { handoverRoutes } from './modules/handover/routes.js'
import { memberRoutes } from './modules/members/routes.js'
import { noticeRoutes } from './modules/notices/routes.js'
import { departmentRoutes } from './modules/department/routes.js'
import { feedRoutes } from './modules/feed/routes.js'
import { overviewRoutes } from './modules/overview/routes.js'
import { portalRoutes } from './modules/portal/routes.js'
import { cardRoutes } from './modules/card/routes.js'
import { certificateRoutes } from './modules/certificates/routes.js'
import { facesRoutes } from './modules/faces/routes.js'
import { privacyRoutes } from './modules/privacy/routes.js'
import { recruitmentRoutes } from './modules/recruitment/routes.js'
import { searchRoutes } from './modules/search/routes.js'
import { seoRoutes } from './modules/seo/routes.js'
import { websiteRoutes } from './modules/website/routes.js'
import { ledgerRoutes } from './modules/ledger/routes.js'
import { sharedAssetRoutes } from './modules/shared-assets/routes.js'
import { yearRoutes } from './modules/years/routes.js'
import { systemRoutes } from './modules/system/routes.js'

/** Phụ thuộc thay được khi test (vd kho tệp trong bộ nhớ: `createMemoryStorage()`, nơi nhận log). */
export type AppDeps = { storage?: FileStorage; logStream?: { write(line: string): void } }

// Mã tham chiếu nhận từ Nginx (OPS-11, C6): UUID, hoặc 32 ký tự hex không gạch nối như biến `$request_id` của Nginx.
const REQUEST_ID = /^[0-9a-f]{8}(-?)[0-9a-f]{4}\1[0-9a-f]{4}\1[0-9a-f]{4}\1[0-9a-f]{12}$/i

export function buildApp(config: AppConfig, deps: AppDeps = {}) {
  const app = Fastify({
    // Slug sinh từ tên buổi, tên bài (tới 255 ký tự); mức mặc định 100 làm trang tên dài báo 414.
    routerOptions: { maxParamLength: 300 },
    trustProxy: config.TRUST_PROXY.length > 0 ? config.TRUST_PROXY : false,
    // Giữ nguyên mã của Nginx để log hai bên khớp nhau; thiếu hoặc sai dạng thì tự sinh.
    genReqId: (req) => {
      const id = req.headers['x-request-id']
      return typeof id === 'string' && REQUEST_ID.test(id) ? id : randomUUID()
    },
    logger:
      config.NODE_ENV === 'test' && !deps.logStream
        ? false
        : {
            // Fastify mặc định không ghi header; chặn thêm cho chỗ nào tự ghi `headers` hoặc `{ req: { headers } }`.
            redact: {
              paths: ['headers.cookie', 'headers.authorization', '*.headers.cookie', '*.headers.authorization'],
              censor: '[REDACTED]',
            },
            // Bỏ query khỏi log: `?q=` có thể là họ tên hoặc MSSV người đang được tìm (OPS-11).
            serializers: {
              req: (request) => ({
                method: request.method,
                url: request.url.replace(/\?.*/s, ''),
                host: request.host,
                remoteAddress: request.ip,
              }),
            },
            ...(deps.logStream ? { stream: deps.logStream } : {}),
          },
  })
  const storage = deps.storage ?? createS3Storage(config)
  const scanner = createScanner(config)

  // Trả lại mã tham chiếu trong header của mọi phản hồi để người dùng báo mã khi gặp lỗi hệ thống.
  app.addHook('onSend', async (request, reply, payload) => {
    reply.header('x-request-id', request.id)
    return payload
  })

  app.register(cors, { origin: config.WEB_URL, credentials: true })
  app.register(cookie)
  // Đăng ký 1 lần; route cần giới hạn tự khai báo config.rateLimit (AGENTS.md).
  app.register(rateLimit, { global: false })
  registerErrorHandler(app)
  registerAuth(app)
  registerSession(app, config)
  registerReplay(app)

  app.get('/health', async () => ({ status: 'ok', service: 'apc-api' }))
  app.register(authRoutes(config))
  app.register(accountRoutes(config))
  app.register(auditRoutes)
  app.register(systemRoutes(config, { storage }))
  app.register(emailRoutes(config))
  app.register(mailingRoutes(config))
  app.register(portalRoutes)
  app.register(feedRoutes({ storage, scanner }))
  app.register(achievementRoutes({ storage }))
  app.register(noticeRoutes)
  app.register(departmentRoutes)
  app.register(contentRoutes({ storage, scanner: createScanner(config) }))
  app.register(adminPostsRoutes())
  app.register(adminProjectsRoutes())
  app.register(portalAnnouncementsRoutes())
  app.register(eventsRoutes(config, { storage }))
  app.register(aboutRoutes(config))
  app.register(organizationRoutes)
  app.register(websiteRoutes)
  app.register(memberRoutes(config, { storage }))
  app.register(followUpRoutes)
  app.register(contactRoutes)
  app.register(filesRoutes({ storage, scanner, mediaUrl: config.MEDIA_URL }))
  app.register(exportsRoutes({ storage }))
  app.register(overviewRoutes)
  app.register(yearRoutes({ storage }))
  app.register(handoverRoutes({ storage }))
  app.register(sharedAssetRoutes)
  app.register(ledgerRoutes({ storage }))
  app.register(privacyRoutes({ storage }))
  app.register(cardRoutes(config))
  app.register(certificateRoutes(config))
  app.register(facesRoutes({ storage, scanner }))
  app.register(documentsRoutes({ storage, scanner }))

  app.register(recruitmentRoutes(config, { storage }))
  app.register(lookupRoutes(config))
  app.register(searchRoutes)
  app.register(seoRoutes(config))

  // Route chỉ để kiểm tra mã tham chiếu lỗi 500 ở bản phát triển (C6); không tồn tại ở production.
  if (config.NODE_ENV !== 'production') {
    app.get('/public/_test/500', async () => {
      throw new Error('C6 test error — trigger 500')
    })
  }

  return app
}
