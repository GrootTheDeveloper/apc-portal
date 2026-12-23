import type { FastifyInstance } from 'fastify'

import { type AppConfig, canSendEmail } from '../../config.js'
import { READ_LIMIT } from '../../lib/rateLimit.js'
import { getAbout } from './service.js'

export const aboutRoutes = (config: AppConfig) => async (app: FastifyInstance) => {
  app.get('/public/about', READ_LIMIT, async () => ({
    ...(await getAbout()),
    // Chỉ có hay không, để web biết có mời xin link đặt lại mật khẩu được không.
    canSendEmail: canSendEmail(config),
  }))
}
