import type { FastifyRequest } from 'fastify'

import { db } from '../../db/client.js'
import type { Prisma } from '../../db/generated/client.js'
import { endOfVnDay } from '../../lib/vnTime.js'
import { activeRoleWhere } from '../accounts/privileged.js'
import { type AuthUser, currentUser, departmentScope, hasRole } from '../auth/rbac.js'
import { needsNoSeat } from '../events/service.js'
import { semesterSelect, termAt, termRange } from '../years/terms.js'
import { dataRequests, expiringRoles, lockedAccounts, mailAndAssets, myInterviews, newApplications, openAppeals, openFollowUps, pendingAchievements, pendingDecisions, submittedPosts, waitingApplicants } from './tasks.js'

// Trang Hôm nay của quản trị: một lượt gọi ra đủ trang. Mỗi loại việc là một dòng gộp nên số truy vấn không tăng theo số việc.

const DAY = 24 * 60 * 60 * 1000
const NEW_MEMBER_DAYS = 30
const PEOPLE_SHOWN = 8
/** Trường nhận tờ trình trước sự kiện 30 ngày, có đơn vị ngoài trường thì 45 ngày. */
const paperLeadDays = (hasPartner: boolean) => (hasPartner ? 45 : 30)
/** Việc còn hơn ngần này ngày thì chưa gấp, đứng sau các việc không có hạn. */
const SOON_DAYS = 14

const eventSelect = {
  id: true,
  title: true,
  eventType: true,
  status: true,
  audience: true,
  startAt: true,
  endAt: true,
  location: true,
  onlineUrl: true,
  capacity: true,
  partner: true,
  publicNote: true,
  publishRequestedAt: true,
  papers: { where: { kind: 'PROPOSAL' }, select: { status: true } },
  organizers: { where: { isLead: true }, take: 1, select: { user: { select: { id: true, fullName: true } } } },
  _count: { select: { registrations: { where: { status: 'REGISTERED' } } } },
} satisfies Prisma.EventSelect
type EventRow = Prisma.EventGetPayload<{ select: typeof eventSelect }>

/**
 * Mọi sự kiện còn việc: bản nháp, sắp tới, và đã qua mà chưa chốt điểm danh. Buổi nội bộ của một ban là việc của trưởng ban
 * đó, Ban Chủ nhiệm không bị nhắc.
 */
const openEvents = (user: AuthUser) =>
  db.event.findMany({
    where: { AND: [hasRole(user, 'BOARD') ? { audience: { not: 'DEPARTMENT' } } : departmentScope(user), { OR: [{ status: 'DRAFT' }, { status: { in: ['PUBLISHED', 'ENDED'] }, postponedAt: null, attendanceFinalizedAt: null }] }] },
    orderBy: [{ startAt: 'asc' }, { id: 'asc' }],
    select: eventSelect,
  })

const toBrief = (row: EventRow) => ({
  id: row.id,
  title: row.title,
  eventType: row.eventType,
  startAt: row.startAt,
  endAt: row.endAt,
  location: row.location,
  isOnline: row.onlineUrl !== null,
  capacity: row.capacity,
  registeredCount: row._count.registrations,
  needsSeat: !needsNoSeat(row),
  lead: row.organizers[0]?.user ?? null,
})

function eventTasks(rows: EventRow[], user: AuthUser, now: Date) {
  const board = hasRole(user, 'BOARD')
  // Sự kiện cũ nhập lại chỉ có câu số liệu, không có danh sách để điểm danh.
  const unfinished = rows.filter((row) => row.status !== 'DRAFT' && row.endAt <= now && row.publicNote === null)
  const missingProposal = rows.filter(
    (row) =>
      row.audience === 'PUBLIC' &&
      row.startAt > now &&
      row.startAt.getTime() <= now.getTime() + paperLeadDays(row.partner !== null) * DAY &&
      !row.papers.some((paper) => paper.status !== 'RETURNED'),
  )
  // Bản đã gửi duyệt là việc của Ban Chủ nhiệm, đứng trước các bản nháp thường.
  const drafts = rows
    .filter((row) => row.status === 'DRAFT' && (board || row.publishRequestedAt === null))
    .sort((a, b) => Number(b.publishRequestedAt !== null) - Number(a.publishRequestedAt !== null))
  const first = ({ id, title, startAt }: EventRow) => ({ id, title, startAt })
  return [
    unfinished[0] ? { kind: 'FINALIZE' as const, count: unfinished.length, dueAt: endOfVnDay(unfinished[0].endAt), first: first(unfinished[0]) } : null,
    missingProposal[0]
      ? { kind: 'PROPOSALS' as const, count: missingProposal.length, dueAt: missingProposal[0].startAt, first: { ...first(missingProposal[0]), returned: missingProposal[0].papers.length > 0 } }
      : null,
    drafts[0] ? { kind: 'EVENT_DRAFTS' as const, count: drafts.length, dueAt: null, first: { ...first(drafts[0]), requested: drafts[0].publishRequestedAt !== null } } : null,
  ]
}

