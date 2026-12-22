import type { FastifyPluginAsync } from 'fastify'

import { getAbout } from './service.js'

export const aboutRoutes: FastifyPluginAsync = async (app) => {
  // GET /public/about — không cần đăng nhập. 300 lượt/phút mỗi IP: trang nào cũng gọi, và cả lớp có thể chung một mạng.
  app.get('/public/about', { config: { rateLimit: { max: 300, timeWindow: '1 minute' } } }, () => getAbout())
}
