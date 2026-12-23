import type { FastifyInstance } from 'fastify'

import { type AppConfig, canSendEmail } from '../../config.js'
import { db } from '../../db/client.js'
import { notFound } from '../../lib/errors.js'
import { currentUser, requireRole } from '../auth/rbac.js'
import {
  createAccount,
  createAccountSchema,
  deactivateFromAdmin,
  getAccount,
  listAccounts,
  listActiveDepartments,
  lockAccount,
  resetTemporaryPassword,
  revokeEverySession,
  revokeSessionsFromAdmin,
  unlockAccount,
} from './service.js'
import { inviteAccounts } from './invite.js'
import { listExpiringRoles } from './roleExpiry.js'
import { PERMISSIONS } from './permissions.js'
import { cancelDecision, changeDepartment, changeExpiry, executeDecision, getAccountRoles, grantRole, listDecisions, listRoleHolders, revokeRole } from './roles.js'
import { cancelTwoFactorReset, executeTwoFactorReset, listPendingTwoFactorResets, requestTwoFactorReset } from './twoFactorReset.js'

// Quyền theo Vai trò & quyền §8.2 (phiếu A5):
//   tạo, gửi thư mời, cấp lại mật khẩu tạm, mở khóa, ngừng hoạt động: BOARD
//   khóa: BOARD; TECH_ADMIN chỉ kèm mã sự cố (INCIDENT, kiểm trong service)
//   thu hồi toàn bộ phiên, xem danh sách/chi tiết: BOARD và TECH_ADMIN (mỗi bên thấy trường khác nhau)
const BOARD = requireRole('BOARD')
const BOARD_OR_TECH = requireRole('BOARD', 'TECH_ADMIN')
const TECH = requireRole('TECH_ADMIN')

type IdParams = { Params: { id: string } }
type RoleParams = { Params: { id: string; roleId: string } }
type DecisionParams = { Params: { decisionId: string } }

