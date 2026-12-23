import type { FastifyPluginAsync } from 'fastify'

import { READ_LIMIT } from '../../lib/rateLimit.js'
import { getAbout } from './service.js'

export const aboutRoutes: FastifyPluginAsync = async (app) => {
  app.get('/public/about', READ_LIMIT, () => getAbout())
}
