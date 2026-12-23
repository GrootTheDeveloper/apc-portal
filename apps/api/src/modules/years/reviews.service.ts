import type { FastifyRequest } from 'fastify'
import { z } from 'zod'

import { db } from '../../db/client.js'
import type { Prisma } from '../../db/generated/client.js'
import { conflict, notFound } from '../../lib/errors.js'
import { publicCode } from '../../lib/ids.js'
import { type AuthUser, currentUser, departmentScope, hasRole } from '../auth/rbac.js'
import type { PraiseContent } from '../certificates/service.js'
import { currentSigner } from '../events/certificates.js'
import { notify } from '../notices/notify.js'
import { type Client, currentYear, lockYear, yearParam } from './clubYears.js'
import { auditYear } from './programs.js'
import { assertTermOpen, NO_SEMESTERS, openTerms, readPeriod, semesterSelect, type Semesters, type Term, termEventWhere, termParam, termRange } from './terms.js'
import { praiseSuggestion, workSummary } from './workSummary.js'

// Đánh giá học kỳ (FLOW-31, YEAR-04): quản lý ban chọn mức cho ban mình, Ban Chủ nhiệm chọn cho mọi người và chốt.
// Mức đánh giá chỉ có ở /admin, không trả ra khu thành viên hay danh bạ.

const personSelect = { id: true, fullName: true, avatarUrl: true, memberStatus: true, joinedAt: true } satisfies Prisma.UserSelect
const departmentSelect = { select: { id: true, name: true } } satisfies Prisma.User$departmentArgs

/**
 * Người để đánh giá: năm đang chạy là thành viên hiện tại, trừ bạn vào CLB sau lúc kỳ đó kết thúc (`until`); năm đã qua là
 * danh sách ghi lại của năm đó.
 */
async function loadPeople(client: Client, user: AuthUser, year: number, current: number, { userId, until }: { userId?: string; until?: Date | undefined } = {}) {
  const scope = departmentScope(user)
  if (year === current) {
    const rows = await client.user.findMany({
      where: { ...scope, ...(userId && { id: userId }), ...(until && { OR: [{ joinedAt: null }, { joinedAt: { lt: until } }] }), memberStatus: { in: ['ACTIVE', 'PAUSED'] }, status: { not: 'INACTIVE' } },
      select: { ...personSelect, department: departmentSelect },
    })
    return rows.map(({ memberStatus, ...person }) => ({ ...person, paused: memberStatus === 'PAUSED' }))
  }
  const rows = await client.clubYearMember.findMany({ where: { year, ...scope, ...(userId && { userId }) }, select: { department: departmentSelect, user: { select: personSelect } } })
  return rows.map(({ department, user: { memberStatus: _status, ...person } }) => ({ ...person, department, paused: false }))
}

/** Số buổi có mặt và việc đã làm của từng người trong kỳ, đếm bằng truy vấn gộp. */
async function loadActivity(year: number, term: Term, semesters: Semesters, ids: string[]) {
  const range = termRange(year, term, semesters)!
  const inTerm = termEventWhere(year, term, semesters)
  const events = await db.event.findMany({ where: { AND: [inTerm, { attendanceFinalizedAt: { not: null } }] }, select: { id: true }, orderBy: [{ startAt: 'desc' }, { id: 'desc' }] })
  const eventIds = events.map((event) => event.id)
  const latest = eventIds.slice(0, 3)
  const mine = { userId: { in: ids } }
  const attended = (attendanceStatus: 'PRESENT' | 'ABSENT', eventId: string[]) =>
    db.eventRegistration.groupBy({ by: ['userId'], where: { ...mine, status: 'REGISTERED', attendanceStatus, eventId: { in: eventId } }, _count: { _all: true } })
  const [present, absent, organizing, posts, projects, tasks] = await Promise.all([
    attended('PRESENT', eventIds),
    attended('ABSENT', latest),
    db.eventOrganizer.groupBy({ by: ['userId', 'isLead', 'label'], where: { ...mine, event: { AND: [inTerm, { status: { in: ['ENDED', 'ARCHIVED'] } }] } }, _count: { _all: true } }),
    db.post.groupBy({ by: ['authorId'], where: { authorId: { in: ids }, scope: 'PUBLIC', status: 'PUBLISHED', publishedAt: { gte: range.from, lt: range.to } }, _count: { _all: true } }),
    db.projectMember.findMany({
      where: { ...mine, project: { status: { not: 'ARCHIVED' } }, AND: [{ OR: [{ leftAt: null }, { leftAt: { gte: range.from } }] }, { OR: [{ since: null }, { since: { lt: range.to } }] }] },
      select: { userId: true, project: { select: { title: true } } },
      orderBy: [{ project: { order: 'asc' } }, { projectId: 'asc' }],
    }),
    db.departmentTask.groupBy({ by: ['assigneeId'], where: { assigneeId: { in: ids }, archivedAt: null, doneAt: { gte: range.from, lt: range.to } }, _count: { _all: true } }),
  ])
  const presentOf = new Map(present.map((row) => [row.userId, row._count._all]))
  const absentOf = new Map(absent.map((row) => [row.userId, row._count._all]))
  const postsOf = new Map(posts.map((row) => [row.authorId, row._count._all]))
  const tasksOf = new Map(tasks.map((row) => [row.assigneeId, row._count._all]))
  return (id: string, joinedAt: Date | null) => {
    const own = organizing.filter((row) => row.userId === id)
    return {
      total: events.length,
      present: presentOf.get(id) ?? 0,
      work: workSummary({
        lead: own.reduce((sum, row) => sum + (row.isLead ? row._count._all : 0), 0),
        parts: own.filter((row) => !row.isLead).map((row) => ({ label: row.label, count: row._count._all })),
        posts: postsOf.get(id) ?? 0,
        projects: projects.filter((row) => row.userId === id).map((row) => row.project.title),
        tasks: tasksOf.get(id) ?? 0,
        absent: latest.length === 3 && absentOf.get(id) === 3,
        joinedAt: joinedAt && joinedAt >= range.from && joinedAt < range.to ? joinedAt : null,
      }),
    }
  }
}

