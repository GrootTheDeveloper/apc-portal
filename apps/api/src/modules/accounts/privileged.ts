import type { Prisma, Role } from '../../db/generated/client.js'
import { conflict } from '../../lib/errors.js'

// Vai trò đặc quyền và ngưỡng tối thiểu (RP-06, RP-07, RP-18). Dùng chung cho A5 (khóa, ngừng hoạt động),
// A6 (thu hồi vai trò) và A7 (bootstrap). Tách file riêng để test route có thể thay `assertPrivilegedMinimum`.

type Tx = Prisma.TransactionClient

export const PRIVILEGED: readonly Role[] = ['BOARD', 'TECH_ADMIN']
/** Vai đòi xác minh 2 bước. Tester không phải vai quản trị thật nên không tính vào số người tối thiểu, hết hạn là tắt. */
export const NEEDS_TWO_FACTOR: readonly Role[] = [...PRIVILEGED, 'TESTER']

/** Tên vai trò hiển thị trong thông báo lỗi và trên web. */
export const ROLE_LABEL: Record<Role, string> = {
  MEMBER: 'Thành viên',
  DEPARTMENT_MANAGER: 'Trưởng ban',
  BOARD: 'Ban Chủ nhiệm',
  TECH_ADMIN: 'Giữ quyền kỹ thuật',
  TESTER: 'Tester',
}

/**
 * Khoảng hiệu lực của một dòng user_roles: đã tới startsAt, chưa qua expiresAt. Riêng BOARD, TECH_ADMIN đang ACTIVE thì quá
 * hạn vẫn còn hiệu lực (RP-03): có người nhận rồi tác vụ `role-expiry` mới chuyển sang EXPIRED, để CLB không bao giờ mất
 * người quản trị chỉ vì quên giao vai.
 */
export const effectiveRoleWindow = (now: Date) => ({
  startsAt: { lte: now },
  OR: [{ expiresAt: null }, { expiresAt: { gt: now } }, { role: { in: [...PRIVILEGED] }, status: 'ACTIVE' as const }],
})

/** Điều kiện "vai trò đang có hiệu lực": ACTIVE và trong khoảng hiệu lực. */
export const activeRoleWhere = (now: Date) => ({ status: 'ACTIVE' as const, ...effectiveRoleWindow(now) })

/** Vai đòi xác minh 2 bước (BOARD, TECH_ADMIN, TESTER) đang hiệu lực hoặc chờ bật, còn trong hạn (RP-13). */
export const privilegedRoleWhere = (now: Date) => ({
  role: { in: [...NEEDS_TWO_FACTOR] },
  status: { in: ['ACTIVE' as const, 'PENDING' as const] },
  ...effectiveRoleWindow(now),
})

/**
 * Khóa advisory dùng chung cho MỌI thao tác làm thay đổi số người giữ vai trò đặc quyền (khóa, ngừng hoạt động,
 * cấp, thu hồi, thực hiện quyết định, bootstrap). Giữ đến hết transaction, nên các thao tác xếp hàng: ba BOARD
 * khóa chéo nhau cùng lúc thì người sau đếm lại sau khi người trước đã commit.
 */
export async function lockPrivilegedRoles(tx: Tx) {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('privileged-roles'))`
}

/**
 * Sau thao tác phải còn ít nhất 2 người KHÁC (tài khoản ACTIVE) giữ mỗi vai trò đặc quyền mà tài khoản này
 * đang giữ. Truyền `roles` để chỉ xét vai trò sắp bị thu hồi (A6). Không đạt → 409.
 */
export async function assertPrivilegedMinimum(tx: Tx, userId: string, roles: readonly Role[] = PRIVILEGED, now = new Date()) {
  await lockPrivilegedRoles(tx)
  const held = await tx.userRole.findMany({
    where: { userId, role: { in: roles.filter((role) => PRIVILEGED.includes(role)) }, ...activeRoleWhere(now) },
    select: { role: true },
    distinct: ['role'],
  })
  for (const { role } of held) {
    const others = await tx.userRole.findMany({
      where: { role, userId: { not: userId }, user: { status: 'ACTIVE' }, ...activeRoleWhere(now) },
      select: { userId: true },
      distinct: ['userId'],
    })
    if (others.length < 2) {
      throw conflict(`CLB cần còn ít nhất 2 bạn ${role === 'BOARD' ? 'trong Ban Chủ nhiệm' : 'giữ quyền kỹ thuật'}. Bạn giao vai cho người mới trước rồi quay lại nhé.`)
    }
  }
}
