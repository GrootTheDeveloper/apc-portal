import { db } from '../../db/client.js'
import type { Prisma } from '../../db/generated/client.js'
import { AUDIT_ACTIONS, AuditCategory, AuditResult, audit } from '../audit/service.js'
import { enqueueEmail } from '../email/service.js'
import { PRIVILEGED, activeRoleWhere, lockPrivilegedRoles } from './privileged.js'

// O6 — tác vụ `role-expiry` (chạy mỗi giờ): chuyển vai trò quá hạn sang EXPIRED và cảnh báo vai trò đặc quyền
// sắp hết hạn trước 30 ngày và 7 ngày (RP-03, ADM-08, AC-RBAC-06). Vai trò đặc quyền quá hạn mà chưa có người nhận thì để nguyên.

const SERVICE = { service: 'role-expiry' }
const DAY = 24 * 3600 * 1000
const WARN_WINDOW_DAYS = 30

const warnUntil = (now: Date) => new Date(now.getTime() + WARN_WINDOW_DAYS * DAY)

/** Mọi dòng vai trò đặc quyền từng có (mỗi nhiệm kỳ vài dòng), đủ để biết ai đã thay ai. */
const privilegedRows = (client: Prisma.TransactionClient) =>
  client.userRole.findMany({
    where: { role: { in: [...PRIVILEGED] } },
    select: {
      id: true,
      userId: true,
      role: true,
      position: true,
      status: true,
      startsAt: true,
      expiresAt: true,
      createdAt: true,
      updatedAt: true,
      user: { select: { status: true, username: true, fullName: true } },
    },
    orderBy: [{ expiresAt: 'asc' }, { id: 'asc' }],
  })
type PrivilegedRow = Awaited<ReturnType<typeof privilegedRows>>[number]

/**
 * Đã có người nhận vai này chưa (RP-03): tài khoản KHÁC đang hoạt động, giữ cùng vai (cùng ghế, nếu dòng này có ghế), được
 * giao SAU và còn hạn lâu hơn. Vai còn chờ bật 2 bước chưa tính là đã nhận. Mỗi người nhận chỉ thay một người: hai bạn giữ
 * quyền kỹ thuật cùng hết hạn mà mới giao cho một bạn thì chỉ một dòng được tắt.
 */
export function hasSuccessor(row: PrivilegedRow, all: readonly PrivilegedRow[], now: Date): boolean {
  const seat = all.filter((other) => other.role === row.role && (row.position === null || other.position === row.position))
  const until = Math.max(now.getTime(), row.expiresAt?.getTime() ?? Infinity)
  const received = seat
    .filter(
      (next) =>
        next.userId !== row.userId &&
        next.status === 'ACTIVE' &&
        next.user.status === 'ACTIVE' &&
        next.startsAt <= now &&
        next.createdAt > row.createdAt &&
        (next.expiresAt === null || next.expiresAt.getTime() > until),
    )
    .map((next) => next.createdAt.getTime())
  if (received.length === 0) return false
  const since = Math.min(...received)
  const replaced = seat.filter((old) => (old.status === 'EXPIRED' || old.status === 'REVOKED') && old.updatedAt.getTime() >= since)
  return received.length > replaced.length
}

/** Vai trò đặc quyền quá hạn mà chưa ai nhận thì không tắt. Xếp hàng với mọi thao tác giao, gỡ vai. */
async function mayExpire(tx: Prisma.TransactionClient, row: { id: string; role: string; status: string }, now: Date) {
  // Vai còn chờ bật 2 bước chưa từng có quyền nên không cần người nhận thay.
  if (row.role === 'DEPARTMENT_MANAGER' || row.status === 'PENDING') return true
  await lockPrivilegedRoles(tx)
  const all = await privilegedRows(tx)
  const current = all.find((item) => item.id === row.id)
  return !!current && hasSuccessor(current, all, now)
}

