import type { FastifyInstance } from 'fastify'

import type { AppConfig } from '../../config.js'
import { buildPageHead } from './pageHead.service.js'
import { buildRobots } from './robots.service.js'
import { buildSitemap } from './sitemap.service.js'

/** Route sitemap.xml / robots.txt (C6), Nginx và Vite chuyển `/sitemap.xml`, `/robots.txt` tới đây; và thẻ xem trước link. */
export const seoRoutes = (config: AppConfig) => async (app: FastifyInstance) => {
  app.get('/public/sitemap.xml', { config: { rateLimit: { max: 30, timeWindow: '1 minute' } } }, async (_request, reply) => {
    const content = await buildSitemap(config)
    return reply.header('Content-Type', 'application/xml; charset=utf-8').send(content)
  })

  app.get('/public/robots.txt', async (_request, reply) => {
    const content = buildRobots(config)
    return reply.header('Content-Type', 'text/plain; charset=utf-8').send(content)
  })

  // Nginx của web hỏi thay mọi người xem nên hạn mức tính chung; quá hạn mức thì trang vẫn mở, chỉ thiếu thẻ.
  app.get('/public/page-head', { config: { rateLimit: { max: 1200, timeWindow: '1 minute' } } }, async (request, reply) => {
    const content = await buildPageHead(config, request.query)
    return reply.header('Content-Type', 'text/html; charset=utf-8').send(content)
  })
}
