import { db } from '../../db/client.js'
import type { Prisma } from '../../db/generated/client.js'
import { AUDIT_ACTIONS, AuditCategory, AuditResult, audit } from '../audit/service.js'

// B7 — chạy thử retention (PRD §10.5, §13.1): chỉ ĐẾM bản ghi hết hạn lưu giữ, không sửa/xóa dữ liệu nghiệp vụ.

const SERVICE = { service: 'retention' }
const HOUR = 3600 * 1000
const DAY = 24 * HOUR

/** Lùi 12 tháng; 29/02 lùi về 28/02 (không tràn sang 01/03, tránh đếm sớm một ngày). */
function twelveMonthsBefore(now: Date) {
  const cutoff = new Date(now)
  cutoff.setUTCFullYear(cutoff.getUTCFullYear() - 1)
  if (cutoff.getUTCMonth() !== now.getUTCMonth()) cutoff.setUTCDate(0)
  return cutoff
}

/**
 * Số bản ghi hết hạn theo từng nhóm của bảng lưu giữ (PRD §10.5).
 * Tên khóa được ghi vào metadata của nhật ký: tránh các từ bị `cleanSensitiveData` lọc (answer, content, code...).
 */
export async function findExpired(now: Date, client: Prisma.TransactionClient = db) {
  const yearAgo = twelveMonthsBefore(now)
  const closedRound = { recruitmentRound: { closesAt: { lte: yearAgo } } }
  return {
    unsuccessfulApplications: await client.membershipApplication.count({
      where: { status: { in: ['WAITLISTED', 'REJECTED', 'WITHDRAWN'] }, ...closedRound },
    }),
    acceptedApplications: await client.membershipApplication.count({ where: { status: 'ACCEPTED', ...closedRound } }),
    // Người được mời mà không nộp đơn: hết hạn lời mời là hết lý do giữ tên và số.
    unusedInvites: await client.recruitmentInvite.count({ where: { applicationId: null, expiresAt: { lte: now } } }),
    guestRegistrations: await client.eventRegistration.count({
      where: { userId: null, event: { endAt: { lte: yearAgo } } },
    }),
    inactiveAccounts: await client.user.count({ where: { status: 'INACTIVE', deactivatedAt: { lte: yearAgo } } }),
    emailDeliveries: await client.notificationDelivery.count({
      where: { createdAt: { lte: new Date(now.getTime() - 90 * DAY) } },
    }),
  }
}

/** Đếm rồi ghi một dòng nhật ký tổng hợp (DATA-08). Dùng cho lệnh `retention:dry-run` và tác vụ hằng ngày. */
export async function runRetentionDryRun(now = new Date(), client: Prisma.TransactionClient = db) {
  const counts = await findExpired(now, client)
  await audit(
    SERVICE,
    {
      action: AUDIT_ACTIONS.RETENTION_DRY_RUN,
      targetType: 'RETENTION',
      category: AuditCategory.OPERATIONS,
      result: AuditResult.SUCCESS,
      metadata: counts,
    },
    client,
  )
  return counts
}

/**
 * Một lượt của `startJob('retention-dry-run', ...)`: gọi mỗi giờ nhưng chỉ chạy khi hôm nay (giờ Việt Nam) chưa có
 * dòng nhật ký. Hẹn thẳng 24 giờ thì API khởi động lại mỗi ngày sẽ không bao giờ tới lượt.
 */
export async function runDailyRetentionDryRun(now = new Date(), client: Prisma.TransactionClient = db) {
  const vnOffset = 7 * HOUR
  const startOfVnDay = new Date(Math.floor((now.getTime() + vnOffset) / DAY) * DAY - vnOffset)
  const done = await client.auditLog.findFirst({
    where: { action: AUDIT_ACTIONS.RETENTION_DRY_RUN, createdAt: { gte: startOfVnDay } },
    select: { id: true },
  })
  return done ? null : runRetentionDryRun(now, client)
}
