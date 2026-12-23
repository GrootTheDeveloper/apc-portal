import type { FastifyRequest } from 'fastify'
import { z } from 'zod'

import { db } from '../../db/client.js'
import type { Prisma } from '../../db/generated/client.js'
import { schoolYearRange } from '../../lib/clubYear.js'
import { conflict } from '../../lib/errors.js'
import { createExport, type ExportsContext } from '../exports/service.js'
import { documentSelect, eventTurnout, lockYear, toDocument, yearChoices, yearParam } from './clubYears.js'
import { auditYear } from './programs.js'
import { type ReportView, reportRows, reportText } from './reportText.js'
import { loadStats, statsYearSelect } from './stats.js'
import { assertTermOpen, NO_SEMESTERS, openTerms, readPeriod, semesterSelect, type Semesters, type Term, termAt, termEventWhere, termParam, termRange } from './terms.js'

// Sơ kết học kỳ và cả năm (FLOW-31, YEAR-03): chỉ Ban Chủ nhiệm.

const yearSelect = {
  ...statsYearSelect,
  ...semesterSelect,
  isManual: true,
  updatedAt: true,
  targetPrograms: true,
  targetVisits: true,
  targetMembers: true,
  targetPosts: true,
  reports: {
    select: {
      term: true,
      fanpageFollowers: true,
      fanpagePosts: true,
      topPost: true,
      strengths: true,
      weaknesses: true,
      proposals: true,
      retentionText: true,
      copiedText: true,
      copiedAt: true,
      updatedAt: true,
      submittedDocument: { select: documentSelect },
    },
    orderBy: { term: 'asc' },
  },
} satisfies Prisma.ClubYearSelect

/** Thành viên mới chỉ biết có ở lại hay không sau chừng này tháng. */
const RETENTION_MONTHS = 3

/** Buổi sinh hoạt lặp lại hằng tuần không phải chương trình, trừ khi CLB đưa vào kế hoạch năm. */
const programEventWhere = { status: { in: ['ENDED', 'ARCHIVED'] }, OR: [{ seriesName: null }, { yearProgram: { isNot: null } }] } satisfies Prisma.EventWhereInput

/** Việc trong kế hoạch chỉ ghi tháng nên lấy giữa tháng để xếp vào học kỳ. */
const midMonth = (month: Date) => new Date(month.getTime() + 14 * 86_400_000)

