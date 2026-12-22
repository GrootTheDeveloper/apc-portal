import { db } from '../src/db/client.js'
import { privilegedRoleWhere } from '../src/modules/accounts/privileged.js'
import { hashToken } from '../src/modules/auth/session.js'

/**
 * Test đăng nhập BOARD/TECH_ADMIN bằng mật khẩu chỉ nhận phiên chưa qua 2 lớp (B3). Module không kiểm 2 lớp gọi hàm
 * này để coi tài khoản đặc quyền như đã bật và phiên như đã nhập mã; luồng thật được test ở auth/twoFactor.test.ts.
 */
export async function passTwoFactor(token: string) {
  if (!token) return token
  const { userId } = await db.session.update({ where: { tokenHash: hashToken(token) }, data: { twoFactorVerified: true }, select: { userId: true } })
  await db.user.updateMany({ where: { id: userId, totpEnabledAt: null, roles: { some: privilegedRoleWhere(new Date()) } }, data: { totpEnabledAt: new Date() } })
  return token
}