/** Người trong ban, trưởng ban đứng đầu; và các việc suy từ họ: ai chưa đăng nhập lần nào, ai chưa được đánh giá học kỳ. */
async function departmentPeople(user: AuthUser, managed: string[], now: Date) {
  const inDepartment = { departmentId: { in: managed } }
  const [rows, year] = await Promise.all([
    db.user.findMany({
      where: { ...inDepartment, status: { not: 'INACTIVE' }, memberStatus: { in: ['ACTIVE', 'PAUSED'] } },
      select: {
        id: true,
        fullName: true,
        avatarUrl: true,
        cohort: true,
        phoneNumber: true,
        joinedAt: true,
        status: true,
        memberStatus: true,
        passwordChangedAt: true,
        roles: { where: { role: 'DEPARTMENT_MANAGER', departmentId: { in: managed }, ...activeRoleWhere(now) }, select: { id: true } },
        reviewsAbout: { where: { clubYear: { status: 'RUNNING' } }, select: { term: true } },
      },
    }),
    db.clubYear.findFirst({
      where: { status: 'RUNNING' },
      select: {
        ...semesterSelect,
        reports: { where: { reviewsFinalizedAt: { not: null } }, select: { term: true } },
        reviews: { distinct: ['term'], select: { term: true } },
      },
    }),
  ])
  const people = rows
    .map((row) => ({
      id: row.id,
      fullName: row.fullName,
      avatarUrl: row.avatarUrl,
      cohort: row.cohort,
      phoneNumber: row.phoneNumber,
      joinedAt: row.joinedAt,
      isManager: row.roles.length > 0,
      isPaused: row.memberStatus === 'PAUSED',
      isNew: row.joinedAt !== null && now.getTime() - row.joinedAt.getTime() < NEW_MEMBER_DAYS * DAY,
      neverSignedIn: row.status === 'PENDING_ACTIVATION' && row.passwordChangedAt === null,
      reviewedTerms: row.reviewsAbout.map((review) => review.term),
    }))
    .sort((a, b) => Number(b.isManager) - Number(a.isManager) || a.fullName.localeCompare(b.fullName, 'vi') || a.id.localeCompare(b.id))

  const waiting = people.filter((person) => person.neverSignedIn)
  const term = year ? termAt(now, year) : 1
  const termEnd = year && termRange(year.startYear, term, year)?.to
  // Chỉ nhắc đánh giá khi CLB đã bắt đầu chọn mức cho kỳ này và Ban Chủ nhiệm chưa chốt.
  const reviewing = year?.reviews.some((review) => review.term === term) && !year.reports.some((report) => report.term === term)
  // Cùng những bạn của trang Đánh giá: vào CLB sau khi kỳ này kết thúc thì chưa tính.
  const toReview = reviewing ? people.filter((person) => person.id !== user.id && !person.isPaused && !(person.joinedAt && termEnd && person.joinedAt >= termEnd)) : []
  const left = toReview.filter((person) => !person.reviewedTerms.includes(term)).length
  return {
    people: {
      total: people.length,
      items: people.slice(0, PEOPLE_SHOWN).map(({ phoneNumber: _phone, reviewedTerms: _terms, ...person }) => person),
    },
    tasks: [
      left > 0 ? { kind: 'REVIEWS' as const, count: left, dueAt: null, total: toReview.length } : null,
      waiting[0]
        ? { kind: 'NEVER_SIGNED_IN' as const, count: waiting.length, dueAt: null, first: { id: waiting[0].id, name: waiting[0].fullName, phoneNumber: waiting[0].phoneNumber }, names: waiting.map((person) => person.fullName) }
        : null,
    ],
  }
}