/** Từng chương trình đã xong của kỳ, và dự án của năm kể cả khi chưa bàn giao. */
async function loadRows(year: number, term: Term, semesters: Semesters): Promise<ReportView['rows']> {
  const inTerm = (at: Date) => term === 0 || termAt(at, semesters) === term
  const [events, programs] = await Promise.all([
    db.event.findMany({
      where: { AND: [termEventWhere(year, term, semesters), programEventWhere] },
      select: { id: true, title: true, eventType: true, startAt: true, attendanceFinalizedAt: true, publicNote: true, dossierUrl: true, yearProgram: { select: { attendeeText: true, rating: true } } },
      orderBy: [{ startAt: 'asc' }, { id: 'asc' }],
    }),
    // Việc không gắn với buổi nào: dự án, và chương trình cũ chỉ còn tên.
    db.yearProgram.findMany({
      where: { year, kind: 'PROGRAM', status: { not: 'CANCELLED' }, eventId: null, recruitmentRoundId: null, OR: [{ projectId: { not: null } }, { status: 'DONE' }] },
      select: { id: true, title: true, status: true, month: true, dateLabel: true, attendeeText: true, rating: true, project: { select: { title: true } } },
      orderBy: [{ month: 'asc' }, { createdAt: 'asc' }, { id: 'asc' }],
    }),
  ])
  const ids = events.map((event) => event.id)
  const [turnout, ratings] = await Promise.all([
    eventTurnout(db, ids),
    db.surveyResponse.groupBy({ by: ['eventId'], where: { eventId: { in: ids } }, _avg: { rating: true } }),
  ])
  const ratingOf = new Map(ratings.map((row) => [row.eventId, row._avg.rating]))
  const eventRows = events.map((event) => {
    const { registered, present } = turnout(event.id)
    const written = event.yearProgram?.attendeeText ?? event.publicNote
    return {
      id: event.id,
      kind: 'EVENT' as const,
      title: event.title,
      type: event.eventType,
      date: event.startAt,
      dateLabel: null,
      counted: true,
      // Buổi cũ không có danh sách điểm danh thì dùng chữ đã ghi.
      present: event.attendanceFinalizedAt && (present > 0 || !written) ? present : null,
      registered,
      attendeeText: present > 0 ? null : written,
      rating: ratingOf.get(event.id) ?? (event.yearProgram?.rating ? Number(event.yearProgram.rating) : null),
      dossierUrl: event.dossierUrl,
      sortAt: event.startAt,
    }
  })
  const otherRows = programs
    // Dự án chưa bàn giao thì kỳ nào cũng nhắc, vì chưa biết sẽ xong ở kỳ nào.
    .filter((program) => program.status !== 'DONE' || inTerm(midMonth(program.month)))
    .map((program) => ({
      id: program.id,
      kind: program.project ? ('PROJECT' as const) : ('OTHER' as const),
      title: program.project?.title ?? program.title,
      type: program.project ? 'Dự án' : null,
      date: null,
      dateLabel: program.project ? null : (program.dateLabel ?? `${program.month.toISOString().slice(5, 7)}/${program.month.getUTCFullYear()}`),
      counted: program.status === 'DONE',
      present: null,
      registered: 0,
      attendeeText: program.attendeeText,
      rating: program.rating === null ? null : Number(program.rating),
      dossierUrl: null,
      sortAt: program.month,
    }))
  const dated = [...eventRows, ...otherRows.filter((row) => row.kind === 'OTHER')].sort((a, b) => a.sortAt.getTime() - b.sortAt.getTime())
  return [...dated, ...otherRows.filter((row) => row.kind === 'PROJECT')].map(({ sortAt: _sortAt, ...row }) => row)
}

const importedSchema = z.object({ applications: z.number().catch(0), accepted: z.number().catch(0) })

async function loadRecruitment(year: number, term: Term, semesters: Semesters, now: Date) {
  const { from, to } = schoolYearRange(year)
  const found = await db.recruitmentRound.findMany({
    where: { status: { not: 'DRAFT' }, OR: [{ clubYear: year }, { clubYear: null, opensAt: { gte: from, lt: to } }] },
    select: { id: true, opensAt: true, closesAt: true, importedStats: true },
  })
  const rounds = found.filter((round) => term === 0 || termAt(round.opensAt, semesters) === term)
  const counts = await db.membershipApplication.groupBy({
    by: ['recruitmentRoundId', 'status'],
    where: { recruitmentRoundId: { in: rounds.map((round) => round.id) }, status: { not: 'WITHDRAWN' } },
    _count: { _all: true },
  })
  let applications = 0
  let accepted = 0
  for (const round of rounds) {
    const own = counts.filter((row) => row.recruitmentRoundId === round.id)
    // Đợt cũ nhập tay không có đơn nào trong hệ thống.
    const imported = own.length === 0 ? importedSchema.safeParse(round.importedStats).data : undefined
    applications += imported?.applications ?? own.reduce((sum, row) => sum + row._count._all, 0)
    accepted += imported?.accepted ?? own.reduce((sum, row) => sum + (row.status === 'ACCEPTED' ? row._count._all : 0), 0)
  }
  const lastClosed = rounds.reduce<Date | null>((latest, { closesAt }) => (latest && latest > closesAt ? latest : closesAt), null)
  const dueAt = lastClosed && new Date(lastClosed)
  dueAt?.setUTCMonth(dueAt.getUTCMonth() + RETENTION_MONTHS)
  return { rounds: rounds.length, applications, accepted, retentionDue: !!dueAt && dueAt <= now }
}

