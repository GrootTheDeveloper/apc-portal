import type { FastifyInstance } from 'fastify'

import { pageQuery } from '../../lib/pagination.js'
import { currentUser, requireAuth, requireSelf } from '../auth/rbac.js'
import { getAlumni, saveAlumni } from './alumni.js'
import { getDirectoryFilters, getDirectoryMember, listDirectoryMembers } from './directory.js'
import { getHome, saveOnboarding } from './home.js'
import { getJourney } from './journey.js'
import { getActivity, getProfile, getRoles, updateProfile, updateProfileSchema } from './service.js'

export async function portalRoutes(app: FastifyInstance) {
  app.get('/portal/me/profile', { preHandler: requireSelf }, async (request) => {
    const user = currentUser(request)
    return getProfile(user.id)
  })

  app.patch('/portal/me/profile', { preHandler: requireSelf }, async (request) => {
    const user = currentUser(request)
    const input = updateProfileSchema.parse(request.body)
    return updateProfile(user.id, input)
  })

  /** Các thẻ quanh Bảng tin: việc của mình, sự kiện sắp tới, thành viên mới, bước đầu cho người mới. */
  app.get('/portal/me/home', { preHandler: requireAuth }, (request) => getHome(currentUser(request)))
  app.post('/portal/me/onboarding', { preHandler: requireAuth }, (request) => saveOnboarding(currentUser(request), request.body))

  app.get('/portal/me/roles', { preHandler: requireAuth }, async (request) => {
    const user = currentUser(request)
    return getRoles(user)
  })

  app.get('/portal/me/activity', { preHandler: requireSelf }, async (request) => {
    const user = currentUser(request)
    const query = pageQuery.parse(request.query)
    return getActivity(user.id, query)
  })

  /** Trang Hành trình: mọi buổi của mình, kèm giấy. */
  app.get('/portal/me/journey', { preHandler: requireSelf }, async (request) => getJourney(currentUser(request).id))

  /** Trang của cựu thành viên: giữ liên lạc hay không, giúp được gì, giờ đang ở đâu. */
  app.get('/portal/me/alumni', { preHandler: requireSelf }, async (request) => getAlumni(currentUser(request)))
  app.post('/portal/me/alumni', { preHandler: requireSelf }, async (request) => saveAlumni(currentUser(request), request.body))

  app.get('/portal/members', { preHandler: requireAuth }, async (request) => {
    return listDirectoryMembers(request.query)
  })

  // Khai báo trước /portal/members/:id để "skills" không bị hiểu là mã thành viên
  app.get('/portal/members/skills', { preHandler: requireAuth }, async () => getDirectoryFilters())

  app.get('/portal/members/:id', { preHandler: requireAuth }, async (request) => {
    return getDirectoryMember(request.params)
  })
}
