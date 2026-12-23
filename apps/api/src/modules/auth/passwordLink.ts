import { setTimeout as sleep } from 'node:timers/promises'

import type { FastifyRequest } from 'fastify'
import { z } from 'zod'

import { db } from '../../db/client.js'
import { hashPassword, verifyPassword } from '../../lib/password.js'
import { AUDIT_ACTIONS, audit, AuditCategory, AuditResult } from '../audit/service.js'
import { enqueueEmail } from '../email/service.js'
import { fieldError, newPasswordSchema } from './password-policy.js'
import { dropPasswordLinks, dropUnsentLinkMail, findLink, LINK_MS, linkAllowedWhere, linkExpired } from './passwordLinkToken.js'
import { auditFailure, ownPassword } from './service.js'

// Quên mật khẩu bằng link gửi qua email (FLOW-10). Chỉ chạy khi máy chủ gửi được email, xem `canSendEmail`.

/** Mọi lượt xin link trả lời sau cùng một mốc, để thời gian không lộ email nào có tài khoản. */
export const LINK_REPLY_MS = 400

const emailSchema = z.object({ email: z.string().trim().toLowerCase().max(254).pipe(z.email()) })
const tokenSchema = z.object({ token: z.string().max(200) })

/** Trả lời y hệt nhau dù email có tài khoản hay không; vì sao không gửi chỉ ghi trong nhật ký. */
export async function requestPasswordLink(request: FastifyRequest, rawBody: unknown, now = new Date()) {
  const { email } = emailSchema.parse(rawBody)
  const started = performance.now()
  const user = await db.user.findUnique({ where: { email }, select: { id: true, status: true } })
  // Lỗi ở bước này chỉ xảy ra với email có tài khoản nên không được để lộ ra ngoài.
  await sendLink(request, email, user, now).catch((error: unknown) => request.log.error(error, 'Chưa xếp được thư link đặt lại mật khẩu'))
  await sleep(Math.max(0, LINK_REPLY_MS - (performance.now() - started)))
  return { message: 'Nếu email này có trong hệ thống APC thì tụi mình đã gửi link cho bạn.' }
}

async function sendLink(request: FastifyRequest, email: string, user: { id: string; status: string } | null, now: Date) {
  const refused = user ? await issueLink(request, email, user, now) : 'Không có tài khoản này'
  if (refused) await auditFailure(request, AUDIT_ACTIONS.AUTH_PASSWORD_LINK, user?.id ?? null, refused)
}

/** Lập link và xếp thư; trả lý do khi tài khoản không được dùng link. */
async function issueLink(request: FastifyRequest, email: string, user: { id: string; status: string }, now: Date) {
  if (user.status !== 'ACTIVE') return 'Tài khoản đang khóa, ngừng hoạt động hoặc chờ kích hoạt'
  return db.$transaction(async (tx) => {
    // Hai lượt cùng lúc phải xếp hàng, để chỉ còn một link có hiệu lực. Xét quyền sau khi khóa dòng, để tài khoản vừa bị khóa
    // không nhận được link.
    await tx.$queryRaw`SELECT id FROM users WHERE id = ${user.id} FOR UPDATE`
    if ((await tx.user.count({ where: { id: user.id, ...linkAllowedWhere(now) } })) === 0) return 'Tài khoản giữ vai cần xác minh 2 bước mà chưa bật, phải nhận mật khẩu tạm từ Ban Chủ nhiệm'
    await dropPasswordLinks(tx, user.id)
    const link = await tx.passwordLink.create({ data: { userId: user.id, expiresAt: new Date(now.getTime() + LINK_MS) }, select: { id: true } })
    await enqueueEmail(tx, { type: 'PASSWORD_LINK', to: email, refType: 'PASSWORD_LINK', refId: link.id })
    await audit(
      request,
      { action: AUDIT_ACTIONS.AUTH_PASSWORD_LINK, targetType: 'USER', targetId: user.id, category: AuditCategory.SECURITY, result: AuditResult.SUCCESS },
      tx,
    )
    return null
  })
}

/** Web hỏi lúc mở link, để người dùng khỏi gõ mật khẩu mới rồi mới biết link đã hết hạn. */
export async function checkPasswordLink(rawBody: unknown) {
  await findLink(tokenSchema.parse(rawBody).token)
}

/**
 * Đặt mật khẩu mới bằng link: cùng luật với đổi mật khẩu, xong thì thu hồi MỌI phiên và không cấp phiên nào, nên người đã bật
 * xác minh 2 bước vẫn phải nhập mã khi đăng nhập lại.
 */
export async function resetPasswordWithLink(request: FastifyRequest, rawBody: unknown, now = new Date()) {
  const { id: linkId, user } = await findLink(tokenSchema.parse(rawBody).token, now)
  const { newPassword } = newPasswordSchema(user).parse(rawBody)
  if (await verifyPassword(user.passwordHash, newPassword)) throw fieldError('newPassword', 'Bạn chọn mật khẩu khác mật khẩu đang dùng nhé.')

  const passwordHash = await hashPassword(newPassword)
  await db.$transaction(async (tx) => {
    // Điều kiện nằm trong câu ghi: bấm hai lần, tài khoản vừa bị khóa hoặc vừa xin link khác thì lượt này không đổi gì.
    const saved = await tx.user.updateMany({
      where: { id: user.id, passwordHash: user.passwordHash, email: user.email, ...linkAllowedWhere(now) },
      // Đặt mật khẩu từ thư mời thì tài khoản cũng được kích hoạt.
      data: { ...ownPassword(passwordHash, now), status: 'ACTIVE' },
    })
    const used = await tx.passwordLink.deleteMany({ where: { id: linkId } })
    if (saved.count === 0 || used.count === 0) throw linkExpired()
    await dropUnsentLinkMail(tx, [linkId])
    const { count } = await tx.session.updateMany({ where: { userId: user.id, revokedAt: null }, data: { revokedAt: now } })
    await audit(
      request,
      {
        action: user.status === 'ACTIVE' ? AUDIT_ACTIONS.AUTH_PASSWORD_LINK_USE : AUDIT_ACTIONS.AUTH_ACTIVATE,
        targetType: 'USER',
        targetId: user.id,
        category: AuditCategory.SECURITY,
        result: AuditResult.SUCCESS,
        metadata: { revokedSessions: count },
      },
      tx,
    )
    if (user.status === 'ACTIVE') await enqueueEmail(tx, { type: 'PASSWORD_CHANGED', to: user.email, refType: 'USER', refId: user.id })
  })
}
