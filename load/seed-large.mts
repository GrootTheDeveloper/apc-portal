// Nạp dữ liệu LỚN để đo tốc độ: 200 thành viên, 300 đơn, 200 buổi, 2.000 lượt tham gia, 500 bài, thêm bảng tin, dự án, nhật ký.
// Chạy sau `db:seed` và `db:seed-demo`, trên một database riêng có tên kết thúc bằng `_l`:
//   DATABASE_URL=postgresql://.../apc_l pnpm --filter @apc/api exec tsx ../../load/seed-large.mts
import { randomUUID } from 'node:crypto'

import { db } from '../apps/api/src/db/client.js'
import { publicCode } from '../apps/api/src/lib/ids.js'
import { PRIVACY_POLICY_VERSION } from '../apps/api/src/modules/consent/service.js'

const database = new URL(process.env.DATABASE_URL ?? 'postgresql://khong-co/khong-co')
if (process.env.NODE_ENV === 'production' || !['localhost', '127.0.0.1'].includes(database.hostname) || !database.pathname.endsWith('_l')) {
  console.error('Chỉ nạp vào database ở máy này và có tên kết thúc bằng "_l".')
  process.exit(1)
}

const DAY = 86_400_000
const now = Date.now()
const range = <T,>(count: number, make: (index: number) => T) => Array.from({ length: count }, (_, index) => make(index))
/** Buổi sắp tới và buổi vừa xong có 100 người, để đo thao tác chạm tới cả buổi. */
const BIG = new Set([5, 40])
const pad = (n: number, width = 4) => String(n).padStart(width, '0')
const TEXT = 'Tụi mình cùng nhau dựng một sản phẩm nhỏ, viết lại từng bước và kể cho bạn nghe. '