const certificateSelect = { select: { id: true, content: true, revokedAt: true } } satisfies Prisma.MemberReview$certificateArgs
type Paper = { content: Prisma.JsonValue; revokedAt: Date | null } | null

/** Giấy khen còn hiệu lực và đúng lý do đang ghi. Câu soạn sẵn đổi theo số buổi thì giấy đã cấp vẫn giữ. */
const isCertified = (paper: Paper, praise: string | null) => !!paper && !paper.revokedAt && (praise === null || (paper.content as PraiseContent).reason === praise)

/** Các học kỳ chọn được, mới nhất trước. */
async function listPeriods(current: number) {
  const rows = await db.clubYear.findMany({ where: { startYear: { lte: current } }, select: semesterSelect })
  const years = rows.some((row) => row.startYear === current) ? rows : [...rows, { startYear: current, ...NO_SEMESTERS }]
  return years.flatMap((row) => openTerms(row).map((term) => ({ year: row.startYear, term }))).sort((a, b) => b.year - a.year || b.term - a.term)
}

export async function listReviews(request: FastifyRequest) {
  const user = currentUser(request)
  const period = await readPeriod(db, request.params)
  const { year, current, semesters } = period
  const term = period.term ?? openTerms(semesters).at(-1)!
  if (term === 0) throw notFound('Tụi mình chỉ đánh giá theo từng học kỳ, bạn chọn một học kỳ nhé.')
  assertTermOpen(term, semesters)
  const [people, reviews, row, periods] = await Promise.all([
    loadPeople(db, user, year, current, { until: termRange(year, term, semesters)?.to }),
    db.memberReview.findMany({ where: { year, term, ...(hasRole(user, 'BOARD') ? {} : { user: departmentScope(user) }) }, select: { userId: true, level: true, praise: true, praised: true, updatedAt: true, certificate: certificateSelect } }),
    db.clubYear.findUnique({ where: { startYear: year }, select: { lockedAt: true, reports: { where: { term }, select: { reviewsFinalizedAt: true } } } }),
    listPeriods(current),
  ])
  const activity = await loadActivity(year, term, semesters, people.map((person) => person.id))
  const reviewOf = new Map(reviews.map(({ userId, certificate, ...review }) => [userId, { ...review, certified: isCertified(certificate, review.praise) }]))
  const isBoard = hasRole(user, 'BOARD')
  const finalizedAt = row?.reports[0]?.reviewsFinalizedAt ?? null
  const locked = !!row?.lockedAt
  return {
    year,
    term,
    periods,
    locked,
    finalizedAt,
    canEdit: !locked && (isBoard || !finalizedAt),
    canFinalize: isBoard && !locked && !finalizedAt,
    canCertify: isBoard && !locked,
    items: people
      .map(({ joinedAt, ...person }) => {
        const { total, present, work } = activity(person.id, joinedAt)
        return { ...person, present, total, work, suggestion: praiseSuggestion(work, present, total), review: reviewOf.get(person.id) ?? null }
      })
      .sort((a, b) => a.fullName.localeCompare(b.fullName, 'vi') || a.id.localeCompare(b.id)),
  }
}

