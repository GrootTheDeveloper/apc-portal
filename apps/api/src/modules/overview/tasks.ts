import { db } from '../../db/client.js'
import type { Prisma } from '../../db/generated/client.js'
import { schoolYearOf } from '../../lib/clubYear.js'
import { listExpiringRoles } from '../accounts/roleExpiry.js'
import { type AuthUser, departmentScope, hasRole } from '../auth/rbac.js'
import { followUpIds } from '../members/attendance.js'
import { applicationScope, seesWholeRound } from '../recruitment/scope.js'

// Mỗi loại việc chờ một nguồn, tự lọc theo quyền của người xem. Trả null khi không có việc.

const DAY = 24 * 60 * 60 * 1000
/** Yêu cầu về dữ liệu cá nhân phải xong trong ngần này ngày. */
export const DATA_REQUEST_DAYS = 20
/** Đồ dùng chung (tên miền, máy chủ) nhắc trước khi hết hạn. */
export const ASSET_WARN_DAYS = 30
/** Các danh sách này chỉ vài dòng; chặn trên để một lần nhập nhầm không kéo cả bảng. */
const MANY = 100

const openRound = { status: { in: ['OPEN', 'CLOSED'] } } satisfies Prisma.RecruitmentRoundWhereInput

/** Đơn mới nộp chưa ai mở, trong phạm vi được xét. `dueAt` là lúc đơn chờ lâu nhất được nộp. */
export async function newApplications(user: AuthUser) {
  const scope = await applicationScope(user)
  const where = { AND: [scope, { status: 'NEW', recruitmentRound: openRound }] } satisfies Prisma.MembershipApplicationWhereInput
  const [count, oldest] = await Promise.all([
    db.membershipApplication.count({ where }),
    db.membershipApplication.findFirst({ where, orderBy: [{ submittedAt: 'asc' }, { id: 'asc' }], select: { submittedAt: true, recruitmentRound: { select: { id: true, clubYear: true, opensAt: true } } } }),
  ])
  if (!oldest) return null
  const { id: roundId, clubYear, opensAt } = oldest.recruitmentRound
  return { kind: 'APPLICATIONS' as const, count, dueAt: oldest.submittedAt, roundId, year: clubYear ?? schoolYearOf(opensAt), wholeRound: seesWholeRound(scope) }
}

/** Lịch phỏng vấn sắp tới mà chính người xem là người phỏng vấn. */
export async function myInterviews(user: AuthUser, now: Date) {
  const rows = await db.interview.findMany({
    where: {
      status: 'SCHEDULED',
      endAt: { gt: now },
      assessments: { some: { interviewerId: user.id } },
      application: { AND: [await applicationScope(user), { status: 'INTERVIEW' }] },
    },
    orderBy: [{ startAt: 'asc' }, { id: 'asc' }],
    take: MANY,
    select: { startAt: true, application: { select: { applicantName: true } } },
  })
  if (!rows[0]) return null
  return { kind: 'INTERVIEWS' as const, count: rows.length, dueAt: rows[0].startAt, slots: rows.map((row) => ({ startAt: row.startAt, name: row.application.applicantName })) }
}

/** Đợt đóng quá ngần này ngày thì thôi nhắc việc còn sót. */
const OLD_ROUND_DAYS = 90

/** Các bạn đang chờ Ban Chủ nhiệm ở đợt mới nhất còn việc: xin đổi giờ, phỏng vấn xong chưa chốt, chốt rồi chưa báo, đồng ý rồi chưa có tài khoản. */
export async function waitingApplicants(now: Date) {
  const waiting = {
    reschedules: { status: 'INTERVIEW', decision: null, interviews: { some: { status: 'SCHEDULED', endAt: { gt: now }, rescheduleRequest: { not: null } } } },
    undecided: { status: 'INTERVIEW', decision: null, interviews: { some: { status: 'SCHEDULED', endAt: { lte: now } } } },
    untold: { status: { not: 'WITHDRAWN' }, decision: { not: null }, resultNotifiedAt: null },
    joined: { status: 'ACCEPTED', resultNotifiedAt: { not: null }, offerReply: 'JOIN', convertedUserId: null },
  } satisfies Record<string, Prisma.MembershipApplicationWhereInput>
  const round = await db.recruitmentRound.findFirst({
    where: { ...openRound, closesAt: { gt: new Date(now.getTime() - OLD_ROUND_DAYS * DAY) }, applications: { some: { OR: Object.values(waiting) } } },
    orderBy: [{ opensAt: 'desc' }, { id: 'desc' }],
    select: { id: true, clubYear: true, opensAt: true, resultsBy: true },
  })
  if (!round) return null
  const count = (where: Prisma.MembershipApplicationWhereInput) => db.membershipApplication.count({ where: { AND: [{ recruitmentRoundId: round.id }, where] } })
  const [reschedules, undecided, untold, joined] = await Promise.all([count(waiting.reschedules), count(waiting.undecided), count(waiting.untold), count(waiting.joined)])
  return { kind: 'RESULTS' as const, count: reschedules + undecided + untold + joined, dueAt: round.resultsBy, roundId: round.id, year: round.clubYear ?? schoolYearOf(round.opensAt), reschedules, undecided, untold, joined }
}

