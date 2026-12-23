import type { FastifyRequest } from 'fastify'
import { z } from 'zod'

import { db } from '../../db/client.js'
import { rateLimited } from '../../lib/errors.js'
import { startOfVnDay, vnDay } from '../../lib/vnTime.js'
import { AUDIT_ACTIONS, audit, AuditCategory, AuditResult } from '../audit/service.js'
import { currentUser } from '../auth/rbac.js'
import { passwordString } from '../auth/password-policy.js'
import { requirePassword } from '../auth/service.js'
import { createCsv } from '../exports/service.js'
import { lockUser } from './consents.service.js'
import { personalDataRows } from './personalData.js'

const DAILY_LIMIT = 3
export const selfExportSchema = z.strictObject({ password: passwordString(1024).pipe(z.string().min(1, 'Bạn nhập mật khẩu giúp tụi mình nhé.')) })

/**
 * Tự tải dữ liệu của chính mình: hỏi lại mật khẩu, tối đa 3 lần một ngày, có nhật ký. Trả nội dung CSV thẳng về trình duyệt,
 * không lưu tệp nào trên máy chủ.
 */
export async function exportMyData(request: FastifyRequest) {
  const { id } = currentUser(request)
  const { password } = selfExportSchema.parse(request.body)
  const now = new Date()
  const user = await db.user.findUniqueOrThrow({ where: { id }, select: { id: true, passwordHash: true } })
  await requirePassword(request, AUDIT_ACTIONS.DATA_SELF_EXPORT, user, password, 'password', now)

  await db.$transaction(async (tx) => {
    // Khóa rồi mới đếm, để bấm nhiều lần cùng lúc không vượt giới hạn.
    await lockUser(tx, id)
    const used = await tx.auditLog.count({ where: { actorId: id, action: AUDIT_ACTIONS.DATA_SELF_EXPORT, result: 'SUCCESS', createdAt: { gte: startOfVnDay(now) } } })
    if (used >= DAILY_LIMIT) throw rateLimited(`Hôm nay bạn đã tải đủ ${DAILY_LIMIT} lần, mai bạn quay lại giúp tụi mình nhé.`)
    await audit(
      request,
      { action: AUDIT_ACTIONS.DATA_SELF_EXPORT, targetType: 'USER', targetId: id, category: AuditCategory.BUSINESS, result: AuditResult.SUCCESS },
      tx,
    )
  })
  const rows = await personalDataRows(id, ['PROFILE', 'ACTIVITY', 'RECRUITMENT', 'CONSENT'])
  return { filename: `du-lieu-cua-toi-${vnDay(now)}.csv`, csv: createCsv(rows).toString('utf8') }
}
