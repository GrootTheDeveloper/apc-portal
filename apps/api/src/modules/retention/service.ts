import { db } from '../../db/client.js'
import type { Prisma } from '../../db/generated/client.js'
import { startOfVnDay } from '../../lib/vnTime.js'
import { AUDIT_ACTIONS, type AuditActionName, AuditCategory, AuditResult, audit } from '../audit/service.js'
import { anonymizeApplications, applicationNotErased, ERASED_NAME, guestNotErased } from '../privacy/anonymize.js'

// B7: hạn lưu giữ (PRD §10.5, §13.1). Đơn quá 12 tháng, lời mời hết hạn và tên trong danh sách nhắc được xử lý mỗi đêm
// (RP-20); các nhóm còn lại chỉ ĐẾM, không sửa.

const SERVICE = { service: 'retention' }
const DAY = 24 * 3600 * 1000
/** Báo trước chừng này ngày ở mục "Sắp tới hạn xóa". */
const SOON_DAYS = 30

/** Dời số năm; 29/02 thì lấy 28/02 (không tràn sang 01/03, tránh đếm sớm một ngày). */
export function shiftYears(value: Date, years: number) {
  const moved = new Date(value)
  moved.setUTCFullYear(moved.getUTCFullYear() + years)
  if (moved.getUTCMonth() !== value.getUTCMonth()) moved.setUTCDate(0)
  return moved
}

const graduated = { action: 'GRADUATE', appliedAt: { not: null } } satisfies Prisma.MemberStatusChangeWhereInput

/** Điều kiện hết hạn của từng nhóm trong bảng lưu giữ (PRD §10.5), bỏ qua dòng đã ẩn danh và người đã cho giữ liên hệ. */
async function expiredWhere(now: Date, client: Prisma.TransactionClient) {
  const yearAgo = shiftYears(now, -1)
  const kept = await client.consentRecord.findMany({
    where: { purpose: 'CONTACT_KEEP', revokedAt: null, subjectType: { in: ['USER', 'EVENT_REGISTRATION'] } },
    select: { subjectId: true },
  })
  const id = { notIn: kept.map(({ subjectId }) => subjectId) }
  const applications = { recruitmentRound: { closesAt: { lte: yearAgo } }, ...applicationNotErased }
  return {
    unsuccessfulApplications: { status: { in: ['WAITLISTED', 'REJECTED', 'WITHDRAWN'] }, ...applications },
    acceptedApplications: { status: 'ACCEPTED', ...applications },
    guestRegistrations: { id, event: { endAt: { lte: yearAgo } }, ...guestNotErased },
    inactiveAccounts: { id, status: 'INACTIVE', deactivatedAt: { lte: yearAgo }, OR: [{ contactEmail: { not: null } }, { phoneNumber: { not: null } }] },
    // Cựu thành viên còn tài khoản: tính từ ngày ra trường, cùng mốc với `clearExpiredContacts` (members).
    alumni: {
      id,
      memberStatus: 'ALUMNI',
      status: { not: 'INACTIVE' },
      statusChanges: { some: { ...graduated, effectiveAt: { lte: yearAgo } } },
      OR: [{ contactEmail: { not: null } }, { phoneNumber: { not: null } }],
    },
    // Người được mời mà không nộp đơn: hết hạn lời mời là hết lý do giữ tên và số.
    unusedInvites: { applicationId: null, expiresAt: { lte: now }, phoneNumber: { not: '' } },
  } satisfies {
    unsuccessfulApplications: Prisma.MembershipApplicationWhereInput
    acceptedApplications: Prisma.MembershipApplicationWhereInput
    guestRegistrations: Prisma.EventRegistrationWhereInput
    inactiveAccounts: Prisma.UserWhereInput
    alumni: Prisma.UserWhereInput
    unusedInvites: Prisma.RecruitmentInviteWhereInput
  }
}

/**
 * Số bản ghi hết hạn theo từng nhóm.
 * Tên khóa được ghi vào metadata của nhật ký: tránh các từ bị `cleanSensitiveData` lọc (answer, content, code...).
 */
export async function findExpired(now: Date, client: Prisma.TransactionClient = db) {
  const where = await expiredWhere(now, client)
  return {
    unsuccessfulApplications: await client.membershipApplication.count({ where: where.unsuccessfulApplications }),
    acceptedApplications: await client.membershipApplication.count({ where: where.acceptedApplications }),
    unusedInvites: await client.recruitmentInvite.count({ where: where.unusedInvites }),
    guestRegistrations: await client.eventRegistration.count({ where: where.guestRegistrations }),
    inactiveAccounts: await client.user.count({ where: where.inactiveAccounts }),
    emailDeliveries: await client.notificationDelivery.count({
      where: { createdAt: { lte: new Date(now.getTime() - 90 * DAY) } },
    }),
  }
}

/**
 * Những nhóm sẽ hết hạn trong 30 ngày tới hoặc đã hết hạn mà còn đó, gần nhất trước. Gộp theo đợt và theo buổi, chỉ nêu tên
 * người đã rời CLB hoặc ra trường vì Ban Chủ nhiệm cần biết hỏi ai.
 */
