import type { FastifyRequest } from 'fastify'
import { z } from 'zod'

import { db } from '../../db/client.js'
import type { Prisma } from '../../db/generated/client.js'
import { schoolYearRange, termYearRange } from '../../lib/clubYear.js'
import { conflict } from '../../lib/errors.js'
import { AUDIT_ACTIONS, audit, AuditCategory, AuditResult } from '../audit/service.js'
import { type Client, currentYear, lockYear, yearParam } from './clubYears.js'
import { loadReport } from './reports.service.js'
import { freezeStats, statsYearSelect } from './stats.js'
import { NO_SEMESTERS, termEventWhere } from './terms.js'

// Sang năm mới: bốn bước đầu tính từ dữ liệu thật nên bỏ dở rồi quay lại vẫn còn nguyên; chỉ bước 5 mới khóa năm cũ.

const DAY = 24 * 3600 * 1000
/** Từ ngày 1 tháng 10 cuối năm mới mở được năm sau. */
const opensAt = (year: number) => new Date(`${year + 1}-10-01T00:00:00+07:00`)

/** Người của năm: đang sinh hoạt, tạm nghỉ, và những bạn vừa ra trường trong năm này. Bạn mới tuyển đầu năm học sau thì thuộc năm sau. */
function yearMembersWhere(year: number) {
  const { from, to } = schoolYearRange(year)
  return {
    status: { not: 'INACTIVE' },
    AND: { OR: [{ joinedAt: null }, { joinedAt: { lt: to } }] },
    OR: [
      { memberStatus: { in: ['ACTIVE', 'PAUSED'] } },
      { memberStatus: 'ALUMNI', statusChanges: { some: { action: 'GRADUATE', appliedAt: { not: null }, effectiveAt: { gte: from } } } },
    ],
  } satisfies Prisma.UserWhereInput
}

async function loadMembers(client: Client, year: number) {
  const rows = await client.user.findMany({
    where: yearMembersWhere(year),
    select: {
      id: true,
      fullName: true,
      avatarUrl: true,
      cohort: true,
      memberStatus: true,
      departmentId: true,
      department: { select: { name: true } },
      statusChanges: { where: { action: 'GRADUATE', appliedAt: null }, select: { id: true }, take: 1 },
      yearMemberships: { where: { year }, select: { stayConfirmedAt: true } },
    },
    orderBy: [{ fullName: 'asc' }, { id: 'asc' }],
  })
  return rows.map(({ statusChanges, yearMemberships, memberStatus, department, ...row }) => ({
    ...row,
    department: department?.name ?? null,
    // Hẹn ra trường vào cuối kỳ cũng là đã chọn.
    choice: memberStatus === 'ALUMNI' || statusChanges.length > 0 ? ('LEAVE' as const) : yearMemberships[0]?.stayConfirmedAt ? ('STAY' as const) : null,
  }))
}

