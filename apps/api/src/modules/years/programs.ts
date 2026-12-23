import type { FastifyRequest } from 'fastify'
import { z } from 'zod'

import { db } from '../../db/client.js'
import type { Prisma, YearProgramStatus } from '../../db/generated/client.js'
import { schoolYearOf } from '../../lib/clubYear.js'
import { conflict, notFound } from '../../lib/errors.js'
import { AUDIT_ACTIONS, audit, AuditCategory, AuditResult } from '../audit/service.js'
import { type AuthUser, canAccessDepartment, currentUser, hasRole, isTechOnly } from '../auth/rbac.js'
import { portalAccessWhere } from '../documents/service.js'
import { createEvent, needsNoSeat } from '../events/service.js'
import { clubEventWhere, currentYear, documentSelect, eventTurnout, lockYear, outsideEventWhere, toDocument, yearChoices, yearParam } from './clubYears.js'

// Kế hoạch năm (FLOW-31, YEAR-02): quản lý ban xem, Ban Chủ nhiệm sửa.

const monthKey = (date: Date) => date.toISOString().slice(0, 7)
/** Tháng theo giờ Việt Nam của một thời điểm, dạng "2026-12". */
const vnMonth = (date: Date) => monthKey(new Date(date.getTime() + 7 * 3_600_000))
const monthDate = (month: string) => new Date(`${month}-01T00:00:00Z`)

const fieldError = (field: string, message: string) => new z.ZodError([{ code: 'custom', path: [field], message, input: undefined }])

const id = z.string().min(1).max(64)
const updatedAt = z.iso.datetime()
const programFields = z.object({
  title: z.string().trim().min(1, 'Bạn đặt tên cho việc này nhé.').max(160),
  description: z.string().trim().max(500).nullish(),
  month: z.string().regex(/^20\d{2}-(0[1-9]|1[0-2])$/, 'Bạn chọn tháng giúp tụi mình nhé.'),
  ownerId: id.nullish(),
  eventId: id.nullish(),
  projectId: id.nullish(),
  recruitmentRoundId: id.nullish(),
})
const createSchema = programFields.extend({ kind: z.enum(['PROGRAM', 'MARKER']).default('PROGRAM') })
const updateSchema = programFields.partial().extend({ status: z.enum(['PLANNED', 'DONE', 'CANCELLED']).optional(), updatedAt })
const copySchema = z
  .object({ programIds: z.array(id).max(200).default([]), eventIds: z.array(id).max(200).default([]) })
  .refine((input) => input.programIds.length + input.eventIds.length > 0, { path: ['programIds'], message: 'Bạn chọn ít nhất một việc để chép nhé.' })
const eventSchema = z.object({ updatedAt, title: z.unknown(), eventType: z.unknown(), startAt: z.unknown(), endAt: z.unknown() })

type ProgramInput = z.infer<typeof updateSchema>

const NEXT: Record<YearProgramStatus, readonly YearProgramStatus[]> = {
  PLANNED: ['DONE', 'CANCELLED'],
  DONE: ['PLANNED'],
  CANCELLED: ['PLANNED'],
}
const STATUS_LABEL: Record<YearProgramStatus, string> = { PLANNED: 'chưa xong', DONE: 'đã xong', CANCELLED: 'đã hủy' }

const personSelect = { id: true, fullName: true, avatarUrl: true } satisfies Prisma.UserSelect
const eventSelect = {
  id: true,
  title: true,
  status: true,
  startAt: true,
  audience: true,
  capacity: true,
  departmentId: true,
  qualifierStartAt: true,
  attendanceFinalizedAt: true,
} satisfies Prisma.EventSelect
const programSelect = {
  id: true,
  kind: true,
  status: true,
  inPlan: true,
  title: true,
  description: true,
  month: true,
  updatedAt: true,
  owner: { select: personSelect },
  event: { select: eventSelect },
  project: { select: { id: true, title: true, departmentId: true } },
  recruitmentRound: { select: { id: true, title: true } },
} satisfies Prisma.YearProgramSelect