const reviewSchema = z
  .strictObject({
    level: z.enum(['HIGH', 'STEADY', 'LOW'], { error: 'Bạn chọn một trong ba mức nhé.' }).optional(),
    praised: z.boolean().optional(),
    praise: z
      .string()
      .trim()
      .max(200, 'Lý do dài tối đa 200 ký tự, bạn viết gọn lại giúp tụi mình nhé.')
      .transform((value) => value || null)
      .optional(),
    /** `updatedAt` của mức đang xem, null khi bạn ấy chưa được chọn mức */
    updatedAt: z.iso.datetime().nullable(),
  })
  .refine(({ level, praised, praise }) => level !== undefined || praised !== undefined || praise !== undefined, { path: ['level'], message: 'Bạn chọn một mức giúp tụi mình nhé.' })

/** Khóa năm, rồi chặn kỳ chưa mở và quản lý ban sửa sau khi đã chốt. Trả về true nếu kỳ đã chốt. */
async function openForEdit(tx: Prisma.TransactionClient, user: AuthUser, year: number, term: Term) {
  if (term === 0) throw notFound('Tụi mình chỉ đánh giá theo từng học kỳ, bạn chọn một học kỳ nhé.')
  await lockYear(tx, year)
  const row = await tx.clubYear.findUniqueOrThrow({ where: { startYear: year }, select: { ...semesterSelect, reports: { where: { term }, select: { reviewsFinalizedAt: true } } } })
  assertTermOpen(term, row)
  const finalized = !!row.reports[0]?.reviewsFinalizedAt
  if (finalized && !hasRole(user, 'BOARD')) throw conflict('Đánh giá kỳ này đã chốt. Bạn nhắn Ban Chủ nhiệm nếu cần sửa nhé.')
  return finalized
}

export async function setReview(request: FastifyRequest) {
  const user = currentUser(request)
  const year = yearParam(request.params)
  const term = termParam(request.params)
  const { userId } = request.params as { userId: string }
  const { updatedAt, ...input } = reviewSchema.parse(request.body)
  const current = await currentYear()
  // Kiểm phạm vi trước khi khóa năm: người ngoài ban và người không có đều là 404.
  const [person] = await loadPeople(db, user, year, current, { userId })
  if (!person) throw notFound('Tụi mình không tìm thấy bạn này.')
  if (person.paused) throw conflict('Bạn này đang tạm nghỉ nên để kỳ sau đánh giá nhé.')
  return db.$transaction(async (tx) => {
    const finalized = await openForEdit(tx, user, year, term)
    const key = { year_term_userId: { year, term, userId } }
    const found = await tx.memberReview.findUnique({ where: key, select: { level: true, updatedAt: true, certificate: certificateSelect } })
    if (found ? updatedAt === null || found.updatedAt.getTime() !== new Date(updatedAt).getTime() : updatedAt !== null) {
      throw conflict('Có người vừa đổi mức của bạn này. Tụi mình đã tải bản mới, bạn xem lại nhé.')
    }
    const level = input.level ?? found?.level
    if (!level) throw conflict('Bạn chọn mức cho bạn này trước nhé.')
    if (input.praised && level !== 'HIGH') throw conflict('Bạn chọn mức Tích cực cho bạn này trước rồi mới đề nghị khen nhé.')
    // Chọn Tích cực là đề nghị khen luôn, bỏ mức này thì thôi khen.
    const praised = input.praised ?? (input.level ? level === 'HIGH' : undefined)
    const data = { level, reviewerId: user.id, ...(praised !== undefined && { praised }), ...(input.praise !== undefined && { praise: input.praise }) }
    const paper = found?.certificate ?? null
    const revoking = praised === false && !!paper && !paper.revokedAt
    if (revoking && !hasRole(user, 'BOARD')) throw conflict('Bạn này đã được cấp giấy khen. Bạn nhắn Ban Chủ nhiệm nếu cần sửa nhé.')
    const review = await tx.memberReview.upsert({ where: key, create: { year, term, userId, ...data }, update: data, select: { level: true, praise: true, praised: true, updatedAt: true } })
    if (revoking) {
      await tx.certificate.update({ where: { id: paper.id }, data: { revokedAt: new Date() } })
      await auditYear(request, tx, year, { change: 'revokePraise', term, userId })
    }
    // Trước khi chốt, chọn đi chọn lại là chuyện thường; sau khi chốt mới cần dấu vết.
    if (finalized) await auditYear(request, tx, year, { change: 'reviewAfterFinalize', term, userId })
    return { ...review, certified: !revoking && isCertified(paper, review.praise) }
  })
}

