import { db } from '../../db/client.js'
import type { DataScope, Prisma } from '../../db/generated/client.js'
import { answerText, type Question } from '../../lib/questions.js'

// Dữ liệu cá nhân dạng dọc (nhóm, mục, trường, giá trị) cho `createExport`. Chọn từng cột bằng `select` để không lọt mật khẩu
// băm, secret TOTP, mã khôi phục, token phiên, mã tra cứu hay tên người xử lý. Phiếu phỏng vấn, đánh giá và ghi chú của Ban Chủ
// nhiệm chỉ nói là có bao nhiêu, không kèm nội dung. Thêm bảng, cột mới có dữ liệu cá nhân thì thêm vào đây.

type Add = (group: string, item: string, fields: Record<string, unknown>) => void

function sheet() {
  const rows: Record<string, unknown>[] = []
  const add: Add = (group, item, fields) => {
    for (const [field, value] of Object.entries(fields)) {
      rows.push({ 'Nhóm': group, 'Mục': item, 'Trường': field, 'Giá trị': Array.isArray(value) ? value.join(', ') : value })
    }
  }
  return { rows, add }
}

/** Bỏ những ô không có gì, cho các bảng nhiều cột hiếm khi điền. */
const filled = (fields: Record<string, unknown>) =>
  Object.fromEntries(Object.entries(fields).filter(([, value]) => value !== null && value !== undefined && value !== '' && !(Array.isArray(value) && value.length === 0)))

function addAnswers(add: Add, group: string, item: string, rawQuestions: unknown, answers: unknown) {
  const questions = (Array.isArray(rawQuestions) ? rawQuestions : []) as Question[]
  for (const [questionId, answer] of Object.entries((answers ?? {}) as Record<string, unknown>)) {
    const question = questions.find((entry) => entry.id === questionId)
    add(group, item, { [question?.label ?? questionId]: answerText(question, answer) })
  }
}

const applicationSelect = {
  id: true,
  applicantName: true,
  applicantEmail: true,
  phoneNumber: true,
  studentId: true,
  faculty: true,
  major: true,
  cohort: true,
  skills: true,
  experience: true,
  answers: true,
  status: true,
  submittedAt: true,
  offerReply: true,
  offerRepliedAt: true,
  desiredDepartment: { select: { name: true } },
  recruitmentRound: { select: { title: true, questions: true } },
  interviews: {
    select: { startAt: true, mode: true, location: true, status: true, rescheduleRequest: true, _count: { select: { assessments: { where: { submittedAt: { not: null } } } } } },
    orderBy: { startAt: 'asc' },
  },
} satisfies Prisma.MembershipApplicationSelect

function addApplication(add: Add, application: Prisma.MembershipApplicationGetPayload<{ select: typeof applicationSelect }>) {
  const round = application.recruitmentRound
  add('Đơn tuyển', round.title, {
    'Họ tên': application.applicantName,
    'Email': application.applicantEmail,
    'Số Zalo': application.phoneNumber,
    'MSSV': application.studentId,
    'Khoa': application.faculty,
    'Ngành': application.major,
    'Khóa': application.cohort,
    'Ban mong muốn': application.desiredDepartment?.name,
    'Kỹ năng': application.skills,
    'Kinh nghiệm': application.experience,
    'Trạng thái': application.status,
    'Nộp lúc': application.submittedAt,
    ...filled({ 'Trả lời lời mời': application.offerReply, 'Trả lời lúc': application.offerRepliedAt }),
  })
  addAnswers(add, 'Câu trả lời trong đơn', round.title, round.questions, application.answers)
  for (const interview of application.interviews) {
    add('Phỏng vấn', round.title, {
      ...filled({ 'Giờ hẹn': interview.startAt, 'Hình thức': interview.mode, 'Nơi gặp': interview.location, 'Trạng thái': interview.status, 'Lời xin đổi giờ': interview.rescheduleRequest }),
      'Số phiếu phỏng vấn tụi mình đang giữ': interview._count.assessments,
    })
  }
}

const certificateSelect = {
  code: true,
  kind: true,
  recipientName: true,
  roleLabel: true,
  issuedAt: true,
  revokedAt: true,
  registration: { select: { event: { select: { title: true } } } },
} satisfies Prisma.CertificateSelect

