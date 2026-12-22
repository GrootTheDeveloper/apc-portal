import { db } from '../../db/client.js'
import type { DataScope } from '../../db/generated/client.js'
import { answerText, type Question } from '../../lib/questions.js'

/**
 * Dữ liệu cá nhân của một thành viên dạng dọc (nhóm, mục, trường, giá trị) cho `createExport`.
 * Chọn từng cột bằng `select` để không lọt mật khẩu băm, secret TOTP, mã khôi phục, token phiên, mã tra cứu,
 * ghi chú nội bộ hay tên người xử lý.
 */
export async function personalDataRows(userId: string, scopes: readonly DataScope[]) {
  const rows: Record<string, unknown>[] = []
  const add = (group: string, item: string, fields: Record<string, unknown>) => {
    for (const [field, value] of Object.entries(fields)) {
      rows.push({ 'Nhóm': group, 'Mục': item, 'Trường': field, 'Giá trị': Array.isArray(value) ? value.join(', ') : value })
    }
  }

  if (scopes.includes('PROFILE')) {
    const user = await db.user.findUniqueOrThrow({
      where: { id: userId },
      select: {
        username: true,
        email: true,
        contactEmail: true,
        status: true,
        fullName: true,
        studentId: true,
        faculty: true,
        major: true,
        cohort: true,
        avatarUrl: true,
        coverUrl: true,
        phoneNumber: true,
        showZalo: true,
        className: true,
        tagline: true,
        bio: true,
        linkUrl: true,
        joinedAt: true,
        skills: true,
        interestAreas: true,
        memberStatus: true,
        createdAt: true,
        department: { select: { name: true } },
        roles: {
          select: { role: true, status: true, startsAt: true, expiresAt: true, department: { select: { name: true } } },
          orderBy: { startsAt: 'asc' },
        },
      },
    })
    add('Hồ sơ', 'Tài khoản', {
      'Tên đăng nhập': user.username,
      'Email tài khoản': user.email,
      'Trạng thái tài khoản': user.status,
      'Ngày tạo': user.createdAt,
    })
    add('Hồ sơ', 'Thành viên', {
      'Họ tên': user.fullName,
      'MSSV': user.studentId,
      'Khoa': user.faculty,
      'Ngành': user.major,
      'Niên khóa': user.cohort,
      'Lớp': user.className,
      'Ngày vào CLB': user.joinedAt,
      'Ban': user.department?.name,
      'Trạng thái thành viên': user.memberStatus,
      'Email liên hệ': user.contactEmail,
      'Số điện thoại': user.phoneNumber,
      'Chia sẻ số Zalo với CLB': user.showZalo ? 'Có' : 'Không',
      'Một câu về mình': user.tagline,
      'Kể thêm về mình': user.bio,
      'Link cá nhân': user.linkUrl,
      'Ảnh đại diện': user.avatarUrl,
      'Ảnh bìa': user.coverUrl,
      'Kỹ năng': user.skills,
      'Lĩnh vực quan tâm': user.interestAreas,
    })
    for (const role of user.roles) {
      add('Vai trò', role.role, {
        'Ban': role.department?.name,
        'Trạng thái': role.status,
        'Bắt đầu': role.startsAt,
        'Hết hạn': role.expiresAt,
      })
    }
  }

  if (scopes.includes('ACTIVITY')) {
    const registrations = await db.eventRegistration.findMany({
      where: { userId },
      orderBy: { registeredAt: 'asc' },
      select: {
        status: true,
        attendanceStatus: true,
        registeredAt: true,
        cancelledAt: true,
        checkedInAt: true,
        busyReason: true,
        busyNote: true,
        appealNote: true,
        event: { select: { title: true, startAt: true } },
      },
    })
    for (const item of registrations) {
      add('Sự kiện', item.event.title, {
        'Bắt đầu': item.event.startAt,
        'Trạng thái đăng ký': item.status,
        'Điểm danh': item.attendanceStatus,
        'Đăng ký lúc': item.registeredAt,
        'Hủy lúc': item.cancelledAt,
        'Giờ vào': item.checkedInAt,
        'Lý do báo bận': item.busyReason,
        'Lời nhắn báo bận': item.busyNote,
        'Lời báo bị ghi vắng': item.appealNote,
      })
    }
    const certificates = await db.certificate.findMany({
      where: { userId },
      orderBy: { issuedAt: 'asc' },
      select: { code: true, recipientName: true, roleLabel: true, issuedAt: true, revokedAt: true, registration: { select: { event: { select: { title: true } } } } },
    })
    for (const item of certificates) {
      add('Giấy xác nhận', item.registration?.event.title ?? 'Thời gian và vai trò', {
        'Mã kiểm tra': item.code,
        'Tên in trên giấy': item.recipientName,
        'Vai trò': item.roleLabel,
        'Ngày cấp': item.issuedAt,
        'Thu hồi lúc': item.revokedAt,
      })
    }
    const projects = await db.projectMember.findMany({
      where: { userId },
      orderBy: { createdAt: 'asc' },
      select: { createdAt: true, project: { select: { title: true } } },
    })
    for (const item of projects) add('Dự án', item.project.title, { 'Tham gia từ': item.createdAt })
  }

  // Chỉ hồ sơ đã chuyển thành tài khoản này. Không ghép theo email/MSSV vì người nộp đơn tự khai, chưa xác minh.
  const application = await db.membershipApplication.findUnique({
    where: { convertedUserId: userId },
    select: {
      id: true,
      applicantName: true,
      applicantEmail: true,
      studentId: true,
      faculty: true,
      major: true,
      cohort: true,
      phoneNumber: true,
      skills: true,
      experience: true,
      answers: true,
      status: true,
      submittedAt: true,
      desiredDepartment: { select: { name: true } },
      recruitmentRound: { select: { title: true, questions: true } },
    },
  })

  if (application && scopes.includes('RECRUITMENT')) {
    const round = application.recruitmentRound
    add('Hồ sơ ứng tuyển', round.title, {
      'Họ tên': application.applicantName,
      'Email': application.applicantEmail,
      'MSSV': application.studentId,
      'Khoa': application.faculty,
      'Ngành': application.major,
      'Niên khóa': application.cohort,
      'Số Zalo': application.phoneNumber,
      'Ban mong muốn': application.desiredDepartment?.name,
      'Kỹ năng': application.skills,
      'Kinh nghiệm': application.experience,
      'Trạng thái': application.status,
      'Nộp lúc': application.submittedAt,
    })
    const questions = (Array.isArray(round.questions) ? round.questions : []) as Question[]
    for (const [questionId, answer] of Object.entries((application.answers ?? {}) as Record<string, unknown>)) {
      const question = questions.find((item) => item.id === questionId)
      add('Câu trả lời ứng tuyển', round.title, {
        [question?.label ?? questionId]: answerText(question, answer),
      })
    }
  }

  if (scopes.includes('CONSENT')) {
    const consents = await db.consentRecord.findMany({
      where: {
        OR: [
          { subjectType: 'USER', subjectId: userId },
          ...(application ? [{ subjectType: 'APPLICATION' as const, subjectId: application.id }] : []),
        ],
      },
      orderBy: { grantedAt: 'asc' },
    })
    for (const item of consents) {
      add('Đồng ý', item.purpose, {
        'Áp dụng cho': item.targetType ? `${item.targetType} ${item.targetId}` : 'Chung',
        'Phiên bản chính sách': item.policyVersion,
        'Đồng ý lúc': item.grantedAt,
        'Thu hồi lúc': item.revokedAt,
      })
    }
  }

  return rows
}
