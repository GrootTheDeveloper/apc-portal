import type { FastifyRequest } from 'fastify'
import { z } from 'zod'

import { db } from '../../db/client.js'
import type { OfficerPosition, Prisma } from '../../db/generated/client.js'
import { termYearRange } from '../../lib/clubYear.js'
import { conflict, notFound } from '../../lib/errors.js'
import { activeRoleWhere } from '../accounts/privileged.js'
import { AUDIT_ACTIONS, audit, AuditCategory, AuditResult } from '../audit/service.js'
import { createExport, type ExportsContext } from '../exports/service.js'
import { type Client, currentYear, documentSelect, eventTurnout, lockYear, outsideEventWhere, toDocument, yearChoices, yearParam } from './clubYears.js'
import { auditYear } from './programs.js'
import { freezeStats, loadStats, statsYearSelect } from './stats.js'

// Các năm và một năm (FLOW-32, YEAR-05): chỉ Ban Chủ nhiệm.

const POSITIONS = ['CHAIR', 'VICE_STANDING', 'VICE_ACADEMIC'] as const satisfies readonly OfficerPosition[]
/** Người trong Ban Chủ nhiệm chưa được ghi chức danh thì đứng sau ba chức danh. */
const rank = (position: OfficerPosition | null) => {
  if (position === 'DEPARTMENT_HEAD') return POSITIONS.length + 1
  const index = POSITIONS.findIndex((item) => item === position)
  return index < 0 ? POSITIONS.length : index
}

const holderSelect = { id: true, fullName: true, avatarUrl: true, phoneNumber: true, memberStatus: true } satisfies Prisma.UserSelect
const officerSelect = {
  id: true,
  position: true,
  fullName: true,
  department: { select: { id: true, name: true } },
  user: { select: holderSelect },
} satisfies Prisma.ClubYearOfficerSelect

type Officer = {
  id: string
  position: OfficerPosition | null
  department: { id: string; name: string } | null
  fullName: string
  avatarUrl: string | null
  phoneNumber: string | null
}

const byRank = (a: Officer, b: Officer) => rank(a.position) - rank(b.position) || a.fullName.localeCompare(b.fullName, 'vi') || a.id.localeCompare(b.id)
/** Số Zalo chỉ để nhắn người còn trong CLB. */
const phoneOf = (user: { memberStatus: string; phoneNumber: string | null } | null) => (user && (user.memberStatus === 'ACTIVE' || user.memberStatus === 'PAUSED') ? user.phoneNumber : null)

function savedOfficer(row: Prisma.ClubYearOfficerGetPayload<{ select: typeof officerSelect }>): Officer {
  return {
    id: row.id,
    position: row.position,
    department: row.department,
    fullName: row.user?.fullName ?? row.fullName,
    avatarUrl: row.user?.avatarUrl ?? null,
    phoneNumber: phoneOf(row.user),
  }
}

/** Năm đang chạy lấy từ vai đang có hiệu lực; năm khác lấy danh sách đã ghi lại lúc khép năm. */
async function currentOfficers(now = new Date()): Promise<Officer[]> {
  const roles = await db.userRole.findMany({
    where: { role: { in: ['BOARD', 'DEPARTMENT_MANAGER'] }, user: { status: 'ACTIVE' }, ...activeRoleWhere(now) },
    select: { id: true, role: true, position: true, department: { select: { id: true, name: true } }, user: { select: holderSelect } },
  })
  return roles.map(({ id, role, position, department, user }) => ({
    id,
    position: role === 'BOARD' ? position : 'DEPARTMENT_HEAD',
    department: role === 'BOARD' ? null : department,
    fullName: user.fullName,
    avatarUrl: user.avatarUrl,
    phoneNumber: phoneOf(user),
  }))
}