export async function getRollover(now = new Date()) {
  const year = await currentYear(db, now)
  const [report, events, members, next, handover] = await Promise.all([
    loadReport({ startYear: String(year), term: '0' }, now),
    db.event.findMany({
      where: { ...termEventWhere(year, 0, NO_SEMESTERS), endAt: { lt: now } },
      select: { id: true, title: true, startAt: true, attendanceFinalizedAt: true, handoverNote: true, yearProgram: { select: { id: true } }, papers: { select: { kind: true } } },
      orderBy: [{ startAt: 'asc' }, { id: 'asc' }],
    }),
    loadMembers(db, year),
    db.clubYear.findUnique({ where: { startYear: year + 1 }, select: { targetPrograms: true, targetVisits: true, targetPosts: true, planDocumentId: true, _count: { select: { programs: { where: { status: { not: 'CANCELLED' } } } } } } }),
    db.handover.findUnique({
      where: { year: year + 1 },
      select: { status: true, minutesDocumentId: true, proposalDocumentId: true, decisionDocumentId: true, items: { where: { kind: 'ROLE', toUserId: { not: null } }, select: { id: true } } },
    }),
  ])
  // Buổi lớn là buổi nằm trong kế hoạch năm; sinh hoạt thường kỳ không cần báo cáo hay lời dặn.
  const big = events.filter((event) => event.yearProgram)
  const brief = ({ id, title, startAt }: (typeof events)[number]) => ({ id, title, startAt })
  const termEnd = termYearRange(year).to
  return {
    year,
    /** số ngày còn lại của nhiệm kỳ, tính cả hôm nay; hết rồi thì là 0 */
    daysLeft: Math.max(0, Math.ceil((termEnd.getTime() - now.getTime()) / DAY)),
    opensAt: opensAt(year),
    canOpen: now >= opensAt(year),
    stats: { programs: report.stats.programs, events: report.stats.events, projects: report.stats.projects, visits: report.stats.visits, posts: report.stats.posts },
    missing: [
      ...events.filter((event) => !event.attendanceFinalizedAt).map((event) => ({ kind: 'ATTENDANCE' as const, ...brief(event) })),
      ...events.filter((event) => (event.yearProgram || event.papers.length > 0) && !event.papers.some((paper) => paper.kind === 'REPORT')).map((event) => ({ kind: 'REPORT' as const, ...brief(event) })),
    ],
    hasReport: report.submittedDocument !== null || report.copied !== null,
    nextPlan: { programs: next?._count.programs ?? 0, hasDocument: Boolean(next?.planDocumentId) },
    lessons: { total: big.length, missing: big.filter((event) => !event.handoverNote?.trim()).map(brief) },
    members: members.map(({ departmentId: _departmentId, ...member }) => member),
    handover: {
      status: handover?.status ?? 'DRAFT',
      roles: handover?.items.length ?? 0,
      papers: [handover?.minutesDocumentId, handover?.proposalDocumentId, handover?.decisionDocumentId].filter(Boolean).length,
    },
    targets: { programs: next?.targetPrograms ?? report.targets.programs, visits: next?.targetVisits ?? report.targets.visits, posts: next?.targetPosts ?? report.targets.posts },
  }
}

const OTHER_YEAR = 'CLB đã sang năm học khác rồi. Bạn tải lại trang giúp tụi mình nhé.'
const stayingSchema = z.strictObject({ userIds: z.array(z.string().min(1).max(64)).min(1, 'Bạn chọn ít nhất một bạn nhé.').max(500), stay: z.boolean() })

/** Đánh dấu "Ở lại" cho một hoặc nhiều bạn, hoặc bỏ đánh dấu. Ra trường thì làm ở hồ sơ, vì còn phải giao lại việc. */
export async function setStaying(request: FastifyRequest) {
  const year = yearParam(request.params)
  const { userIds, stay } = stayingSchema.parse(request.body)
  const ids = [...new Set(userIds)]
  return db.$transaction(async (tx) => {
    await lockYear(tx, year)
    if (year !== (await currentYear(tx))) throw conflict(OTHER_YEAR)
    const users = await tx.user.findMany({ where: { id: { in: ids }, status: { not: 'INACTIVE' }, memberStatus: { in: ['ACTIVE', 'PAUSED'] } }, select: { id: true, departmentId: true } })
    if (users.length !== ids.length) throw conflict('Có bạn vừa ra trường hoặc rời CLB. Bạn tải lại trang để xem danh sách mới nhé.')
    const stayConfirmedAt = stay ? new Date() : null
    await tx.clubYearMember.createMany({ data: users.map((user) => ({ year, userId: user.id, departmentId: user.departmentId, stayConfirmedAt })), skipDuplicates: true })
    await tx.clubYearMember.updateMany({ where: { year, userId: { in: ids } }, data: { stayConfirmedAt } })
    return { year, updated: ids.length }
  })
}

const target = z.number({ error: 'Ô này chỉ nhận số thôi bạn nhé.' }).int('Bạn nhập số nguyên giúp tụi mình nhé.').min(0, 'Bạn nhập số từ 0 trở lên nhé.').max(1_000_000, 'Chỉ tiêu này lớn quá, bạn xem lại giúp tụi mình nhé.').nullable()
const openSchema = z.strictObject({ programs: target, visits: target, posts: target })