/** Ba buổi gần nhất của ban: buổi ban mình quản lý, và buổi ban khác có người ban mình trong ban tổ chức. */
async function departmentUpcoming(managed: string[], now: Date) {
  const fromDepartment = { user: { departmentId: { in: managed } } } satisfies Prisma.EventOrganizerWhereInput
  const rows = await db.event.findMany({
    where: {
      status: 'PUBLISHED',
      postponedAt: null,
      endAt: { gt: now },
      OR: [{ departmentId: { in: managed } }, { audience: { not: 'DEPARTMENT' }, organizers: { some: fromDepartment } }],
    },
    orderBy: [{ startAt: 'asc' }, { id: 'asc' }],
    take: 3,
    select: { id: true, title: true, startAt: true, location: true, onlineUrl: true, departmentId: true, organizers: { where: fromDepartment, orderBy: { userId: 'asc' }, take: 1, select: { label: true } } },
  })
  return rows.map(({ departmentId, organizers, onlineUrl, ...event }) => {
    const own = departmentId !== null && managed.includes(departmentId)
    return { ...event, isOnline: onlineUrl !== null, own, part: own ? null : (organizers[0]?.label ?? null) }
  })
}

type Task = NonNullable<
  | ReturnType<typeof eventTasks>[number]
  | Awaited<ReturnType<typeof departmentPeople>>['tasks'][number]
  | Awaited<ReturnType<typeof newApplications | typeof myInterviews | typeof waitingApplicants | typeof submittedPosts | typeof openFollowUps | typeof dataRequests | typeof openAppeals | typeof pendingAchievements | typeof mailAndAssets | typeof expiringRoles | typeof pendingDecisions | typeof lockedAccounts>>
>

/** Thứ tự khi hai việc cùng hạn, hoặc cùng không có hạn. */
const KINDS: Task['kind'][] = ['FINALIZE', 'APPLICATIONS', 'INTERVIEWS', 'RESULTS', 'DATA_REQUESTS', 'APPEALS', 'DECISIONS', 'PROPOSALS', 'POSTS', 'EVENT_DRAFTS', 'ACHIEVEMENTS', 'FOLLOW_UPS', 'ROLES', 'MAIL', 'LOCKED', 'REVIEWS', 'NEVER_SIGNED_IN']

function inOrder(tasks: (Task | null)[], now: Date) {
  const soon = now.getTime() + SOON_DAYS * DAY
  const due = ({ dueAt }: Task) => (dueAt && dueAt.getTime() <= soon ? dueAt.getTime() : Number.MAX_SAFE_INTEGER)
  return tasks.filter((task) => task !== null).sort((a, b) => due(a) - due(b) || KINDS.indexOf(a.kind) - KINDS.indexOf(b.kind))
}

export async function getToday(request: FastifyRequest) {
  const user = currentUser(request)
  const now = new Date()
  const board = hasRole(user, 'BOARD')
  const tech = hasRole(user, 'TECH_ADMIN')
  const managed = departmentScope(user).departmentId?.in ?? []
  const business = board || managed.length > 0
  const department = !board && business

  const failed: string[] = []
  /** Một nguồn hỏng thì ghi tên vào `failed`, các việc khác vẫn hiện. */
  const load = async (name: string, allowed: boolean, source: () => Promise<Task | null>) => {
    if (!allowed) return null
    try {
      return await source()
    } catch (err) {
      request.log.error({ err, source: name }, 'overview source failed')
      failed.push(name)
      return null
    }
  }
  const [events, tasks, team, upcoming, departments] = await Promise.all([
    business ? openEvents(user) : [],
    Promise.all([
      load('applications', business, () => newApplications(user)),
      load('interviews', business, () => myInterviews(user, now)),
      load('results', board, () => waitingApplicants(now)),
      load('posts', business, () => submittedPosts(user)),
      load('followUps', business, () => openFollowUps(user, now)),
      load('dataRequests', board, () => dataRequests(user)),
      load('appeals', board, () => openAppeals()),
      load('achievements', board, () => pendingAchievements(user)),
      load('roles', board, () => expiringRoles(now)),
      load('mail', board, () => mailAndAssets(now)),
      load('decisions', tech, () => pendingDecisions(user)),
      load('locked', board, () => lockedAccounts()),
    ]),
    department ? departmentPeople(user, managed, now) : null,
    department ? departmentUpcoming(managed, now) : null,
    department ? db.department.findMany({ where: { id: { in: managed } }, orderBy: [{ order: 'asc' }, { id: 'asc' }], select: { name: true } }) : null,
  ])

  const open = events.filter((event) => event.status === 'PUBLISHED' && event.endAt > now)
  const endOfToday = endOfVnDay(now)
  const next = open.find((event) => event.startAt > endOfToday)
  return {
    live: open.filter((event) => event.startAt <= endOfToday).map(toBrief),
    next: next ? toBrief(next) : null,
    tasks: inOrder([...eventTasks(events, user, now), ...tasks, ...(team?.tasks ?? [])], now),
    department: team && upcoming && departments ? { names: departments.map((row) => row.name), people: team.people, upcoming } : null,
    failed,
  }
}
