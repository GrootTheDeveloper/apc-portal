import type { FastifyInstance } from 'fastify'

import { type AppConfig, canSendEmail } from '../../config.js'
import { getAbout } from './service.js'

export const aboutRoutes = (config: AppConfig) => async (app: FastifyInstance) => {
  // GET /public/about — không cần đăng nhập. 300 lượt/phút mỗi IP: trang nào cũng gọi, và cả lớp có thể chung một mạng.
  app.get('/public/about', { config: { rateLimit: { max: 300, timeWindow: '1 minute' } } }, async () => ({
    ...(await getAbout()),
    // Chỉ có hay không, để web biết có mời xin link đặt lại mật khẩu được không.
    canSendEmail: canSendEmail(config),
  }))
}