type EventRow = Prisma.EventGetPayload<{ select: typeof eventSelect }>
type ProgramRow = Prisma.YearProgramGetPayload<{ select: typeof programSelect }>
type Turnout = Awaited<ReturnType<typeof eventTurnout>>

function eventView(event: EventRow, turnout: Turnout, user: AuthUser) {
  const { registered, present } = turnout(event.id)
  return {
    id: event.id,
    startAt: event.startAt,
    draft: event.status === 'DRAFT',
    /** cuộc thi có vòng loại thì ngày của buổi là chung kết */
    final: event.qualifierStartAt !== null,
    needsSeat: !needsNoSeat(event),
    capacity: event.capacity,
    registered,
    present: event.attendanceFinalizedAt ? present : null,
    canOpen: canAccessDepartment(user, event.departmentId),
  }
}

/** Buổi đã kết thúc thì việc coi như xong; buổi đã hủy thì việc lại chờ tạo buổi khác. */
function programView(program: ProgramRow, turnout: Turnout, user: AuthUser) {
  const { project, recruitmentRound } = program
  const event = program.event && program.event.status !== 'CANCELLED' ? program.event : null
  const ended = event?.status === 'ENDED' || event?.status === 'ARCHIVED'
  const state =
    program.status === 'CANCELLED' ? 'CANCELLED' : program.status === 'DONE' || ended ? 'DONE' : event || project || recruitmentRound ? 'PREPARING' : 'NEEDS_EVENT'
  return {
    id: program.id,
    kind: program.kind,
    status: program.status,
    state,
    inPlan: program.inPlan,
    title: program.title,
    description: program.description,
    month: monthKey(program.month),
    updatedAt: program.updatedAt,
    owner: program.owner,
    event: event && eventView(event, turnout, user),
    eventTitle: event?.title ?? null,
    project: project && { id: project.id, title: project.title, canOpen: canAccessDepartment(user, project.departmentId) },
    round: recruitmentRound,
  }
}

export async function getPlan(request: FastifyRequest) {
  const user = currentUser(request)
  const current = await currentYear()
  const { startYear } = request.params as { startYear: string }
  const year = startYear === 'current' ? current : yearParam(request.params)
  const [row, programs, outside, years, document] = await Promise.all([
    db.clubYear.findUnique({ where: { startYear: year }, select: { lockedAt: true } }),
    db.yearProgram.findMany({ where: { year }, select: programSelect, orderBy: [{ month: 'asc' }, { createdAt: 'asc' }, { id: 'asc' }] }),
    db.event.findMany({
      where: outsideEventWhere(year),
      select: { ...eventSelect, createdBy: { select: personSelect }, organizers: { where: { isLead: true }, take: 1, select: { user: { select: personSelect } } } },
      orderBy: [{ startAt: 'asc' }, { id: 'asc' }],
    }),
    yearChoices(year, current),
    // Giữ quyền kỹ thuật không đọc tài liệu nghiệp vụ, kể cả khi còn quản lý một ban.
    isTechOnly(user) ? null : db.document.findFirst({ where: { AND: [portalAccessWhere(user), { planOfYears: { some: { startYear: year } } }] }, select: documentSelect }),
  ])
  const turnout = await eventTurnout(db, [...programs.flatMap((program) => program.event?.id ?? []), ...outside.map((event) => event.id)])
  return {
    year,
    current,
    years,
    locked: !!row?.lockedAt,
    canEdit: hasRole(user, 'BOARD') && !row?.lockedAt,
    document: toDocument(document),
    programs: programs.map((program) => programView(program, turnout, user)),
    outside: outside.map((event) => ({
      id: event.id,
      title: event.title,
      month: vnMonth(event.startAt),
      done: event.status !== 'PUBLISHED',
      owner: event.organizers[0]?.user ?? event.createdBy,
      event: eventView(event, turnout, user),
    })),
  }
}