function addCertificate(add: Add, certificate: Prisma.CertificateGetPayload<{ select: typeof certificateSelect }>) {
  add('Giấy xác nhận', certificate.registration?.event.title ?? (certificate.kind === 'PRAISE' ? 'Giấy khen' : 'Thời gian và vai trò'), {
    'Mã kiểm tra': certificate.code,
    'Loại': certificate.kind,
    'Tên in trên giấy': certificate.recipientName,
    ...filled({ 'Vai trò': certificate.roleLabel, 'Ngày cấp': certificate.issuedAt, 'Thu hồi lúc': certificate.revokedAt }),
  })
}

const registrationSelect = {
  status: true,
  attendanceStatus: true,
  registeredAt: true,
  cancelledAt: true,
  checkedInAt: true,
  guestFullName: true,
  guestEmail: true,
  guestPhone: true,
  guestStudentId: true,
  guestKind: true,
  guestSchool: true,
  guestClass: true,
  guestCohort: true,
  guestFaculty: true,
  answers: true,
  noPhoto: true,
  roleLabel: true,
  busyReason: true,
  busyNote: true,
  appealNote: true,
  surveyAnswered: true,
  judgeAccount: true,
  teamName: true,
  prize: { select: { name: true } },
  scores: { select: { round: true, points: true, seconds: true }, orderBy: { round: 'asc' } },
  event: { select: { title: true, startAt: true, questions: true } },
} satisfies Prisma.EventRegistrationSelect

function addRegistration(add: Add, item: Prisma.EventRegistrationGetPayload<{ select: typeof registrationSelect }>) {
  add('Sự kiện', item.event.title, {
    'Bắt đầu': item.event.startAt,
    'Trạng thái giữ chỗ': item.status,
    'Điểm danh': item.attendanceStatus,
    'Giữ chỗ lúc': item.registeredAt,
    'Hủy lúc': item.cancelledAt,
    ...filled({
      'Vào lúc': item.checkedInAt,
      'Họ tên': item.guestFullName,
      'Email': item.guestEmail,
      'Số Zalo': item.guestPhone,
      'MSSV': item.guestStudentId,
      'Bạn là': item.guestKind,
      'Trường': item.guestSchool,
      'Lớp': item.guestClass,
      'Khóa': item.guestCohort,
      'Khoa': item.guestFaculty,
      'Không muốn lên ảnh': item.noPhoto ? 'Có' : null,
      'Vai trên giấy': item.roleLabel,
      'Lý do báo bận': item.busyReason,
      'Lời nhắn báo bận': item.busyNote,
      'Lời báo điểm danh sai': item.appealNote,
      'Tài khoản máy chấm': item.judgeAccount,
      'Tên đội': item.teamName,
      'Giải': item.prize?.name,
      'Khảo sát': item.surveyAnswered ? 'Đã trả lời. Câu trả lời được lưu ẩn danh nên không tách ra được.' : null,
    }),
    ...Object.fromEntries(item.scores.map((score) => [`Điểm vòng ${score.round}`, `${score.points} điểm, ${score.seconds} giây`])),
  })
  addAnswers(add, 'Câu trả lời khi giữ chỗ', item.event.title, item.event.questions, item.answers)
}

const contactSelect = {
  fullName: true,
  groups: true,
  email: true,
  otherEmails: true,
  phoneNumber: true,
  affiliation: true,
  cohort: true,
  major: true,
  graduatedYear: true,
  pastRole: true,
  currentJob: true,
  currentCity: true,
  quote: true,
  helpWith: true,
  note: true,
  invitedAt: true,
  doNotContactAt: true,
  events: { select: { part: true, event: { select: { title: true } } } },
} satisfies Prisma.ContactSelect

function addContact(add: Add, contact: Prisma.ContactGetPayload<{ select: typeof contactSelect }>) {
  add('Liên hệ', contact.fullName, filled({
    'Nhóm': contact.groups,
    'Email': contact.email,
    'Email khác': contact.otherEmails,
    'Số Zalo': contact.phoneNumber,
    'Trường, đơn vị': contact.affiliation,
    'Khóa': contact.cohort,
    'Ngành': contact.major,
    'Năm ra trường': contact.graduatedYear,
    'Từng làm ở APC': contact.pastRole,
    'Đang làm': contact.currentJob,
    'Đang ở': contact.currentCity,
    'Lời nhắn': contact.quote,
    'Có thể giúp': contact.helpWith,
    'Góp mặt ở': contact.events.map(({ part, event }) => `${event.title} (${part})`),
    'Được mời nộp đơn lúc': contact.invitedAt,
    'Nhờ đừng liên hệ từ': contact.doNotContactAt,
    'Ghi chú của tụi mình': contact.note ? 'Có' : null,
  }))
}