/** ACTIVE hoặc PENDING quá hạn → EXPIRED. Cập nhật có điều kiện nên hai lượt chạy song song không audit trùng. */
async function expireOverdueRoles(now: Date, only?: string[]) {
  const overdue = await db.userRole.findMany({
    where: { status: { in: ['ACTIVE', 'PENDING'] }, expiresAt: { lte: now }, ...(only ? { id: { in: only } } : {}) },
    select: { id: true, userId: true, role: true, status: true, expiresAt: true, updatedAt: true },
    orderBy: [{ expiresAt: 'asc' }, { id: 'asc' }],
  })
  let expired = 0
  for (const row of overdue) {
    await db.$transaction(async (tx) => {
      if (!(await mayExpire(tx, row, now))) return
      const { count } = await tx.userRole.updateMany({
        where: { id: row.id, status: row.status, expiresAt: { lte: now } },
        // Giữ `updatedAt` cũ cho dòng chưa từng có quyền, để `hasSuccessor` không đếm nhầm là đã có người được thay.
        data: { status: 'EXPIRED', ...(row.status === 'PENDING' ? { updatedAt: row.updatedAt } : {}) },
      })
      if (count === 0) return
      expired++
      await audit(
        SERVICE,
        {
          action: AUDIT_ACTIONS.ROLE_EXPIRE,
          targetType: 'USER_ROLE',
          targetId: row.id,
          category: AuditCategory.SECURITY,
          result: AuditResult.SUCCESS,
          metadata: { userId: row.userId, role: row.role, expiresAt: row.expiresAt },
        },
        tx,
      )
    })
  }
  return expired
}

/** Gửi cảnh báo mốc 30/7 ngày: mỗi mốc một lần cho mỗi dòng (theo warnedLevel + warnedForExpiresAt). */
async function warnExpiringRoles(now: Date, only?: string[]) {
  const rows = await db.userRole.findMany({
    where: {
      status: 'ACTIVE',
      role: { in: [...PRIVILEGED] },
      expiresAt: { gt: now, lte: warnUntil(now) },
      ...(only ? { id: { in: only } } : {}),
    },
    select: { id: true, expiresAt: true, user: { select: { email: true } } },
  })
  let warned = 0
  for (const row of rows) {
    const expiresAt = row.expiresAt!
    const level = expiresAt.getTime() - now.getTime() <= 7 * DAY ? 7 : 30
    await db.$transaction(async (tx) => {
      // Chưa báo (hoặc đã gia hạn: expiresAt khác lúc báo) hoặc mới báo mốc lớn hơn → nhận mốc này, đúng một lượt thắng.
      const { count } = await tx.userRole.updateMany({
        where: {
          id: row.id,
          status: 'ACTIVE',
          expiresAt,
          OR: [{ warnedForExpiresAt: null }, { warnedForExpiresAt: { not: expiresAt } }, { warnedLevel: { gt: level } }],
        },
        data: { warnedLevel: level, warnedForExpiresAt: expiresAt },
      })
      if (count === 0) return
      const boards = await tx.user.findMany({
        where: { status: 'ACTIVE', roles: { some: { role: 'BOARD', ...activeRoleWhere(now) } } },
        select: { email: true },
      })
      const recipients = new Set([row.user.email, ...boards.map((board) => board.email)])
      for (const to of recipients) await enqueueEmail(tx, { type: 'ROLE_EXPIRING', to, refType: 'USER_ROLE', refId: row.id })
      warned++
    })
  }
  return warned
}

/**
 * Một lượt của `startJob('role-expiry', ...)`. Test truyền `now` và `only` (id các dòng test tạo) để không chạm
 * vào vai trò thật trong DB dùng chung khi giả lập thời điểm ở tương lai.
 */
export async function runRoleExpiry(now = new Date(), only?: string[]) {
  const expired = await expireOverdueRoles(now, only)
  const warned = await warnExpiringRoles(now, only)
  return { expired, warned }
}

/**
 * Vai trò đặc quyền cần người nhận: ACTIVE, đã quá hạn (`overdue`) hoặc hết hạn trong 30 ngày, và chưa có người nhận
 * (AC-RBAC-06). Dời hạn ra xa hơn 30 ngày thì dòng tự rời danh sách.
 */
export async function listExpiringRoles(now = new Date()) {
  const all = await privilegedRows(db)
  return all
    .filter((row) => row.status === 'ACTIVE' && row.expiresAt !== null && row.expiresAt <= warnUntil(now) && !hasSuccessor(row, all, now))
    .map((row) => ({
      id: row.id,
      userId: row.userId,
      username: row.user.username,
      fullName: row.user.fullName,
      role: row.role,
      expiresAt: row.expiresAt!.toISOString(),
      overdue: row.expiresAt! <= now,
    }))
}