const BLANK_REPORT = { fanpageFollowers: null, fanpagePosts: null, topPost: null, strengths: null, weaknesses: null, proposals: null, retentionText: null, copiedText: null, copiedAt: null, updatedAt: null, submittedDocument: null }

export async function loadReport(params: unknown, now = new Date()) {
  const period = await readPeriod(db, params, now)
  const { year, current } = period
  // Năm đã qua thì mở thẳng bản cả năm.
  const term = period.term ?? 0
  const row = await db.clubYear.findUnique({ where: { startYear: year }, select: yearSelect })
  const semesters: Semesters = row ?? NO_SEMESTERS
  const range = termRange(year, term, semesters)
  const reports = row?.reports ?? []
  const { copiedText, copiedAt, submittedDocument, ...report } = reports.find((item) => item.term === term) ?? BLANK_REPORT
  // Năm đã khép: số của cả năm là số đã chốt hoặc đã nhập tay, có thể là chữ như "hơn 500".
  const closed = row?.status === 'CLOSED' ? (await loadStats(db, [row])).get(year)! : null
  const [rows, recruitment, webPosts, activeMembers] = await Promise.all([
    range ? loadRows(year, term, semesters) : [],
    loadRecruitment(year, term, semesters, now),
    range ? db.post.count({ where: { scope: 'PUBLIC', status: 'PUBLISHED', publishedAt: { gte: range.from, lt: range.to } } }) : 0,
    year === current ? db.user.count({ where: { memberStatus: 'ACTIVE', status: { not: 'INACTIVE' } } }) : null,
  ])

  const counted = rows.filter((item) => item.counted)
  const projects = counted.filter((item) => item.kind === 'PROJECT').length
  const terms = term === 0 ? reports.filter((item) => item.term > 0) : []
  const termPosts = terms.flatMap((item) => item.fanpagePosts ?? [])
  // Bản cả năm chưa ghi thì cộng số bài và lấy số theo dõi mới nhất của các học kỳ.
  const fallback = {
    fanpagePosts: termPosts.length > 0 ? termPosts.reduce((sum, count) => sum + count, 0) : null,
    fanpageFollowers: terms.flatMap((item) => item.fanpageFollowers ?? []).at(-1) ?? null,
  }
  const whole = term === 0 ? closed : null
  const fanpagePosts = report.fanpagePosts ?? fallback.fanpagePosts ?? whole?.fanpagePosts ?? 0
  return {
    year,
    term,
    current,
    status: year === current ? ('RUNNING' as const) : (row?.status ?? ('PLANNED' as const)),
    locked: !!row?.lockedAt,
    /** false khi học kỳ này chưa có ngày bắt đầu */
    ready: range !== null,
    terms: [...openTerms(semesters), 0 as const],
    yearUpdatedAt: row?.updatedAt ?? null,
    semester2StartsAt: semesters.semester2StartsAt,
    semester3StartsAt: semesters.semester3StartsAt,
    targets: { programs: row?.targetPrograms ?? null, visits: row?.targetVisits ?? null, members: row?.targetMembers ?? null, posts: row?.targetPosts ?? null },
    stats: {
      programs: whole?.programs ?? counted.length,
      events: counted.length - projects,
      projects,
      visits: whole?.visits ?? counted.reduce((sum, item) => sum + (item.present ?? 0), 0),
      members: closed ? closed.members : activeMembers,
      posts: typeof fanpagePosts === 'number' ? webPosts + fanpagePosts : fanpagePosts,
      webPosts,
      fanpagePosts,
    },
    report,
    fallback,
    recruitment,
    rows,
    copied: copiedAt && { at: copiedAt, text: copiedText ?? '' },
    submittedDocument: toDocument(submittedDocument),
  }
}