type ConsentSubject = Pick<Prisma.ConsentRecordWhereInput, 'subjectType' | 'subjectId'>

async function addConsents(add: Add, subjects: ConsentSubject[]) {
  const consents = await db.consentRecord.findMany({ where: { OR: subjects }, orderBy: { grantedAt: 'asc' } })
  for (const item of consents) {
    add('Đồng ý', item.purpose, {
      'Áp dụng cho': item.targetType ? `${item.targetType} ${item.targetId}` : 'Chung',
      'Phiên bản chính sách': item.policyVersion,
      'Đồng ý lúc': item.grantedAt,
      'Thu hồi lúc': item.revokedAt,
      ...filled({ 'Cách xin đồng ý': item.evidence }),
    })
  }
}

/** Id các bản ghi của một người ngoài CLB, xem `findOutsiderRecords`. */
export type OutsiderIds = Record<'applications' | 'registrations' | 'contacts' | 'reminders' | 'invites', string[]>

export async function outsiderDataRows(ids: OutsiderIds) {
  const { rows, add } = sheet()
  const [applications, registrations, certificates, contacts, reminders, invites] = await Promise.all([
    db.membershipApplication.findMany({ where: { id: { in: ids.applications } }, select: applicationSelect, orderBy: { submittedAt: 'asc' } }),
    db.eventRegistration.findMany({ where: { id: { in: ids.registrations } }, select: registrationSelect, orderBy: { registeredAt: 'asc' } }),
    db.certificate.findMany({ where: { registrationId: { in: ids.registrations } }, select: certificateSelect, orderBy: { issuedAt: 'asc' } }),
    db.contact.findMany({ where: { id: { in: ids.contacts } }, select: contactSelect }),
    db.recruitmentReminder.findMany({ where: { id: { in: ids.reminders } }, select: { fullName: true, phoneNumber: true, source: true, createdAt: true } }),
    db.recruitmentInvite.findMany({ where: { id: { in: ids.invites } }, select: { fullName: true, phoneNumber: true, createdAt: true, recruitmentRound: { select: { title: true } } } }),
  ])
  for (const item of applications) addApplication(add, item)
  for (const item of registrations) addRegistration(add, item)
  for (const item of certificates) addCertificate(add, item)
  for (const item of contacts) addContact(add, item)
  for (const item of reminders) add('Nhắc khi mở đợt', item.fullName, { 'Số Zalo': item.phoneNumber, 'Biết CLB qua': item.source, 'Để lại lúc': item.createdAt })
  for (const item of invites) add('Lời mời nộp đơn', item.recruitmentRound.title, { 'Họ tên': item.fullName, 'Số Zalo': item.phoneNumber, 'Mời lúc': item.createdAt })
  await addConsents(add, [
    { subjectType: 'APPLICATION', subjectId: { in: ids.applications } },
    { subjectType: 'EVENT_REGISTRATION', subjectId: { in: ids.registrations } },
    { subjectType: 'CONTACT', subjectId: { in: ids.contacts } },
    { subjectType: 'RECRUITMENT_REMINDER', subjectId: { in: ids.reminders } },
  ])
  return rows
}