/** Người, buổi, dự án, đợt tuyển để chọn trong hộp thêm và sửa việc. */
export async function getPlanOptions(request: FastifyRequest) {
  const year = yearParam(request.params)
  const [people, events, projects, rounds] = await Promise.all([
    db.user.findMany({
      where: { status: 'ACTIVE', memberStatus: 'ACTIVE' },
      select: { id: true, fullName: true, department: { select: { name: true } } },
      orderBy: [{ fullName: 'asc' }, { id: 'asc' }],
    }),
    db.event.findMany({
      where: { ...linkableEvent, yearProgram: null, startAt: { gte: monthDate(`${year}-09`), lt: monthDate(`${year + 1}-11`) } },
      select: { id: true, title: true, startAt: true },
      orderBy: [{ startAt: 'asc' }, { id: 'asc' }],
    }),
    db.project.findMany({ where: { status: { not: 'ARCHIVED' } }, select: { id: true, title: true }, orderBy: [{ title: 'asc' }, { id: 'asc' }] }),
    db.recruitmentRound.findMany({ select: { id: true, title: true }, orderBy: [{ opensAt: 'desc' }, { id: 'desc' }], take: 20 }),
  ])
  return { people, events, projects, rounds }
}

// Họp nội bộ ban không gắn được: kế hoạch hiện cho mọi quản lý ban.
const linkableEvent = { audience: clubEventWhere.audience, status: { in: ['DRAFT', 'PUBLISHED', 'ENDED', 'ARCHIVED'] } } satisfies Prisma.EventWhereInput

/** Kiểm các giá trị được đổi: tháng nằm trong kế hoạch, người còn hoạt động, chỉ gắn với một thứ có thật và chưa thuộc việc khác. */
async function checkInput(tx: Prisma.TransactionClient, year: number, input: Partial<ProgramInput>, programId?: string) {
  // Kế hoạch đi hết nhiệm kỳ (31/10) nên dài hơn năm học hai tháng.
  if (input.month && (input.month < `${year}-09` || input.month > `${year + 1}-10`)) {
    throw fieldError('month', `Tháng này nằm ngoài kế hoạch, bạn chọn từ 09/${year} tới 10/${year + 1} nhé.`)
  }
  if (input.ownerId && !(await tx.user.count({ where: { id: input.ownerId, status: 'ACTIVE' } }))) {
    throw fieldError('ownerId', 'Tài khoản của bạn này không còn hoạt động. Bạn chọn người khác nhé.')
  }
  const { eventId, projectId, recruitmentRoundId } = input
  if ([eventId, projectId, recruitmentRoundId].filter(Boolean).length > 1) throw fieldError('link', 'Mỗi việc chỉ gắn với một buổi, một dự án hoặc một đợt tuyển, bạn chọn giúp một thứ nhé.')
  if (eventId) {
    const event = await tx.event.findFirst({ where: { id: eventId, ...linkableEvent }, select: { yearProgram: { select: { id: true } } } })
    if (!event) throw fieldError('link', 'Buổi này không còn hoặc chỉ dành cho một ban. Bạn chọn buổi khác nhé.')
    if (event.yearProgram && event.yearProgram.id !== programId) throw conflict('Buổi này đã gắn với một việc khác trong kế hoạch. Bạn chọn buổi khác nhé.', { field: 'link' })
  }
  if (projectId && !(await tx.project.count({ where: { id: projectId, status: { not: 'ARCHIVED' } } }))) throw fieldError('link', 'Dự án này không còn nữa, bạn chọn dự án khác nhé.')
  if (recruitmentRoundId && !(await tx.recruitmentRound.count({ where: { id: recruitmentRoundId } }))) throw fieldError('link', 'Đợt tuyển này không còn nữa, bạn chọn đợt khác nhé.')
}