export async function listYears() {
  const current = await currentYear()
  const [rows, running] = await Promise.all([
    db.clubYear.findMany({
      select: { ...statsYearSelect, isManual: true, note: true, closedAt: true, officers: { where: { position: { in: [...POSITIONS] } }, select: officerSelect } },
      orderBy: { startYear: 'desc' },
    }),
    currentOfficers(),
  ])
  // Năm nay chưa ai mở kế hoạch thì chưa có dòng trong database, vẫn phải hiện.
  const blank = { startYear: current, status: 'RUNNING' as const, isManual: false, note: null, closedAt: null, lockedAt: null, manualStats: null, finalStats: null, _count: { members: 0 }, reports: [], officers: [] }
  const years = rows.some((row) => row.startYear === current) ? rows : [...rows, blank].sort((a, b) => b.startYear - a.startYear)
  const stats = await loadStats(db, years)
  return {
    current,
    items: years.map((row) => {
      const officers = row.startYear === current ? running.filter((officer) => officer.position !== 'DEPARTMENT_HEAD') : row.officers.map(savedOfficer)
      return {
        year: row.startYear,
        status: row.startYear === current ? 'RUNNING' : row.status,
        isManual: row.isManual,
        note: row.note,
        closedAt: row.closedAt,
        lockedAt: row.lockedAt,
        officers: officers.sort(byRank).map(({ id, fullName, avatarUrl }) => ({ id, fullName, avatarUrl })),
        stats: stats.get(row.startYear)!,
      }
    }),
  }
}

const PAPER_ORDER = ['PLAN', 'PROPOSAL', 'ROOM', 'BUDGET', 'REPORT']
const eventSelect = {
  id: true,
  title: true,
  startAt: true,
  summary: true,
  status: true,
  attendanceFinalizedAt: true,
  publicNote: true,
  handoverNote: true,
  papers: { select: { kind: true, status: true, statusDate: true } },
  documents: { where: { status: 'ACTIVE' }, select: documentSelect, orderBy: [{ createdAt: 'asc' }, { id: 'asc' }] },
} satisfies Prisma.EventSelect

/** Chương trình của một năm: việc trong kế hoạch và buổi CLB tổ chức thêm. */
async function loadPrograms(client: Client, year: number) {
  const [programs, outside] = await Promise.all([
    client.yearProgram.findMany({
      where: { year, kind: 'PROGRAM', status: { not: 'CANCELLED' } },
      select: { id: true, title: true, description: true, month: true, dateLabel: true, attendeeText: true, rating: true, lesson: true, event: { select: eventSelect } },
    }),
    client.event.findMany({ where: outsideEventWhere(year), select: eventSelect }),
  ])
  const events = [...outside, ...programs.flatMap((program) => (program.event && program.event.status !== 'CANCELLED' ? [program.event] : []))]
  const ids = events.map((event) => event.id)
  const [turnout, ratings] = await Promise.all([
    eventTurnout(client, ids),
    client.surveyResponse.groupBy({ by: ['eventId'], where: { eventId: { in: ids } }, _avg: { rating: true } }),
  ])
  const ratingOf = new Map(ratings.map((row) => [row.eventId, row._avg.rating]))
  /** Buổi cũ nhập lại không có danh sách điểm danh thì dùng chữ đã ghi, không hiện 0 người. */
  const attendees = (event: (typeof events)[number] | null, text: string | null) => {
    const present = event?.attendanceFinalizedAt ? turnout(event.id).present : null
    return present || (text ?? event?.publicNote ?? present)
  }
  const eventPart = (event: (typeof events)[number]) => ({
    startAt: event.startAt,
    rating: ratingOf.get(event.id) ?? null,
    papers: [...event.papers].sort((a, b) => PAPER_ORDER.indexOf(a.kind) - PAPER_ORDER.indexOf(b.kind)),
    documents: event.documents.flatMap((document) => toDocument(document) ?? []),
  })
  const none = { startAt: null, rating: null, papers: [], documents: [] }
  return [
    ...programs.map((program) => {
      const event = program.event && program.event.status !== 'CANCELLED' ? program.event : null
      const part = event ? eventPart(event) : none
      return {
        ...part,
        id: program.id,
        source: 'PROGRAM' as const,
        title: program.title,
        description: program.description ?? event?.summary ?? null,
        month: program.month.toISOString().slice(0, 7),
        dateLabel: program.dateLabel,
        attendees: attendees(event, program.attendeeText),
        rating: part.rating ?? (program.rating === null ? null : Number(program.rating)),
        lesson: event?.handoverNote ?? program.lesson,
        // Chương trình kéo dài nhiều tháng thì xếp theo tháng bắt đầu, không theo ngày của buổi.
        sortAt: program.dateLabel ? program.month : (event?.startAt ?? program.month),
      }
    }),
    ...outside.map((event) => ({
      ...eventPart(event),
      attendees: attendees(event, null),
      id: event.id,
      source: 'EVENT' as const,
      title: event.title,
      description: event.summary,
      month: null,
      dateLabel: null,
      lesson: event.handoverNote,
      sortAt: event.startAt,
    })),
  ].sort((a, b) => a.sortAt.getTime() - b.sortAt.getTime() || a.title.localeCompare(b.title, 'vi'))
}