/** Ban Chủ nhiệm và trưởng ban của nhiệm kỳ vừa hết: ai đang giữ vai vào ngày cuối nhiệm kỳ, hoặc hôm nay nếu chưa tới. */
async function saveOfficers(tx: Prisma.TransactionClient, year: number, now: Date) {
  const term = termYearRange(year)
  const at = new Date(Math.min(now.getTime(), term.to.getTime() - 1000))
  const roles = await tx.userRole.findMany({
    where: {
      role: { in: ['BOARD', 'DEPARTMENT_MANAGER'] },
      startsAt: { lte: at },
      OR: [{ status: 'ACTIVE' }, { status: 'EXPIRED', expiresAt: { gte: at } }, { status: 'REVOKED', revokedAt: { gte: at } }],
    },
    select: { role: true, position: true, departmentId: true, userId: true, startsAt: true, user: { select: { fullName: true } } },
  })
  const saved = await tx.clubYearOfficer.findMany({ where: { year }, select: { position: true, departmentId: true, userId: true } })
  const rows = roles.flatMap((role) => {
    const position = role.role === 'BOARD' ? role.position : ('DEPARTMENT_HEAD' as const)
    const departmentId = role.role === 'BOARD' ? null : role.departmentId
    if (!position || saved.some((row) => row.position === position && row.departmentId === departmentId && row.userId === role.userId)) return []
    return [{ year, position, departmentId, userId: role.userId, fullName: role.user.fullName, startsAt: role.startsAt < term.from ? term.from : role.startsAt, endsAt: new Date(term.to.getTime() - 1000) }]
  })
  await tx.clubYearOfficer.createMany({ data: rows })
}

/** Mở năm mới và khóa năm cũ, tất cả hoặc không gì cả. Bấm hai lần thì lần sau gặp năm đã khóa và nhận 409. */
export async function openNextYear(tx: Prisma.TransactionClient, request: FastifyRequest, now = new Date()) {
  const year = yearParam(request.params)
  const input = openSchema.parse(request.body)
  await lockYear(tx, year, now)
  if (year !== (await currentYear(tx, now))) throw conflict(OTHER_YEAR)
  if (now < opensAt(year)) throw conflict(`Từ ngày 01/10/${year + 1} bạn mới mở năm mới được. Từ giờ tới lúc đó bạn cứ làm dần các bước trước nhé.`)

  const members = await loadMembers(tx, year)
  await tx.clubYearMember.createMany({ data: members.map((member) => ({ year, userId: member.id, departmentId: member.departmentId })), skipDuplicates: true })
  await saveOfficers(tx, year, now)
  const closing = await tx.clubYear.update({ where: { startYear: year }, data: { status: 'CLOSED', closedAt: now, lockedAt: now }, select: { ...statsYearSelect, targetMembers: true } })
  await tx.clubYear.update({ where: { startYear: year }, data: { finalStats: await freezeStats(tx, closing) }, select: { startYear: true } })

  const next = year + 1
  const targets = { targetPrograms: input.programs, targetVisits: input.visits, targetPosts: input.posts }
  await tx.clubYear.createMany({ data: { startYear: next }, skipDuplicates: true })
  const row = await tx.clubYear.findUniqueOrThrow({ where: { startYear: next }, select: { targetMembers: true } })
  await tx.clubYear.update({ where: { startYear: next }, data: { ...targets, targetMembers: row.targetMembers ?? closing.targetMembers, status: 'RUNNING', closedAt: null, lockedAt: null }, select: { startYear: true } })
  await audit(
    request,
    { action: AUDIT_ACTIONS.YEAR_ROLLOVER, targetType: 'CLUB_YEAR', targetId: String(year), category: AuditCategory.BUSINESS, result: AuditResult.SUCCESS, metadata: { next, members: members.length, ...targets } },
    tx,
  )
  return { closed: year, year: next }
}

export const rollover = (request: FastifyRequest) => db.$transaction((tx) => openNextYear(tx, request), { timeout: 20_000 })