const pickLinks = ({ eventId, projectId, recruitmentRoundId }: Partial<ProgramInput>) => ({ eventId: eventId ?? null, projectId: projectId ?? null, recruitmentRoundId: recruitmentRoundId ?? null })

function toData(input: Partial<ProgramInput>) {
  const { month, updatedAt: _version, ...rest } = input
  // Đổi thứ được gắn thì bỏ thứ cũ, kể cả khi người gọi chỉ gửi thứ mới.
  if (input.eventId || input.projectId || input.recruitmentRoundId) Object.assign(rest, pickLinks(input))
  return { ...Object.fromEntries(Object.entries(rest).filter(([, value]) => value !== undefined)), ...(month ? { month: monthDate(month) } : {}) }
}

export async function createProgram(request: FastifyRequest) {
  const year = yearParam(request.params)
  const input = createSchema.parse(request.body)
  return db.$transaction(async (tx) => {
    await lockYear(tx, year)
    await checkInput(tx, year, input)
    const created = await tx.yearProgram.create({
      data: { ...(toData(input) as Prisma.YearProgramUncheckedCreateInput), year },
      select: { id: true, updatedAt: true },
    })
    await auditProgram(request, tx, created.id, { year, change: 'create', month: input.month })
    return created
  })
}

export async function updateProgram(request: FastifyRequest, programId: string) {
  const input = updateSchema.parse(request.body)
  return db.$transaction(async (tx) => {
    const found = await tx.yearProgram.findUnique({ where: { id: programId }, select: { year: true } })
    if (!found) throw notFound('Tụi mình không tìm thấy việc này.')
    await lockYear(tx, found.year)
    const current = await tx.yearProgram.findUniqueOrThrow({ where: { id: programId }, select: { status: true, kind: true, ownerId: true } })
    if (input.status && (!NEXT[current.status].includes(input.status) || (current.kind === 'MARKER' && input.status === 'DONE'))) {
      throw conflict(`Việc này đang ở trạng thái ${STATUS_LABEL[current.status]} nên chưa đổi được. Bạn tải lại trang giúp tụi mình nhé.`)
    }
    // Giữ nguyên người cũ thì không kiểm lại: bạn ấy có thể đã rời CLB sau khi nhận việc.
    const { ownerId, ...others } = input
    await checkInput(tx, found.year, ownerId === current.ownerId ? others : input, programId)
    const changed = await tx.yearProgram.updateMany({ where: { id: programId, updatedAt: new Date(input.updatedAt) }, data: toData(input) })
    if (changed.count === 0) throw conflict('Có người vừa sửa việc này. Bạn tải lại để xem bản mới nhé.')
    await auditProgram(request, tx, programId, { year: found.year, change: input.status ?? 'edit', fields: Object.keys(input).filter((key) => key !== 'updatedAt') })
    return tx.yearProgram.findUniqueOrThrow({ where: { id: programId }, select: { id: true, updatedAt: true } })
  })
}

/** Tạo buổi nháp từ một việc và gắn luôn vào việc đó; phần còn lại điền ở trang của buổi. */
export async function createProgramEvent(request: FastifyRequest, programId: string) {
  const input = eventSchema.parse(request.body)
  const program = await db.yearProgram.findUnique({
    where: { id: programId },
    select: {
      ...programSelect,
      clubYear: { select: { lockedAt: true } },
      owner: { select: { department: { select: { id: true, status: true } } } },
    },
  })
  if (!program) throw notFound('Tụi mình không tìm thấy việc này.')
  if (program.clubYear.lockedAt) throw conflict('Năm học này đã chốt nên bạn chỉ có thể xem lại.')
  const linked = (program.event && program.event.status !== 'CANCELLED') || program.project || program.recruitmentRound
  const stale = program.updatedAt.getTime() !== new Date(input.updatedAt).getTime()
  if (stale || linked || program.kind !== 'PROGRAM' || program.status !== 'PLANNED') {
    throw conflict('Việc này vừa thay đổi hoặc đã có buổi rồi. Bạn tải lại trang giúp tụi mình nhé.')
  }
  const department = program.owner?.department
  const { updatedAt: _version, ...fields } = input
  try {
    const event = await createEvent(
      request,
      { ...fields, description: program.description || program.title, departmentId: department?.status === 'ACTIVE' ? department.id : null },
      // Hai người cùng bấm: người sau thấy việc đã có buổi khác nên không tạo buổi thứ hai.
      { yearProgram: { connect: { id: programId, AND: [{ eventId: program.event?.id ?? null }] } } },
    )
    return { id: event.id }
  } catch (error) {
    if ((error as { code?: string }).code === 'P2025') throw conflict('Việc này vừa có buổi rồi. Bạn tải lại trang giúp tụi mình nhé.')
    throw error
  }
}

