import type { FastifyInstance } from 'fastify'

import { IMAGE_LIMIT, READ_LIMIT } from '../../lib/rateLimit.js'
import { currentUser, requireAuth, requireRole } from '../auth/rbac.js'
import type { FilesContext } from '../files/service.js'
import { addAlumni, inviteMembers, listAdminFaces, reorderFaces, updateAlumnus, updateMemberLabel, withdrawAlumnus } from './admin.js'
import { answerInvite } from './invite.js'
import { getPublicProfile, listFeaturedMembers, listPublicPeople, publicAlumniPhoto, publicMemberImage } from './people.js'

type IdParams = { Params: { id: string } }

const BOARD = requireRole('BOARD')

/** Trang Gương mặt: phần khách xem, phần Ban Chủ nhiệm xếp và mời, và câu trả lời của thành viên. */
export function facesRoutes(context: FilesContext) {
  return async function registerFacesRoutes(app: FastifyInstance) {
    app.get('/public/members', READ_LIMIT, async () => listPublicPeople())
    app.get('/public/members/featured', READ_LIMIT, async () => listFeaturedMembers())
    // Mã nằm trong body POST để không vào log URL; riêng ảnh phải là GET nên mã nằm trên URL (có chủ đích, như link chia sẻ).
    app.post('/public/members/by-code', { config: { rateLimit: { max: 30, timeWindow: '1 minute' } } }, async (request) =>
      getPublicProfile(request.body),
    )
    app.get<{ Params: { code: string } }>('/public/members/:code/avatar', IMAGE_LIMIT, async (request, reply) =>
      publicMemberImage(context, reply, request.params.code, 'AVATAR'),
    )
    app.get<{ Params: { code: string } }>('/public/members/:code/cover', IMAGE_LIMIT, async (request, reply) =>
      publicMemberImage(context, reply, request.params.code, 'COVER'),
    )
    app.get<IdParams>('/public/members/alumni/:id/photo', IMAGE_LIMIT, async (request, reply) =>
      publicAlumniPhoto(context, reply, request.params.id),
    )

    app.post('/portal/me/featured-invite', { preHandler: requireAuth }, async (request) =>
      answerInvite(currentUser(request).id, request.body),
    )

    app.get('/admin/website/faces', { preHandler: BOARD }, async () => listAdminFaces())
    app.put('/admin/website/faces/order', { preHandler: BOARD }, async (request) => reorderFaces(request))
    app.post('/admin/website/faces/invite', { preHandler: BOARD }, async (request) => inviteMembers(request))
    app.patch<IdParams>('/admin/website/faces/members/:id', { preHandler: BOARD }, async (request) =>
      updateMemberLabel(request, request.params.id),
    )
    app.post('/admin/website/faces/alumni', { preHandler: BOARD }, async (request) => addAlumni(request))
    app.patch<IdParams>('/admin/website/faces/alumni/:id', { preHandler: BOARD }, async (request) =>
      updateAlumnus(request, request.params.id),
    )
    app.post<IdParams>('/admin/website/faces/alumni/:id/withdraw', { preHandler: BOARD }, async (request) =>
      withdrawAlumnus(request, request.params.id),
    )
  }
}