export async function getYear(request: FastifyRequest) {
  const year = yearParam(request.params)
  const current = await currentYear()
  const isCurrent = year === current
  const [row, years, programs, departments, running] = await Promise.all([
    db.clubYear.findUnique({
      where: { startYear: year },
      select: {
        ...statsYearSelect,
        isManual: true,
        note: true,
        closedAt: true,
        officers: { select: officerSelect },
        planDocument: { select: documentSelect },
        reports: { select: { term: true, fanpagePosts: true, fanpageFollowers: true, retentionText: true, submittedDocument: { select: documentSelect } }, orderBy: { term: 'asc' } },
        handover: { select: { status: true, effectiveAt: true, proposalDocument: { select: documentSelect } } },
      },
    }),
    yearChoices(year, current),
    loadPrograms(db, year),
    db.department.findMany({ where: { status: 'ACTIVE' }, select: { id: true, name: true }, orderBy: [{ order: 'asc' }, { name: 'asc' }] }),
    isCurrent ? currentOfficers() : [],
  ])
  const blank = { startYear: year, status: isCurrent ? ('RUNNING' as const) : ('PLANNED' as const), lockedAt: null, manualStats: null, finalStats: null, _count: { members: 0 }, reports: [] }
  const stats = (await loadStats(db, [row ?? blank])).get(year)!
  const officers = (isCurrent ? running : (row?.officers ?? []).map(savedOfficer)).sort(byRank)
  const wholeYear = row?.reports.find((report) => report.term === 0)
  const proposal = toDocument(row?.handover?.proposalDocument)
  return {
    year,
    current,
    years,
    status: isCurrent ? 'RUNNING' : (row?.status ?? 'PLANNED'),
    isManual: row?.isManual ?? false,
    note: row?.note ?? null,
    closedAt: row?.closedAt ?? null,
    lockedAt: row?.lockedAt ?? null,
    stats,
    /** số bạn trong danh sách đã ghi lại của năm; năm nay thì xem ở mục Thành viên */
    memberList: isCurrent ? null : (row?._count.members ?? 0),
    retention: wholeYear?.retentionText ?? null,
    programs: programs.map(({ sortAt: _sortAt, ...program }) => program),
    officers,
    /** bàn giao cho năm này; sang năm trước ngày bàn giao mà chưa soạn thì vẫn cần lối vào */
    handover: row?.handover?.status ?? (isCurrent && new Date() < termYearRange(year).from ? 'DRAFT' : null),
    vacancies: [
      ...POSITIONS.filter((position) => !officers.some((officer) => officer.position === position)).map((position) => ({ position, department: null })),
      ...departments.filter(({ id }) => !officers.some((officer) => officer.department?.id === id)).map((department) => ({ position: 'DEPARTMENT_HEAD' as const, department })),
    ],
    documents: {
      plan: toDocument(row?.planDocument),
      report: toDocument(wholeYear?.submittedDocument),
      proposal: proposal && { ...proposal, effectiveAt: row!.handover!.effectiveAt },
    },
  }
}

const memberSelect = {
  department: { select: { name: true } },
  user: { select: { id: true, fullName: true, avatarUrl: true, studentId: true, className: true } },
} satisfies Prisma.ClubYearMemberSelect
async function savedMembers(year: number) {
  const rows = await db.clubYearMember.findMany({ where: { year }, select: memberSelect })
  return rows.sort((a, b) => a.user.fullName.localeCompare(b.user.fullName, 'vi') || a.user.id.localeCompare(b.user.id))
}

export async function listYearMembers(request: FastifyRequest) {
  const rows = await savedMembers(yearParam(request.params))
  return { items: rows.map(({ user, department }) => ({ id: user.id, fullName: user.fullName, avatarUrl: user.avatarUrl, department: department?.name ?? null })) }
}

const updateSchema = z.object({ planDocumentId: z.string().min(1).max(64) })