export async function personalDataRows(userId: string, scopes: readonly DataScope[]) {
  const { rows, add } = sheet()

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
        showcasePins: true,
        showcaseHidden: true,
        coverUrl: true,
        phoneNumber: true,
        showZalo: true,
        className: true,
        tagline: true,
        bio: true,
        linkUrl: true,
        links: true,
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
      'Khóa': user.cohort,
      'Lớp': user.className,
      'Ngày vào CLB': user.joinedAt,
      'Ban': user.department?.name,
      'Trạng thái thành viên': user.memberStatus,
      'Email liên hệ': user.contactEmail,
      'Số điện thoại': user.phoneNumber,
      'Chia sẻ số Zalo với CLB': user.showZalo ? 'Có' : 'Không',
      'Một câu về mình': user.tagline,
      'Kể thêm về mình': user.bio,
      'Link cá nhân': [...user.links, ...(user.linkUrl ? [user.linkUrl] : [])],
      'Ảnh đại diện': user.avatarUrl,
      'Ảnh bìa': user.coverUrl,
      'Mục đang ghim ở trang cá nhân': user.showcasePins,
      'Mục đang ẩn ở trang cá nhân': user.showcaseHidden,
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

    const [contact, face, changes, internal] = await Promise.all([
      db.contact.findUnique({ where: { userId }, select: contactSelect }),
      db.faceCard.findUnique({ where: { userId }, select: { label: true, link: true, invitedAt: true, answeredAt: true } }),
      db.memberStatusChange.findMany({ where: { userId }, select: { action: true, effectiveAt: true, returnAt: true }, orderBy: { effectiveAt: 'asc' } }),
      db.user.findUniqueOrThrow({
        where: { id: userId },
        select: { _count: { select: { notesAbout: { where: { archivedAt: null } }, followUps: true, reviewsAbout: true, statusChanges: { where: { note: { not: null } } } } } },
      }),
    ])
    if (contact) addContact(add, contact)
    if (face) add('Trang Gương mặt', 'Thẻ của bạn', filled({ 'Vai trên thẻ': face.label, 'Link': face.link, 'Được mời lúc': face.invitedAt, 'Trả lời lúc': face.answeredAt }))
    for (const change of changes) add('Nghỉ, ra trường, rời CLB', change.action, filled({ 'Từ ngày': change.effectiveAt, 'Dự kiến quay lại': change.returnAt }))
    const kept = internal._count
    add('Ban Chủ nhiệm đang giữ', 'Số mục', {
      'Ghi chú về bạn': kept.notesAbout,
      'Lượt hỏi thăm': kept.followUps,
      'Đánh giá học kỳ': kept.reviewsAbout,
      'Lời nhắn kèm khi nghỉ hoặc rời': kept.statusChanges,
    })
  }

  if (scopes.includes('ACTIVITY')) {
    const [registrations, projects, certificates, years, achievements] = await Promise.all([
      db.eventRegistration.findMany({ where: { userId }, orderBy: { registeredAt: 'asc' }, select: registrationSelect }),
      db.projectMember.findMany({ where: { userId }, orderBy: { createdAt: 'asc' }, select: { createdAt: true, part: true, doneItems: true, since: true, leftAt: true, project: { select: { title: true } } } }),
      db.certificate.findMany({ where: { userId }, orderBy: { issuedAt: 'asc' }, select: certificateSelect }),
      db.clubYearMember.findMany({ where: { userId }, orderBy: { year: 'asc' }, select: { year: true, department: { select: { name: true } } } }),
      db.achievement.findMany({ where: { userId }, orderBy: [{ year: 'asc' }, { createdAt: 'asc' }], select: { id: true, title: true, organizer: true, year: true, month: true, proofUrl: true, proofs: { select: { id: true }, orderBy: { order: 'asc' } }, status: true, reviewNote: true, reviewedAt: true, createdAt: true } }),
    ])
    for (const item of registrations) addRegistration(add, item)
    for (const item of projects) {
      add('Dự án', item.project.title, { 'Tham gia từ': item.since ?? item.createdAt, ...filled({ 'Phần việc': item.part, 'Đã làm': item.doneItems, 'Thôi từ': item.leftAt }) })
    }
    for (const item of certificates) addCertificate(add, item)
    for (const item of years) add('Năm học', `${item.year}-${item.year + 1}`, { 'Ban': item.department?.name })
    for (const item of achievements) {
      add('Thành tích tự thêm', item.title, {
        'Nơi tổ chức': item.organizer,
        ...filled({ 'Tháng': item.month }),
        'Năm': item.year,
        'Trạng thái': item.status,
        'Thêm lúc': item.createdAt,
        ...filled({ 'Link minh chứng': item.proofUrl, 'Ảnh minh chứng': item.proofs.map((proof) => `/api/portal/me/achievements/${item.id}/proofs/${proof.id}`).join(' '), 'Lời nhắn khi trả lại': item.reviewNote, 'Xem xét lúc': item.reviewedAt }),
      })
    }
  }

  // Chỉ hồ sơ đã chuyển thành tài khoản này. Không ghép theo email/MSSV vì người nộp đơn tự khai, chưa xác minh.
  const application = await db.membershipApplication.findUnique({ where: { convertedUserId: userId }, select: applicationSelect })
  if (application && scopes.includes('RECRUITMENT')) addApplication(add, application)

  if (scopes.includes('CONSENT')) {
    await addConsents(add, [{ subjectType: 'USER', subjectId: userId }, ...(application ? [{ subjectType: 'APPLICATION' as const, subjectId: application.id }] : [])])
  }

  return rows
}