export async function getReport(request: FastifyRequest) {
  const view = await loadReport(request.params)
  return { ...view, years: await yearChoices(view.year, view.current), text: reportText(view) }
}

const version = z.iso.datetime().nullable()
const count = z.number({ error: 'Ô này chỉ nhận số thôi bạn nhé.' }).int('Bạn nhập số nguyên giúp tụi mình nhé.').min(0, 'Bạn nhập số từ 0 trở lên nhé.').max(100_000_000).nullable()
const text = (max: number) =>
  z
    .string()
    .trim()
    .max(max, `Phần này dài tối đa ${max} ký tự, bạn viết gọn lại giúp tụi mình nhé.`)
    .nullable()
    .transform((value) => value || null)
const reportSchema = z.strictObject({
  fanpageFollowers: count.optional(),
  fanpagePosts: count.optional(),
  topPost: text(500).optional(),
  strengths: text(4000).optional(),
  weaknesses: text(4000).optional(),
  proposals: text(4000).optional(),
  retentionText: text(60).optional(),
  submittedDocumentId: z.string().min(1).max(64).optional(),
  updatedAt: version,
})

const defined = <T extends object>(input: T) => Object.fromEntries(Object.entries(input).filter(([, value]) => value !== undefined))
export const sameVersion = (row: { updatedAt: Date } | null, sent: string | null) => (row ? sent !== null && row.updatedAt.getTime() === new Date(sent).getTime() : sent === null)
const STALE = 'Có người vừa sửa phần này. Bạn tải lại trang để xem bản mới nhé.'
const WRITTEN = ['fanpageFollowers', 'fanpagePosts', 'topPost', 'strengths', 'weaknesses', 'proposals', 'retentionText', 'submittedDocumentId'] as const

/** Phần tự nhập của báo cáo. Trang tự lưu sau mỗi lần ngừng gõ nên không ghi nhật ký, trừ lúc đính tệp đã nộp. */
export async function updateReport(request: FastifyRequest) {
  const year = yearParam(request.params)
  const term = termParam(request.params)
  const { updatedAt, ...input } = reportSchema.parse(request.body)
  return db.$transaction(async (tx) => {
    await lockYear(tx, year)
    assertTermOpen(term, await tx.clubYear.findUniqueOrThrow({ where: { startYear: year }, select: semesterSelect }))
    const key = { year_term: { year, term } }
    const found = await tx.semesterReport.findUnique({ where: key })
    // Chốt đánh giá hay chép báo cáo cũng tạo dòng này: chưa ai viết chữ nào thì trang đang mở trống không phải bản cũ.
    const blank = updatedAt === null && !!found && WRITTEN.every((field) => found[field] === null)
    if (!blank && !sameVersion(found, updatedAt)) throw conflict(STALE)
    const { submittedDocumentId } = input
    if (submittedDocumentId && !(await tx.document.count({ where: { id: submittedDocumentId, status: 'ACTIVE' } }))) {
      throw new z.ZodError([{ code: 'custom', path: ['submittedDocumentId'], message: 'Tài liệu này không còn dùng được, bạn chọn tệp khác nhé.', input: undefined }])
    }
    const data = defined(input)
    const saved = await tx.semesterReport.upsert({ where: key, create: { year, term, ...data }, update: data, select: { updatedAt: true } })
    if (submittedDocumentId) await auditYear(request, tx, year, { change: 'submittedReport', term, submittedDocumentId })
    return saved
  })
}

const copySchema = z.strictObject({ text: z.string().max(100_000).refine((value) => value.trim() !== '', 'Báo cáo đang trống nên chưa lưu được.') })