async function main() {
  if (await db.user.count({ where: { username: 'tai.0000' } })) throw new Error('Database này đã nạp dữ liệu lớn rồi.')
  const board = await db.user.findUniqueOrThrow({ where: { username: 'board' } })
  const departments = await db.department.findMany({ orderBy: { order: 'asc' }, take: 4 })
  const round = await db.recruitmentRound.findFirstOrThrow({ where: { status: 'OPEN' }, orderBy: { createdAt: 'desc' } })
  const dept = (index: number) => departments[index % departments.length]!.id

  const users = range(200, (index) => ({
    id: randomUUID(),
    username: `tai.${pad(index)}`,
    email: `tai.${pad(index)}@example.com`,
    passwordHash: board.passwordHash,
    status: 'ACTIVE' as const,
    mustChangePassword: false,
    fullName: `Thành Viên ${pad(index)}`,
    studentId: `99${pad(index, 8)}`,
    faculty: 'Công nghệ',
    major: 'Kỹ thuật phần mềm',
    cohort: `Khóa ${1 + (index % 5)}`,
    skills: [['React', 'Node.js', 'Python', 'Figma'][index % 4]!, `Kỹ năng ${index % 30}`],
    departmentId: dept(index),
    joinedAt: new Date(now - (30 + index * 3) * DAY),
  }))
  await db.user.createMany({ data: users })
  await db.consentRecord.createMany({
    data: users.flatMap((user, index) =>
      index % 2
        ? []
        : (['PUBLIC_NAME', 'PUBLIC_PHOTO', 'PUBLIC_PROFILE'] as const).map((purpose) => ({ subjectType: 'USER' as const, subjectId: user.id, purpose, policyVersion: PRIVACY_POLICY_VERSION })),
    ),
  })
  const member = (index: number) => users[index % users.length]!

  const events = range(200, (index) => {
    const startAt = new Date(now + (30 - index) * DAY)
    const past = index > 30
    return {
      id: randomUUID(),
      title: `Buổi sinh hoạt ${pad(index)}`,
      slug: `tai-buoi-${pad(index)}`,
      summary: TEXT,
      description: TEXT.repeat(20),
      eventType: ['Workshop', 'Training', 'Tech Talk', 'Giao lưu'][index % 4]!,
      status: past ? ('ENDED' as const) : ('PUBLISHED' as const),
      audience: 'PUBLIC' as const,
      allowGuestRegistration: true,
      departmentId: dept(index),
      createdById: board.id,
      location: 'Phòng 502',
      startAt,
      endAt: new Date(startAt.getTime() + 2 * 3_600_000),
      capacity: 100,
      ...(past && !BIG.has(index) ? { attendanceFinalizedAt: new Date(startAt.getTime() + DAY), attendanceFinalizedById: board.id } : {}),
    }
  })
  await db.event.createMany({ data: events })
  await db.eventOrganizer.createMany({ data: events.map((event, index) => ({ eventId: event.id, userId: member(index).id, label: 'Trưởng ban tổ chức', isLead: true })) })
  await db.eventRegistration.createMany({
    data: events.flatMap((event, index) =>
      range(BIG.has(index) ? 100 : 10, (seat) => ({
        eventId: event.id,
        userId: member(index * 7 + seat).id,
        registrationCode: publicCode(),
        registeredAt: new Date(event.startAt.getTime() - 40 * DAY),
        attendanceStatus: index > 30 ? (seat % 5 === 0 ? ('ABSENT' as const) : ('PRESENT' as const)) : ('NOT_MARKED' as const),
      })),
    ),
  })
  await db.surveyResponse.createMany({ data: events.slice(31).flatMap((event) => range(5, (n) => ({ eventId: event.id, rating: 3 + (n % 3) }))) })

  const applications = range(300, (index) => ({
    id: randomUUID(),
    profileCode: publicCode(),
    recruitmentRoundId: round.id,
    applicantName: `Ứng Viên ${pad(index)}`,
    applicantEmail: `ung.vien.${pad(index)}@example.com`,
    studentId: `98${pad(index, 8)}`,
    desiredDepartmentId: dept(index),
    status: (['NEW', 'REVIEWING', 'INTERVIEW', 'INTERVIEW', 'REJECTED'] as const)[index % 5]!,
    submittedAt: new Date(now - index * 600_000),
    phoneNumber: `0911${pad(index, 6)}`,
  }))
  await db.membershipApplication.createMany({ data: applications })
  await db.applicationStatusHistory.createMany({
    data: applications.filter((row) => row.status !== 'NEW').map((row) => ({ applicationId: row.id, fromStatus: 'NEW' as const, toStatus: 'REVIEWING' as const, changedById: board.id })),
  })
  const interviews = applications
    .filter((row) => row.status === 'INTERVIEW')
    .map((row, index) => {
      const startAt = new Date(now + DAY + index * 1_800_000)
      return { id: randomUUID(), applicationId: row.id, startAt, endAt: new Date(startAt.getTime() + 1_500_000), mode: 'IN_PERSON' as const, location: 'Phòng 402', createdById: board.id }
    })
  await db.interview.createMany({ data: interviews })
  await db.interviewAssessment.createMany({ data: interviews.map((row, index) => ({ interviewId: row.id, interviewerId: member(index).id })) })

  const posts = range(500, (index) => ({
    id: randomUUID(),
    title: `Bài viết ${pad(index)}`,
    slug: `tai-bai-${pad(index)}`,
    summary: TEXT,
    content: TEXT.repeat(60),
    category: ['Tin CLB', 'Chuyên môn', 'Chia sẻ'][index % 3]!,
    scope: index % 5 ? ('PUBLIC' as const) : ('INTERNAL' as const),
    audience: index % 5 ? null : ('ALL' as const),
    status: 'PUBLISHED' as const,
    authorId: member(index).id,
    departmentId: dept(index),
    publishedById: board.id,
    publishedAt: new Date(now - (index + 1) * 3_600_000),
  }))
  await db.post.createMany({ data: posts })

  const projects = range(40, (index) => ({
    id: randomUUID(), title: `Dự án ${pad(index)}`, slug: `tai-du-an-${pad(index)}`, summary: TEXT, description: TEXT.repeat(20),
    technologies: ['React', 'PostgreSQL'], status: 'PUBLISHED' as const, publishedAt: new Date(now - index * DAY), createdById: board.id, departmentId: dept(index),
  }))
  await db.project.createMany({ data: projects })
  await db.projectMember.createMany({ data: projects.flatMap((project, index) => range(20, (n) => ({ projectId: project.id, userId: member(index * 3 + n).id, part: 'Viết mã' }))) })

  const feed = range(200, (index) => ({ id: randomUUID(), authorId: member(index).id, audience: 'ALL' as const, body: TEXT.repeat(3), createdAt: new Date(now - index * 1_800_000) }))
  await db.feedPost.createMany({ data: feed })
  await db.feedComment.createMany({ data: feed.flatMap((post, index) => range(8, (n) => ({ postId: post.id, authorId: member(index + n + 1).id, body: 'Hay quá, tính mình với.' }))) })
  await db.feedLike.createMany({ data: feed.flatMap((post, index) => range(20, (n) => ({ postId: post.id, userId: member(index + n).id }))) })

  await db.departmentTask.createMany({ data: range(200, (index) => ({ title: `Việc ${pad(index)}`, departmentId: dept(index), assigneeId: member(index).id, createdById: board.id, dueAt: new Date(now + index * DAY) })) })
  await db.document.createMany({ data: range(200, (index) => ({ title: `Tài liệu ${pad(index)}`, category: 'Biểu mẫu', departmentId: dept(index), scope: index % 2 ? ('CLUB' as const) : ('DEPARTMENT' as const), createdById: board.id, linkUrl: 'https://example.com/tai-lieu' })) })
  await db.auditLog.createMany({
    data: range(5000, (index) => ({ actorId: member(index).id, action: 'event.update', targetType: 'EVENT', targetId: events[index % events.length]!.id, category: 'BUSINESS' as const, result: 'SUCCESS' as const, createdAt: new Date(now - index * 60_000) })),
  })
  await db.$executeRaw`ANALYZE`
  console.log('Đã nạp: 200 thành viên, 200 buổi, 2.000 lượt tham gia, 300 đơn, 500 bài, 40 dự án, 200 bài bảng tin, 5.000 dòng nhật ký.')
}

void main().catch((error) => { console.error(error); process.exitCode = 1 }).finally(() => db.$disconnect())