export async function listExpiring(now = new Date(), client: Prisma.TransactionClient = db) {
  const where = await expiredWhere(new Date(now.getTime() + SOON_DAYS * DAY), client)
  const [applications, guests, former] = await Promise.all([
    client.membershipApplication.groupBy({ by: ['recruitmentRoundId'], where: { OR: [where.unsuccessfulApplications, where.acceptedApplications] }, _count: true }),
    client.eventRegistration.groupBy({ by: ['eventId'], where: where.guestRegistrations, _count: true }),
    client.user.findMany({
      where: { OR: [where.inactiveAccounts, where.alumni] },
      select: { id: true, fullName: true, status: true, deactivatedAt: true, statusChanges: { where: graduated, orderBy: { effectiveAt: 'asc' }, take: 1, select: { effectiveAt: true } } },
    }),
  ])
  const [rounds, events] = await Promise.all([
    client.recruitmentRound.findMany({ where: { id: { in: applications.map((row) => row.recruitmentRoundId) } }, select: { id: true, title: true, closesAt: true } }),
    client.event.findMany({ where: { id: { in: guests.map((row) => row.eventId) } }, select: { id: true, title: true, endAt: true } }),
  ])
  return [
    ...rounds.map(({ id, title, closesAt }) => ({ kind: 'APPLICATIONS' as const, id, title, count: applications.find((row) => row.recruitmentRoundId === id)!._count, expiresAt: shiftYears(closesAt, 1) })),
    ...events.map(({ id, title, endAt }) => ({ kind: 'GUESTS' as const, id, title, count: guests.find((row) => row.eventId === id)!._count, expiresAt: shiftYears(endAt, 1) })),
    ...former.map(({ id, fullName, status, deactivatedAt, statusChanges }) => ({
      kind: 'FORMER_MEMBER' as const,
      id,
      title: fullName,
      count: 1,
      expiresAt: shiftYears(status === 'INACTIVE' ? deactivatedAt! : statusChanges[0]!.effectiveAt, 1),
    })),
  ].sort((a, b) => a.expiresAt.getTime() - b.expiresAt.getTime() || a.id.localeCompare(b.id))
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

/** Hôm nay (giờ Việt Nam) tác vụ này đã ghi nhật ký chưa. Tác vụ khác cũng ghi `retention.run` nên xét cả tên tác vụ. */
async function ranToday(action: AuditActionName, now: Date, client: Prisma.TransactionClient) {
  return (await client.auditLog.findFirst({ where: { action, serviceName: SERVICE.service, createdAt: { gte: startOfVnDay(now) } }, select: { id: true } })) !== null
}

/**
 * Một lượt của `startJob('retention-dry-run', ...)`: gọi mỗi giờ nhưng chỉ chạy khi hôm nay chưa có dòng nhật ký. Hẹn thẳng
 * 24 giờ thì API khởi động lại mỗi ngày sẽ không bao giờ tới lượt.
 */
export async function runDailyRetentionDryRun(now = new Date(), client: Prisma.TransactionClient = db) {
  return (await ranToday(AUDIT_ACTIONS.RETENTION_DRY_RUN, now, client)) ? null : runRetentionDryRun(now, client)
}

/**
 * Ẩn danh đơn quá hạn và lời mời hết hạn, xóa hẳn tên trong danh sách nhắc đã nhắn từ hôm trước, rồi ghi một dòng nhật ký chỉ
 * có số lượng (DATA-05, RP-20). Dòng đã ẩn danh không khớp điều kiện nữa nên chạy lại không sao.
 */
export async function runRetention(now: Date, tx: Prisma.TransactionClient) {
  const where = await expiredWhere(now, tx)
  const applications = await tx.membershipApplication.findMany({ where: { OR: [where.unsuccessfulApplications, where.acceptedApplications] }, select: { id: true } })
  await anonymizeApplications(tx, applications.map(({ id }) => id))
  const invites = await tx.recruitmentInvite.updateMany({ where: where.unusedInvites, data: { fullName: ERASED_NAME, phoneNumber: '' } })

  const contacted = await tx.recruitmentReminder.findMany({ where: { contactedAt: { lt: startOfVnDay(now) } }, select: { id: true } })
  const reminderIds = contacted.map(({ id }) => id)
  await tx.consentRecord.updateMany({ where: { subjectType: 'RECRUITMENT_REMINDER', subjectId: { in: reminderIds }, revokedAt: null }, data: { revokedAt: now } })
  const reminders = await tx.recruitmentReminder.deleteMany({ where: { id: { in: reminderIds } } })

  const counts = { applications: applications.length, invites: invites.count, reminders: reminders.count }
  await audit(
    SERVICE,
    { action: AUDIT_ACTIONS.RETENTION_RUN, targetType: 'RETENTION', category: AuditCategory.OPERATIONS, result: AuditResult.SUCCESS, metadata: counts },
    tx,
  )
  return counts
}

/**
 * Một lượt của `startJob('retention', ...)`: lượt đầu tiên sau 0 giờ Việt Nam mỗi ngày. Tất cả trong một transaction, có khóa
 * nên hai bản API chạy cùng lúc cũng chỉ một bản làm.
 */
export async function runDailyRetention(now = new Date(), client?: Prisma.TransactionClient) {
  const run = async (tx: Prisma.TransactionClient) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('retention'))`
    return (await ranToday(AUDIT_ACTIONS.RETENTION_RUN, now, tx)) ? null : runRetention(now, tx)
  }
  return client ? run(client) : db.$transaction(run, { timeout: 60_000 })
}
