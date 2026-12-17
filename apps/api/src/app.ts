import cookie from '@fastify/cookie'
import cors from '@fastify/cors'
import rateLimit from '@fastify/rate-limit'
import Fastify from 'fastify'

import type { AppConfig } from './config.js'
import { registerErrorHandler } from './lib/errors.js'
import { aboutRoutes } from './modules/about/routes.js'
import { registerAuth } from './modules/auth/rbac.js'
import { accountRoutes } from './modules/accounts/routes.js'
import { authRoutes } from './modules/auth/routes.js'
import { adminPostsRoutes } from './modules/content/admin-posts.routes.js'
import { adminProjectsRoutes } from './modules/content/admin-projects.routes.js'
import { contentRoutes } from './modules/content/routes.js'
import { portalAnnouncementsRoutes } from './modules/content/portal-announcements.routes.js'
import { registerSession } from './modules/auth/session.js'
import { emailRoutes } from './modules/email/routes.js'
import { eventsRoutes } from './modules/events/routes.js'
import { filesRoutes } from './modules/files/routes.js'
import { createScanner } from './modules/files/scan.js'
import { createS3Storage, type FileStorage } from './modules/files/storage.js'
import { organizationRoutes } from './modules/organization/routes.js'
import { exportsRoutes } from './modules/exports/routes.js'
import { documentsRoutes } from './modules/documents/routes.js'
import { memberRoutes } from './modules/members/routes.js'
import { portalRoutes } from './modules/portal/routes.js'
import { privacyRoutes } from './modules/privacy/routes.js'
import { recruitmentRoutes } from './modules/recruitment/routes.js'

/** Phụ thuộc thay được khi test (vd kho tệp trong bộ nhớ: `createMemoryStorage()`). */
export type AppDeps = { storage?: FileStorage }

export function buildApp(config: AppConfig, deps: AppDeps = {}) {
  const app = Fastify({ logger: config.NODE_ENV !== 'test' })
  const storage = deps.storage ?? createS3Storage(config)
  const scanner = createScanner(config)

  app.register(cors, { origin: config.WEB_URL, credentials: true })
  app.register(cookie)
  // Đăng ký 1 lần; route cần giới hạn tự khai báo config.rateLimit (AGENTS.md).
  app.register(rateLimit, { global: false })
  registerErrorHandler(app)
  registerAuth(app)
  registerSession(app, config)

  app.get('/health', async () => ({ status: 'ok', service: 'apc-api' }))
  app.register(authRoutes(config))
  app.register(accountRoutes(config))
  app.register(emailRoutes)
  app.register(portalRoutes)
  app.register(contentRoutes({ storage, scanner: createScanner(config) }))
  app.register(adminPostsRoutes())
  app.register(adminProjectsRoutes())
  app.register(portalAnnouncementsRoutes())
  app.register(eventsRoutes(config, { storage }))
  app.register(aboutRoutes)
  app.register(organizationRoutes)
  app.register(memberRoutes(config, { storage }))
  app.register(filesRoutes({ storage, scanner }))
  app.register(exportsRoutes({ storage }))
  app.register(privacyRoutes({ storage }))
  app.register(documentsRoutes({ storage, scanner }))

  app.register(recruitmentRoutes(config, { storage }))

  return app
}
