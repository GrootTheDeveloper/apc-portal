import { randomBytes } from 'node:crypto'

import { db } from '../../db/client.js'
import type { Prisma } from '../../db/generated/client.js'
import { AppError } from '../../lib/errors.js'
import { privilegedRoleWhere } from '../accounts/privileged.js'
import { hashToken } from './session.js'

// Mã của link đặt lại mật khẩu: `<id link>.<32 byte ngẫu nhiên>`. Tách khỏi passwordLink.ts vì mẫu thư cần sinh mã, còn
// passwordLink.ts lại cần hàng đợi thư.

export const LINK_MS = 60 * 60 * 1000

export const linkExpired = () => new AppError(409, 'link_expired', 'Link này đã hết hạn hoặc đã được dùng rồi. Bạn xin link mới nhé.')

const accountSelect = { id: true, username: true, email: true, fullName: true, passwordHash: true, status: true } as const

/**
 * Tài khoản được đặt mật khẩu bằng link: đang hoạt động, hoặc chờ kích hoạt mà được Ban Chủ nhiệm gửi thư mời. Giữ vai Ban Chủ nhiệm, Kỹ thuật mà chưa bật xác minh 2 bước thì không: bước bật chỉ
 * hỏi mật khẩu, nên ai vào được hộp thư sẽ tự bật bằng máy của họ rồi dùng vai. Nhóm này nhận mật khẩu tạm từ Ban Chủ nhiệm.
 */
export const linkAllowedWhere = (now: Date) =>
  ({ status: { in: ['ACTIVE', 'PENDING_ACTIVATION'] }, OR: [{ totpEnabledAt: { not: null } }, { roles: { none: privilegedRoleWhere(now) } }] }) satisfies Prisma.UserWhereInput

/** Thư mang link chưa tới tay mà link không còn thì bỏ luôn, để không thành thư lỗi chờ người xử lý. */
export const dropUnsentLinkMail = (tx: Prisma.TransactionClient, linkIds: string[]) =>
  tx.notificationDelivery.deleteMany({ where: { refType: 'PASSWORD_LINK', refId: { in: linkIds }, status: { in: ['PENDING', 'RETRY', 'FAILED'] } } })

/** Hủy link đang chờ của một người, hoặc của cả CLB khi không truyền id. */
export async function dropPasswordLinks(tx: Prisma.TransactionClient, userId?: string) {
  const where = userId === undefined ? {} : { userId }
  const links = await tx.passwordLink.findMany({ where, select: { id: true } })
  if (links.length === 0) return
  const ids = links.map((link) => link.id)
  await tx.passwordLink.deleteMany({ where: { id: { in: ids } } })
  await dropUnsentLinkMail(tx, ids)
}

/** Băm kèm mật khẩu và email đang dùng: một trong hai đổi bằng bất cứ cách nào thì link tự hết hiệu lực. */
const linkHash = (secret: string, user: { passwordHash: string; email: string }) => hashToken([secret, user.passwordHash, user.email].join('\n'))

/**
 * Sinh mã lúc thư được gửi. Mã của những lần gửi trước vẫn dùng được: máy chủ thư có thể đã nhận thư trước rồi mới báo lỗi.
 * `null`: đã có link mới hơn, đã dùng, quá hạn, hoặc tài khoản không còn nhận link ở địa chỉ này.
 */
export async function issueLinkToken(linkId: string, recipient: string, now = new Date()) {
  const link = await db.passwordLink.findFirst({
    where: { id: linkId, expiresAt: { gt: now }, user: { email: recipient, ...linkAllowedWhere(now) } },
    select: { expiresAt: true, user: { select: accountSelect } },
  })
  if (!link) return null
  const secret = randomBytes(32).toString('base64url')
  const { count } = await db.passwordLink.updateMany({ where: { id: linkId }, data: { tokenHashes: { push: linkHash(secret, link.user) } } })
  return count === 0 ? null : { token: `${linkId}.${secret}`, expiresAt: link.expiresAt, fullName: link.user.fullName }
}

/** Link còn dùng được ứng với mã, không thì 409 `link_expired`. */
export async function findLink(token: string, now = new Date()) {
  const [id = '', secret = ''] = token.split('.')
  const link = await db.passwordLink.findFirst({
    where: { id, expiresAt: { gt: now }, user: linkAllowedWhere(now) },
    select: { id: true, tokenHashes: true, user: { select: accountSelect } },
  })
  if (!link?.tokenHashes.includes(linkHash(secret, link.user))) throw linkExpired()
  return { id: link.id, user: link.user }
}