const fillSchema = z.strictObject({ departmentId: z.string().min(1).max(64).nullish() })

/** Bạn nào chưa có mức thì để Đều đặn; mức người khác vừa chọn thì giữ nguyên. */
export async function fillReviews(request: FastifyRequest) {
  const user = currentUser(request)
  const year = yearParam(request.params)
  const term = termParam(request.params)
  const { departmentId } = fillSchema.parse(request.body ?? {})
  const { current, semesters } = await readPeriod(db, request.params)
  const people = await loadPeople(db, user, year, current, { until: termRange(year, term, semesters)?.to })
  const chosen = people.filter((person) => !person.paused && (!departmentId || person.department?.id === departmentId))
  // Không có ai để đánh giá thì dừng: `lockYear` tạo dòng năm học, mà quản lý ban không được mở năm mới.
  if (chosen.length === 0) return { count: 0 }
  return db.$transaction(async (tx) => {
    const finalized = await openForEdit(tx, user, year, term)
    const { count } = await tx.memberReview.createMany({ data: chosen.map(({ id }) => ({ year, term, userId: id, level: 'STEADY' as const, reviewerId: user.id })), skipDuplicates: true })
    if (finalized && count > 0) await auditYear(request, tx, year, { change: 'fillReviewsAfterFinalize', term, count })
    return { count }
  })
}

export async function finalizeReviews(request: FastifyRequest) {
  const user = currentUser(request)
  const year = yearParam(request.params)
  const term = termParam(request.params)
  return db.$transaction(async (tx) => {
    if (await openForEdit(tx, user, year, term)) throw conflict('Đánh giá kỳ này đã chốt rồi. Bạn tải lại trang để xem nhé.')
    const key = { year_term: { year, term } }
    const found = await tx.semesterReport.findUnique({ where: key, select: { updatedAt: true } })
    const reviewsFinalizedAt = new Date()
    await tx.semesterReport.upsert({
      where: key,
      create: { year, term, reviewsFinalizedAt },
      // Giữ mốc sửa của báo cáo: người đang gõ ở Sơ kết không bị báo trùng.
      update: { reviewsFinalizedAt, updatedAt: found?.updatedAt ?? reviewsFinalizedAt },
    })
    await auditYear(request, tx, year, { change: 'finalizeReviews', term })
    return { finalizedAt: reviewsFinalizedAt }
  })
}

/** Cấp giấy khen cho mọi bạn đang được đề nghị mà chưa có giấy đúng lý do. Cấp lại thì vẫn mã cũ, để tờ đã in kiểm được. */
export async function certifyReviews(request: FastifyRequest) {
  const user = currentUser(request)
  const { year, current, semesters } = await readPeriod(db, request.params)
  const term = termParam(request.params)
  z.strictObject({}).parse(request.body ?? {})
  if (term === 0) throw notFound('Tụi mình chỉ đánh giá theo từng học kỳ, bạn chọn một học kỳ nhé.')
  assertTermOpen(term, semesters)
  const people = await loadPeople(db, user, year, current)
  const activity = await loadActivity(year, term, semesters, people.map((person) => person.id))
  const personOf = new Map(people.map((person) => [person.id, person]))
  return db.$transaction(async (tx) => {
    await openForEdit(tx, user, year, term)
    const reviews = await tx.memberReview.findMany({ where: { year, term, praised: true, userId: { in: [...personOf.keys()] } }, select: { id: true, userId: true, praise: true, certificate: certificateSelect } })
    const due = reviews.filter((review) => !isCertified(review.certificate, review.praise))
    if (due.length === 0) return { count: 0 }
    const signerName = await currentSigner(tx)
    for (const { id: reviewId, userId, praise } of due) {
      const { fullName: recipientName, joinedAt } = personOf.get(userId)!
      const { work, present, total } = activity(userId, joinedAt)
      const content: PraiseContent = { year, term, reason: praise ?? praiseSuggestion(work, present, total) }
      const data = { recipientName, signerName, content, issuedAt: new Date(), issuedById: user.id, revokedAt: null }
      const { id } = await tx.certificate.upsert({ where: { reviewId }, create: { ...data, code: publicCode(), kind: 'PRAISE', userId, reviewId }, update: data, select: { id: true } })
      await notify(tx, { type: 'CERTIFICATE_READY', refId: id, userIds: [userId] })
    }
    await auditYear(request, tx, year, { change: 'issuePraise', term, count: due.length })
    return { count: due.length }
  })
}