/** Bài đã gửi, chờ người đọc và đăng. Trưởng ban không tự duyệt bài của mình nên bài đó không tính. */
export async function submittedPosts(user: AuthUser) {
  const rows = await db.post.findMany({
    where: { AND: [departmentScope(user), { status: 'DRAFT', submittedAt: { not: null } }, hasRole(user, 'BOARD') ? {} : { authorId: { not: user.id } }] },
    orderBy: [{ submittedAt: 'asc' }, { id: 'asc' }],
    take: MANY,
    select: { id: true, title: true, author: { select: { fullName: true } } },
  })
  if (!rows[0]) return null
  return { kind: 'POSTS' as const, count: rows.length, dueAt: null, first: { id: rows[0].id, title: rows[0].title }, names: [...new Set(rows.map((row) => row.author.fullName))] }
}

/** Những bạn cần hỏi thăm như ở danh sách thành viên, trừ bạn đã có người hỏi và chưa tới ngày xem lại. */
export async function openFollowUps(user: AuthUser, now: Date) {
  const rows = await db.user.findMany({
    where: { id: { in: await followUpIds(departmentScope(user), now) }, followUps: { none: { closedAt: null, reviewAt: { gt: now } } } },
    orderBy: [{ fullName: 'asc' }, { id: 'asc' }],
    take: MANY,
    select: { fullName: true },
  })
  return rows.length === 0 ? null : { kind: 'FOLLOW_UPS' as const, count: rows.length, dueAt: null, names: rows.map((row) => row.fullName) }
}

/** Lời báo bị ghi vắng nhầm chưa ai trả lời (EVT-17): Ban Chủ nhiệm quyết định, kể cả buổi nội bộ của ban. */
export async function openAppeals() {
  const rows = await db.eventRegistration.findMany({
    where: { appealAt: { not: null }, appealResolvedAt: null },
    orderBy: [{ appealAt: 'asc' }, { id: 'asc' }],
    take: MANY,
    select: { user: { select: { fullName: true } }, event: { select: { id: true, title: true } } },
  })
  if (!rows[0]) return null
  return { kind: 'APPEALS' as const, count: rows.length, dueAt: null, first: rows[0].event, names: [...new Set(rows.flatMap((row) => row.user?.fullName ?? []))] }
}

/** Yêu cầu về dữ liệu cá nhân đang mở. Yêu cầu của chính mình phải để người khác xử lý nên không tính. */
export async function dataRequests(user: AuthUser) {
  const rows = await db.dataRequest.findMany({
    where: { status: { in: ['NEW', 'PROCESSING'] }, OR: [{ requesterId: null }, { requesterId: { not: user.id } }] },
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    take: MANY,
    select: { id: true, createdAt: true },
  })
  if (!rows[0]) return null
  return { kind: 'DATA_REQUESTS' as const, count: rows.length, dueAt: new Date(rows[0].createdAt.getTime() + DATA_REQUEST_DAYS * DAY), firstId: rows[0].id }
}

/** Giải thành viên tự thêm, chờ Ban Chủ nhiệm xác nhận. Không ai tự duyệt giải của mình nên giải đó không tính. */
export async function pendingAchievements(user: AuthUser) {
  const rows = await db.achievement.findMany({
    where: { status: 'PENDING', userId: { not: user.id } },
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    take: MANY,
    select: { user: { select: { fullName: true } } },
  })
  return rows.length === 0 ? null : { kind: 'ACHIEVEMENTS' as const, count: rows.length, dueAt: null, names: [...new Set(rows.map((row) => row.user.fullName))] }
}

/** Thư không tới nơi và đồ dùng chung sắp hết hạn. */
export async function mailAndAssets(now: Date) {
  const [failedMails, assets] = await Promise.all([
    // Link đặt lại mật khẩu thì người dùng tự xin lại, không cần ai xử lý.
    db.notificationDelivery.count({ where: { status: 'FAILED', type: { not: 'PASSWORD_LINK' } } }),
    db.sharedAsset.findMany({
      where: { archivedAt: null, expiresAt: { lte: new Date(now.getTime() + ASSET_WARN_DAYS * DAY) } },
      orderBy: [{ expiresAt: 'asc' }, { id: 'asc' }],
      take: MANY,
      select: { name: true, expiresAt: true },
    }),
  ])
  if (failedMails + assets.length === 0) return null
  return { kind: 'MAIL' as const, count: failedMails + assets.length, dueAt: assets[0]?.expiresAt ?? null, failedMails, assets: assets.map((asset) => asset.name) }
}

export async function expiringRoles(now: Date) {
  const rows = await listExpiringRoles(now)
  if (!rows[0]) return null
  return { kind: 'ROLES' as const, count: rows.length, dueAt: new Date(rows[0].expiresAt), first: { userId: rows[0].userId, name: rows[0].fullName, role: rows[0].role } }
}

/** Quyết định phân quyền và khôi phục 2 lớp chờ người kỹ thuật thực hiện. Không ai tự duyệt việc của mình. */
export async function pendingDecisions(user: AuthUser) {
  const pending = { where: { status: 'PENDING' as const, userId: { not: user.id } }, orderBy: [{ createdAt: 'asc' as const }, { id: 'asc' as const }], take: MANY, select: { user: { select: { fullName: true } } } }
  const [decisions, resets] = await Promise.all([db.roleDecision.findMany(pending), db.twoFactorReset.findMany(pending)])
  const rows = [...decisions, ...resets]
  return rows.length === 0 ? null : { kind: 'DECISIONS' as const, count: rows.length, dueAt: null, names: [...new Set(rows.map((row) => row.user.fullName))] }
}

export async function lockedAccounts() {
  const rows = await db.user.findMany({ where: { status: 'LOCKED' }, orderBy: [{ fullName: 'asc' }, { id: 'asc' }], take: MANY, select: { fullName: true } })
  return rows.length === 0 ? null : { kind: 'LOCKED' as const, count: rows.length, dueAt: null, names: rows.map((row) => row.fullName) }
}