/** Chép việc của năm khác sang: chỉ tên, mô tả, tháng. Việc đã chép rồi thì bỏ qua (FLOW-31). */
export async function copyPrograms(request: FastifyRequest) {
  const year = yearParam(request.params)
  const input = copySchema.parse(request.body)
  return db.$transaction(async (tx) => {
    await lockYear(tx, year)
    const [programs, events, existing] = await Promise.all([
      tx.yearProgram.findMany({
        where: { id: { in: input.programIds }, year: { not: year }, status: { not: 'CANCELLED' } },
        select: { id: true, year: true, kind: true, title: true, description: true, month: true },
      }),
      tx.event.findMany({ where: { ...clubEventWhere, id: { in: input.eventIds }, yearProgram: null }, select: { id: true, title: true, summary: true, startAt: true } }),
      tx.yearProgram.findMany({ where: { year }, select: { copiedFromId: true, title: true, month: true } }),
    ])
    if (programs.length !== new Set(input.programIds).size || events.length !== new Set(input.eventIds).size) {
      throw notFound('Có việc bạn chọn không còn nữa. Bạn tải lại trang rồi chọn lại nhé.')
    }
    /** cùng tháng, ở năm đích */
    const moved = (month: string, from: number) => monthDate(`${Number(month.slice(0, 4)) + year - from}${month.slice(4)}`)
    const taken = new Set(existing.map((program) => program.copiedFromId))
    const same = new Set(existing.map((program) => `${program.title}|${monthKey(program.month)}`))
    const rows = [
      ...programs
        .filter((program) => !taken.has(program.id))
        .map(({ id: copiedFromId, year: from, month, ...program }) => ({ ...program, year, copiedFromId, month: moved(monthKey(month), from) })),
      ...events
        .map((event) => ({ year, title: event.title.slice(0, 160), description: event.summary?.slice(0, 500) ?? null, month: moved(vnMonth(event.startAt), schoolYearOf(event.startAt)) }))
        .filter((event) => !same.has(`${event.title}|${monthKey(event.month)}`)),
    ]
    const { count } = await tx.yearProgram.createMany({ data: rows, skipDuplicates: true })
    if (count > 0) await auditYear(request, tx, year, { change: 'copy', count })
    return { copied: count, skipped: input.programIds.length + input.eventIds.length - count }
  })
}

const auditProgram = (request: FastifyRequest, tx: Prisma.TransactionClient, targetId: string, metadata: Record<string, unknown>) =>
  audit(request, { action: AUDIT_ACTIONS.YEAR_UPDATE, targetType: 'YEAR_PROGRAM', targetId, category: AuditCategory.BUSINESS, result: AuditResult.SUCCESS, metadata }, tx)

export const auditYear = (request: FastifyRequest, tx: Prisma.TransactionClient, year: number, metadata: Record<string, unknown>) =>
  audit(request, { action: AUDIT_ACTIONS.YEAR_UPDATE, targetType: 'CLUB_YEAR', targetId: String(year), category: AuditCategory.BUSINESS, result: AuditResult.SUCCESS, metadata }, tx)