export function accountRoutes(config: AppConfig) {
  const options = () => ({ enforcePrivilegedMinimum: config.ENFORCE_PRIVILEGED_MINIMUM })

  return async function registerAccountRoutes(app: FastifyInstance) {
    app.get('/admin/accounts', { preHandler: BOARD_OR_TECH }, async (request) =>
      listAccounts(currentUser(request), request.query),
    )

    // O6: vai trò đặc quyền sắp hết hạn (sitemap: BOARD thấy). TECH_ADMIN nhận email, không xem danh sách chung.
    app.get('/admin/accounts/expiring-roles', { preHandler: BOARD }, async () => ({ items: await listExpiringRoles() }))

    app.get('/admin/accounts/departments', { preHandler: BOARD }, async () => listActiveDepartments())

    app.get<IdParams>('/admin/accounts/:id', { preHandler: BOARD_OR_TECH }, async (request) =>
      getAccount(currentUser(request), request.params.id),
    )

    // Mật khẩu tạm chỉ có trong phản hồi này (STATE-03).
    app.post('/admin/accounts', { preHandler: BOARD }, async (request, reply) => {
      const input = createAccountSchema.parse(request.body)
      const result = await db.$transaction((tx) => createAccount(tx, request, input))
      return reply.code(201).send(result)
    })

    // Chỉ có khi máy chủ gửi được email, như link quên mật khẩu.
    app.post('/admin/accounts/invitations', { preHandler: BOARD }, async (request) => {
      if (!canSendEmail(config)) throw notFound()
      return inviteAccounts(request, request.body)
    })

    app.post<IdParams>('/admin/accounts/:id/lock', { preHandler: BOARD_OR_TECH }, async (request, reply) => {
      await lockAccount(request, request.params.id, request.body, options())
      return reply.code(204).send()
    })

    app.post<IdParams>('/admin/accounts/:id/unlock', { preHandler: BOARD }, async (request, reply) => {
      await unlockAccount(request, request.params.id, request.body)
      return reply.code(204).send()
    })

    app.post<IdParams>('/admin/accounts/:id/reset-password', { preHandler: BOARD }, async (request) =>
      resetTemporaryPassword(request, request.params.id, request.body, options()),
    )

    app.post<IdParams>('/admin/accounts/:id/deactivate', { preHandler: BOARD }, async (request, reply) => {
      await deactivateFromAdmin(request, request.params.id, request.body, options())
      return reply.code(204).send()
    })

    app.post('/admin/accounts/revoke-all-sessions', { preHandler: BOARD_OR_TECH }, async (request) => revokeEverySession(request, request.body))

    app.post<IdParams>('/admin/accounts/:id/revoke-sessions', { preHandler: BOARD_OR_TECH }, async (request) =>
      revokeSessionsFromAdmin(request, request.params.id, request.body),
    )

    // ─── A6: vai trò & phạm vi (Vai trò & quyền §8.6) ───────────────────────
    // Gán/thu hồi DEPARTMENT_MANAGER, BOARD, đổi ban: BOARD. TECH_ADMIN: BOARD ghi quyết định, TECH_ADMIN khác thực hiện.

    app.get<IdParams>('/admin/accounts/:id/roles', { preHandler: BOARD_OR_TECH }, async (request) =>
      getAccountRoles(currentUser(request), request.params.id),
    )

    app.post<IdParams>('/admin/accounts/:id/roles', { preHandler: BOARD }, async (request, reply) => {
      const result = await grantRole(request, request.params.id, request.body, options())
      // Quyết định TECH_ADMIN chưa có hiệu lực ngay: 202.
      return reply.code(result.kind === 'decision' ? 202 : 201).send(result)
    })

    app.post<RoleParams>('/admin/accounts/:id/roles/:roleId/revoke', { preHandler: BOARD }, async (request, reply) => {
      const result = await revokeRole(request, request.params.id, request.params.roleId, request.body, options())
      return reply.code(result.kind === 'decision' ? 202 : 200).send(result)
    })

    app.post<RoleParams>('/admin/accounts/:id/roles/:roleId/change-department', { preHandler: BOARD }, async (request) =>
      changeDepartment(request, request.params.id, request.params.roleId, request.body, options()),
    )

    app.post<RoleParams>('/admin/accounts/:id/roles/:roleId/expiry', { preHandler: BOARD }, async (request, reply) => {
      const result = await changeExpiry(request, request.params.id, request.params.roleId, request.body, options())
      return reply.code(result.kind === 'decision' ? 202 : 200).send(result)
    })

    app.get('/admin/access-control/roles', { preHandler: BOARD_OR_TECH }, async (request) => listRoleHolders(currentUser(request)))

    app.get('/admin/access-control/permissions', { preHandler: BOARD_OR_TECH }, async () => ({ groups: PERMISSIONS }))

    app.get('/admin/access-control', { preHandler: BOARD_OR_TECH }, async () => listDecisions())

    app.post<DecisionParams>('/admin/access-control/:decisionId/execute', { preHandler: TECH }, async (request) =>
      executeDecision(request, request.params.decisionId, options()),
    )

    app.post<DecisionParams>('/admin/access-control/:decisionId/cancel', { preHandler: BOARD }, async (request, reply) => {
      await cancelDecision(request, request.params.decisionId, request.body, options())
      return reply.code(204).send()
    })

    // ─── B6: khôi phục 2 lớp bằng hai người (RP-14, FLOW-27) ────────────────
    // BOARD xác nhận danh tính (hoặc hủy), TECH_ADMIN thực hiện; người thứ ba là chủ tài khoản.

    app.get('/admin/access-control/two-factor-resets', { preHandler: BOARD_OR_TECH }, async () => ({ items: await listPendingTwoFactorResets() }))

    app.post<IdParams>('/admin/accounts/:id/two-factor-reset', { preHandler: BOARD }, async (request, reply) =>
      reply.code(201).send(await requestTwoFactorReset(request, request.params.id, request.body)),
    )

    app.post<IdParams>('/admin/accounts/:id/two-factor-reset/execute', { preHandler: TECH }, async (request) =>
      executeTwoFactorReset(request, request.params.id),
    )

    app.post<IdParams>('/admin/accounts/:id/two-factor-reset/cancel', { preHandler: BOARD }, async (request, reply) => {
      await cancelTwoFactorReset(request, request.params.id, request.body)
      return reply.code(204).send()
    })
  }
}
