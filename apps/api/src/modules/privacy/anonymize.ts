import { Prisma } from '../../db/generated/client.js'

// Ẩn danh đơn tuyển và lượt giữ chỗ của khách: giữ dòng để số liệu không đổi, thay phần nhận ra được người.
// Dùng cho tác vụ mỗi đêm (retention) và yêu cầu xóa của người ngoài CLB.

export const ERASED_NAME = 'Đã ẩn danh'
/** Đuôi `.invalid` không bao giờ là tên miền thật (RFC 2606); cũng là dấu nhận ra đơn đã ẩn danh. */
const ERASED_DOMAIN = '@an-danh.invalid'

export const applicationNotErased: Prisma.MembershipApplicationWhereInput = { applicantEmail: { not: { endsWith: ERASED_DOMAIN } } }
export const guestNotErased: Prisma.EventRegistrationWhereInput = {
  userId: null,
  OR: [{ guestEmail: { not: null } }, { guestPhone: { not: null } }, { guestStudentId: { not: null } }, { guestFullName: { not: ERASED_NAME } }],
}

/**
 * Email, MSSV, mã hồ sơ là cột bắt buộc và duy nhất nên thay bằng chữ theo id, không để trống. Đơn đã thành tài khoản giữ
 * họ tên và MSSV vì hồ sơ thành viên cũng có. Khoa, ngành, khóa giữ lại để thống kê.
 */
export async function anonymizeApplications(tx: Prisma.TransactionClient, ids: string[]) {
  if (ids.length === 0) return
  const byApplication = { applicationId: { in: ids } }
  await tx.$executeRaw`
    UPDATE membership_applications SET
      "applicantEmail" = 'an-danh-' || id || ${ERASED_DOMAIN},
      "profileCode" = 'an-danh-' || id,
      "applicantName" = CASE WHEN "convertedUserId" IS NULL THEN ${ERASED_NAME} ELSE "applicantName" END,
      "studentId" = CASE WHEN "convertedUserId" IS NULL THEN 'an-danh-' || id ELSE "studentId" END,
      "idempotencyKey" = NULL, "phoneNumber" = NULL, skills = NULL, experience = NULL, answers = NULL, "internalNote" = NULL,
      "updatedAt" = now() AT TIME ZONE 'UTC'
    WHERE id IN (${Prisma.join(ids)})`
  await tx.applicationStatusHistory.updateMany({ where: byApplication, data: { reason: null } })
  const interviews = await tx.interview.findMany({ where: byApplication, select: { id: true } })
  const interviewIds = interviews.map(({ id }) => id)
  await tx.interview.updateMany({ where: byApplication, data: { onlineUrl: null, inviteText: null, rescheduleReason: null, rescheduleRequest: null } })
  await tx.interviewAssessment.updateMany({ where: { interviewId: { in: interviewIds } }, data: { answers: Prisma.DbNull, comment: null } })
  await tx.recruitmentInvite.updateMany({ where: byApplication, data: { fullName: ERASED_NAME, phoneNumber: '' } })
  await tx.notificationDelivery.deleteMany({
    where: { OR: [{ refType: 'APPLICATION', refId: { in: ids } }, { refType: 'INTERVIEW', refId: { in: interviewIds } }] },
  })
  await tx.consentRecord.updateMany({ where: { subjectType: 'APPLICATION', subjectId: { in: ids }, revokedAt: null }, data: { revokedAt: new Date() } })
}

/** Có mặt hay không, loại khách, điểm thi và giải vẫn còn để đếm. Giấy của khách bị thu hồi vì trên giấy có tên. */
export async function anonymizeGuestRegistrations(tx: Prisma.TransactionClient, ids: string[]) {
  if (ids.length === 0) return
  const where = { id: { in: ids }, userId: null }
  const now = new Date()
  await tx.$executeRaw`UPDATE event_registrations SET "registrationCode" = 'an-danh-' || id WHERE "userId" IS NULL AND id IN (${Prisma.join(ids)})`
  // Buổi chưa diễn ra thì trả lại chỗ cho người khác.
  await tx.eventRegistration.updateMany({ where: { ...where, status: 'REGISTERED', event: { startAt: { gt: now } } }, data: { status: 'CANCELLED', cancelledAt: now } })
  await tx.eventRegistration.updateMany({
    where,
    data: {
      guestFullName: ERASED_NAME,
      guestEmail: null,
      guestStudentId: null,
      guestPhone: null,
      guestSchool: null,
      guestClass: null,
      answers: Prisma.DbNull,
      busyNote: null,
      appealNote: null,
      judgeAccount: null,
      teamName: null,
    },
  })
  await tx.certificate.updateMany({ where: { registrationId: { in: ids }, userId: null }, data: { recipientName: ERASED_NAME } })
  await tx.certificate.updateMany({ where: { registrationId: { in: ids }, userId: null, revokedAt: null }, data: { revokedAt: now } })
  await tx.notificationDelivery.deleteMany({ where: { refType: 'EVENT_REGISTRATION', refId: { in: ids } } })
  await tx.consentRecord.updateMany({ where: { subjectType: 'EVENT_REGISTRATION', subjectId: { in: ids }, revokedAt: null }, data: { revokedAt: now } })
}
