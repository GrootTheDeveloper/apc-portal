import type { FastifyRequest } from 'fastify'
import { z } from 'zod'

import { db } from '../../db/client.js'
import { AUDIT_ACTIONS, audit, AuditCategory, AuditResult } from '../audit/service.js'
import { dropPasswordLinks, linkAllowedWhere } from '../auth/passwordLinkToken.js'
import { enqueueEmail } from '../email/service.js'

/** Thư mời sống bằng mật khẩu tạm, để ai vài hôm mới mở hộp thư vẫn kịp. */
export const INVITE_MS = 72 * 60 * 60 * 1000

const inviteSchema = z.object({ ids: z.array(z.string().max(50)).min(1, 'Bạn chọn ít nhất một người nhé.').max(500) })

/**
 * Gửi thư mời kèm link tự đặt mật khẩu cho những tài khoản chưa vào lần nào. Gửi lại thì link cũ hết hiệu lực.
 * Ai đã vào rồi, bị khóa, hoặc giữ vai cần xác minh 2 bước thì bỏ qua; trả số thư đã xếp để người gửi biết.
 */
export async function inviteAccounts(request: FastifyRequest, body: unknown, now = new Date()) {
  const ids = [...new Set(inviteSchema.parse(body).ids)]
  return db.$transaction(
    async (tx) => {
      // Khóa dòng để hai người cùng bấm gửi thì mỗi bạn vẫn chỉ có một link còn hiệu lực.
      await tx.$queryRaw`SELECT id FROM users WHERE id = ANY(${ids}) ORDER BY id FOR UPDATE`
      const users = await tx.user.findMany({ where: { id: { in: ids }, AND: linkAllowedWhere(now), status: 'PENDING_ACTIVATION' }, select: { id: true, email: true } })
      for (const user of users) {
        await dropPasswordLinks(tx, user.id)
        const link = await tx.passwordLink.create({ data: { userId: user.id, expiresAt: new Date(now.getTime() + INVITE_MS) }, select: { id: true } })
        await enqueueEmail(tx, { type: 'ACCOUNT_INVITE', to: user.email, refType: 'PASSWORD_LINK', refId: link.id })
        await audit(request, { action: AUDIT_ACTIONS.ACCOUNT_INVITE, targetType: 'USER', targetId: user.id, category: AuditCategory.SECURITY, result: AuditResult.SUCCESS }, tx)
      }
      return { sent: users.length }
    },
    { timeout: 60_000 },
  )
}
