import { randomBytes } from 'node:crypto'

import { db } from '../apps/api/src/db/client.js'
import { hashToken } from '../apps/api/src/modules/auth/session.js'

/** Mở phiên cho tài khoản mẫu, coi như đã nhập mã 2 lớp. Trả giá trị cookie `apc_session`. Chỉ chạy trên database `_l`. */
export async function openSession(username: string) {
  if (!new URL(process.env.DATABASE_URL ?? 'postgresql://khong-co/khong-co').pathname.endsWith('_l')) throw new Error('Chỉ đo trên database có tên kết thúc bằng "_l".')
  const token = randomBytes(32).toString('base64url')
  const { id } = await db.user.findUniqueOrThrow({ where: { username } })
  await db.session.create({ data: { userId: id, tokenHash: hashToken(token), twoFactorVerified: true } })
  return token
}