/** Giữ nguyên văn bản vừa chép, để sau này biết đã gửi gì. */
export async function saveCopiedReport(request: FastifyRequest) {
  const year = yearParam(request.params)
  const term = termParam(request.params)
  const { text: copiedText } = copySchema.parse(request.body)
  return db.$transaction(async (tx) => {
    await lockYear(tx, year)
    assertTermOpen(term, await tx.clubYear.findUniqueOrThrow({ where: { startYear: year }, select: semesterSelect }))
    const key = { year_term: { year, term } }
    const found = await tx.semesterReport.findUnique({ where: key, select: { updatedAt: true } })
    const copied = { copiedText, copiedAt: new Date() }
    const saved = await tx.semesterReport.upsert({
      where: key,
      create: { year, term, ...copied },
      // Chép không phải là sửa: giữ mốc sửa để người đang gõ dở không bị báo trùng.
      update: { ...copied, updatedAt: found?.updatedAt ?? copied.copiedAt },
      select: { copiedAt: true, updatedAt: true },
    })
    await auditYear(request, tx, year, { change: 'copyReport', term })
    return saved
  })
}

export async function exportReport(request: FastifyRequest, context: ExportsContext) {
  const year = yearParam(request.params)
  const term = termParam(request.params)
  const view = await loadReport({ startYear: String(year), term: String(term) })
  if (!view.ready) throw conflict(`Bạn đặt ngày bắt đầu học kỳ ${term} trước giúp tụi mình nhé.`)
  return createExport(request, { kind: 'year_report', filename: `so-ket-${term === 0 ? 'ca-nam' : `hoc-ky-${term}`}-${year}-${year + 1}.csv`, rows: reportRows(view) }, context)
}

const target = count.pipe(z.number().max(1_000_000, 'Chỉ tiêu này lớn quá, bạn xem lại giúp tụi mình nhé.').nullable())
const day = z.iso.date('Bạn chọn ngày giúp tụi mình nhé.').nullable()
const targetsSchema = z.strictObject({ programs: target, visits: target, members: target, posts: target, semester2StartsAt: day, semester3StartsAt: day, updatedAt: version })
const vnDay = (value: string | null) => (value ? new Date(`${value}T00:00:00+07:00`) : null)

/** Chỉ tiêu cả năm và ngày bắt đầu học kỳ 2, 3. */
export async function updateTargets(request: FastifyRequest) {
  const year = yearParam(request.params)
  const input = targetsSchema.parse(request.body)
  const second = vnDay(input.semester2StartsAt)
  const third = vnDay(input.semester3StartsAt)
  const { from, to } = schoolYearRange(year)
  const issue = (field: string, message: string) => new z.ZodError([{ code: 'custom', path: [field], message, input: undefined }])
  const outside = `Ngày này nằm ngoài năm học ${year}-${year + 1}, bạn chọn lại nhé.`
  if (second && (second <= from || second >= to)) throw issue('semester2StartsAt', outside)
  if (third && (third <= from || third >= to)) throw issue('semester3StartsAt', outside)
  if (third && !second) throw issue('semester2StartsAt', 'Bạn chọn ngày bắt đầu học kỳ 2 trước nhé.')
  if (third && second && third <= second) throw issue('semester3StartsAt', 'Học kỳ 3 cần bắt đầu sau học kỳ 2.')
  return db.$transaction(async (tx) => {
    const found = await tx.clubYear.findUnique({ where: { startYear: year }, select: { updatedAt: true } })
    await lockYear(tx, year)
    const row = await tx.clubYear.findUniqueOrThrow({ where: { startYear: year }, select: { updatedAt: true } })
    if (!sameVersion(found && row, input.updatedAt)) throw conflict(STALE)
    const saved = await tx.clubYear.update({
      where: { startYear: year },
      data: { targetPrograms: input.programs, targetVisits: input.visits, targetMembers: input.members, targetPosts: input.posts, semester2StartsAt: second, semester3StartsAt: third },
      select: { updatedAt: true },
    })
    await auditYear(request, tx, year, { change: 'targets' })
    return saved
  })
}