/** Gắn tệp kế hoạch cho năm chưa có tệp. Đổi tệp khác thì tải phiên bản mới ở mục Tài liệu. */
export async function updateYear(request: FastifyRequest) {
  const year = yearParam(request.params)
  const { planDocumentId } = updateSchema.parse(request.body)
  return db.$transaction(async (tx) => {
    await lockYear(tx, year)
    const document = await tx.document.findFirst({ where: { id: planDocumentId, status: 'ACTIVE' }, select: { id: true } })
    if (!document) throw new z.ZodError([{ code: 'custom', path: ['planDocumentId'], message: 'Tài liệu này không còn dùng được, bạn chọn tệp khác nhé.', input: undefined }])
    const changed = await tx.clubYear.updateMany({
      where: { startYear: year, OR: [{ planDocumentId: null }, { planDocument: { status: 'ARCHIVED' } }] },
      data: { planDocumentId },
    })
    if (changed.count === 0) throw conflict('Năm học này đã có tệp kế hoạch rồi. Bạn tải lại trang giúp tụi mình nhé.')
    await auditYear(request, tx, year, { change: 'planDocument', planDocumentId })
    return { year, planDocumentId }
  })
}

const reasonSchema = z.object({ reason: z.string().trim().min(1, 'Bạn ghi lý do mở lại giúp tụi mình nhé.').max(500) })

export async function reopenYear(request: FastifyRequest) {
  const year = yearParam(request.params)
  const { reason } = reasonSchema.parse(request.body)
  return db.$transaction(async (tx) => {
    const changed = await tx.clubYear.updateMany({ where: { startYear: year, lockedAt: { not: null } }, data: { lockedAt: null } })
    if (changed.count === 0) throw conflict('Năm học này đang mở sẵn rồi. Bạn tải lại trang để xem nhé.')
    await audit(
      request,
      { action: AUDIT_ACTIONS.YEAR_REOPEN, targetType: 'CLUB_YEAR', targetId: String(year), category: AuditCategory.BUSINESS, result: AuditResult.SUCCESS, reason },
      tx,
    )
    return { year, lockedAt: null }
  })
}

/** Khóa lại năm đã khép và từng mở ra sửa. Khép năm đang chạy là việc của Sang năm mới. */
export async function relockYear(request: FastifyRequest) {
  const year = yearParam(request.params)
  return db.$transaction(async (tx) => {
    const now = new Date()
    const changed = await tx.clubYear.updateMany({ where: { startYear: year, status: 'CLOSED', lockedAt: null }, data: { lockedAt: now } })
    if (changed.count === 0) throw conflict('Năm học này chưa khép hoặc đã khóa rồi nên chưa khóa lại được.')
    const row = await tx.clubYear.findUniqueOrThrow({ where: { startYear: year }, select: { ...statsYearSelect, closedAt: true } })
    await tx.clubYear.update({ where: { startYear: year }, data: { finalStats: await freezeStats(tx, row), closedAt: row.closedAt ?? now }, select: { startYear: true } })
    await audit(request, { action: AUDIT_ACTIONS.YEAR_LOCK, targetType: 'CLUB_YEAR', targetId: String(year), category: AuditCategory.BUSINESS, result: AuditResult.SUCCESS }, tx)
    return { year, lockedAt: now }
  })
}

const exportSchema = z.object({ kind: z.enum(['programs', 'members']) })
const vnDate = new Intl.DateTimeFormat('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh', day: '2-digit', month: '2-digit', year: 'numeric' })

export async function exportYear(request: FastifyRequest, context: ExportsContext) {
  const year = yearParam(request.params)
  const { kind } = exportSchema.parse(request.body)
  const rows =
    kind === 'programs'
      ? (await loadPrograms(db, year)).map((program) => ({
          'Thời gian': program.dateLabel ?? (program.startAt ? vnDate.format(program.startAt) : `${program.month!.slice(5)}/${program.month!.slice(0, 4)}`),
          'Chương trình': program.title,
          'Người tới': program.attendees ?? '',
          'Hài lòng (trên 5)': program.rating === null ? '' : Math.round(program.rating * 10) / 10,
          'Lời dặn': program.lesson ?? '',
        }))
      : (await savedMembers(year)).map(({ user, department }) => ({ 'Họ và tên': user.fullName, MSSV: user.studentId ?? '', Lớp: user.className ?? '', Ban: department?.name ?? '' }))
  if (rows.length === 0) throw notFound('Năm học này chưa có gì để tải.')
  return createExport(request, { kind: 'year_report', filename: `${kind === 'programs' ? 'chuong-trinh' : 'thanh-vien'}-${year}-${year + 1}.csv`, rows }, context)
}
