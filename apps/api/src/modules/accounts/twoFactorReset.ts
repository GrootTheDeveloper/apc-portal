import type { FastifyRequest } from 'fastify'
import { z } from 'zod'

import { db } from '../../db/client.js'
import type { Prisma } from '../../db/generated/client.js'
import { AppError, conflict, forbidden } from '../../lib/errors.js'
import { AUDIT_ACTIONS, audit, AuditCategory, AuditResult } from '../audit/service.js'
import { currentUser } from '../auth/rbac.js'
import { activeRoleWhere } from './privileged.js'
import { actionBase, loadTarget, reasonSchema, revokeAllSessions } from './service.js'

// Khôi phục xác thực 2 lớp bằng hai người (B6, RP-14, FLOW-27): BOARD xác nhận danh tính → TECH_ADMIN thực hiện.
// Người xác nhận, người thực hiện và chủ tài khoản phải là ba tài khoản khác nhau, kiểm lại ngay lúc thực hiện.
// Không đổi dòng vai trò: tài khoản mất 2 lớp nên theo RP-13 chỉ mở được trang thiết lập cho tới khi làm lại B3.

type Tx = Prisma.TransactionClient

const NO_PENDING = 'Yêu cầu này đã được xử lý hoặc đã được rút lại rồi.'

const resetAudit = (userId: string, result: AuditResult, reason: string, metadata: Record<string, unknown>) => ({
  action: AUDIT_ACTIONS.AUTH_TWO_FACTOR_RESET,
  targetType: 'USER',
  targetId: userId,
  category: AuditCategory.SECURITY,
  result,
  reason,
  metadata,
})

/** Chạy một bước trong transaction. Bị từ chối (403/404/409) thì ghi audit FAILURE ngoài transaction rồi ném tiếp. */
async function runStep<T>(request: FastifyRequest, userId: string, stage: string, step: (tx: Tx) => Promise<T>): Promise<T> {
  try {
    return await db.$transaction(step)
  } catch (caught) {
    // Partial unique index chặn yêu cầu PENDING thứ hai, kể cả khi hai BOARD bấm cùng lúc.
    const error =
      (caught as { code?: string }).code === 'P2002' ? conflict('Bạn này đang có một yêu cầu đặt lại 2 bước chờ duyệt rồi.') : caught
    if (error instanceof AppError) {
      await audit(request, resetAudit(userId, AuditResult.FAILURE, error.message, { stage, status: error.statusCode })).catch((err) =>
        request.log.error({ err }, 'failed to write audit log for refused two-factor reset'),
      )
    }
    throw error
  }
}

/** Bước 1 — BOARD xác nhận danh tính; `reason` là cách đã xác minh. */
export async function requestTwoFactorReset(request: FastifyRequest, userId: string, input: unknown) {
  const body = actionBase.parse(input ?? {})
  const requestedById = currentUser(request).id
  return runStep(request, userId, 'requested', async (tx) => {
    const { status } = await loadTarget(tx, request, userId, body.updatedAt)
    if (status !== 'ACTIVE') throw conflict('Tài khoản này đang khóa hoặc chưa đăng nhập lần nào nên chưa đặt lại 2 bước được.')
    const enrolled = await tx.user.count({ where: { id: userId, totpEnabledAt: { not: null } } })
    if (enrolled === 0) throw conflict('Bạn này chưa bật 2 bước nên chưa cần đặt lại.')

    const reset = await tx.twoFactorReset.create({
      data: { userId, requestedById, identityCheck: body.reason },
      select: { id: true, status: true },
    })
    await audit(request, resetAudit(userId, AuditResult.SUCCESS, body.reason, { stage: 'requested', resetId: reset.id, requestedById }), tx)
    return reset
  })
}

/**
 * Bước 2 — TECH_ADMIN thực hiện: xóa secret TOTP và mã khôi phục, thu hồi mọi phiên, cùng một transaction.
 * Hai người bấm cùng lúc: người sau chờ khóa dòng `users` rồi thấy yêu cầu đã DONE → 409.
 */
export async function executeTwoFactorReset(request: FastifyRequest, userId: string, now = new Date()) {
  const executedById = currentUser(request).id
  return runStep(request, userId, 'executed', async (tx) => {
    if (executedById === userId) throw forbidden('Yêu cầu này về chính bạn nên cần một bạn khác giữ quyền kỹ thuật duyệt.')
    const reset = await tx.twoFactorReset.findFirst({ where: { userId, status: 'PENDING' } })
    if (!reset) throw conflict(NO_PENDING)
    // BR-21 cấm giữ hai vai trò cùng lúc, nhưng người xác nhận có thể đã đổi từ BOARD sang TECH_ADMIN trong lúc chờ.
    if (reset.requestedById === executedById) throw forbidden('Bạn là người gửi yêu cầu này nên cần một bạn khác duyệt.')
    const confirmedByBoard = await tx.userRole.count({
      where: { userId: reset.requestedById, role: 'BOARD', user: { status: 'ACTIVE' }, ...activeRoleWhere(now) },
    })
    if (confirmedByBoard === 0) {
      throw conflict('Người gửi yêu cầu không còn trong Ban Chủ nhiệm. Bạn nhờ Ban Chủ nhiệm rút lại rồi gửi yêu cầu mới nhé.')
    }

    const cleared = await tx.user.updateMany({
      where: { id: userId, status: 'ACTIVE' },
      data: { totpSecret: null, totpEnabledAt: null, totpLastTimeStep: null },
    })
    if (cleared.count === 0) throw conflict('Tài khoản này đang khóa hoặc chưa đăng nhập lần nào nên chưa đặt lại 2 bước được.')
    const claimed = await tx.twoFactorReset.updateMany({
      where: { id: reset.id, status: 'PENDING' },
      data: { status: 'DONE', executedById, executedAt: now },
    })
    if (claimed.count === 0) throw conflict(NO_PENDING)
    await tx.twoFactorRecoveryCode.deleteMany({ where: { userId } })
    const revokedSessions = await revokeAllSessions(tx, userId, now)
    await audit(
      request,
      resetAudit(userId, AuditResult.SUCCESS, reset.identityCheck, {
        stage: 'executed',
        resetId: reset.id,
        requestedById: reset.requestedById,
        executedById,
        revokedSessions,
      }),
      tx,
    )
    return { status: 'DONE' as const, revokedSessions }
  })
}

/** BOARD hủy yêu cầu chưa thực hiện, kèm lý do. */
export async function cancelTwoFactorReset(request: FastifyRequest, userId: string, input: unknown) {
  const { reason } = z.object({ reason: reasonSchema }).parse(input ?? {})
  const cancelledById = currentUser(request).id
  return runStep(request, userId, 'cancelled', async (tx) => {
    const { count } = await tx.twoFactorReset.updateMany({
      where: { userId, status: 'PENDING' },
      data: { status: 'CANCELLED', cancelledById, cancelledAt: new Date(), cancelReason: reason },
    })
    if (count === 0) throw conflict(NO_PENDING)
    await audit(request, resetAudit(userId, AuditResult.SUCCESS, reason, { stage: 'cancelled', cancelledById }), tx)
  })
}

const person = { select: { id: true, username: true, fullName: true, avatarUrl: true } } as const

/** Khối "Khôi phục 2 lớp đang chờ" ở /admin/access-control. */
export async function listPendingTwoFactorResets() {
  return db.twoFactorReset.findMany({
    where: { status: 'PENDING' },
    orderBy: { createdAt: 'asc' },
    select: { id: true, identityCheck: true, createdAt: true, user: person, requestedBy: person },
  })
}
