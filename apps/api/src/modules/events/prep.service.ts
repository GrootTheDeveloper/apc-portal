import type { FastifyReply, FastifyRequest } from 'fastify'
import { z } from 'zod'

import { db } from '../../db/client.js'
import type { Prisma, TaskAuto } from '../../db/generated/client.js'
import { conflict, notFound } from '../../lib/errors.js'
import { vnDay } from '../../lib/vnTime.js'
import { AUDIT_ACTIONS, audit, type AuditActionName, AuditCategory, AuditResult } from '../audit/service.js'
import { type AuthUser, canAccessDepartment, currentUser, departmentScope } from '../auth/rbac.js'
import { consentedSubjects, webState } from '../consent/service.js'
import { eventOrganizerFaces } from '../faces/people.js'
import { sendStoredFile } from '../files/service.js'
import type { FileStorage } from '../files/storage.js'
import { notify } from '../notices/notify.js'
import { findNoPhoto } from '../portal/home.js'
import { CONTEST_TYPE } from './certificates.js'
import { TASK_TEMPLATES, type TemplateKey } from './prepTemplates.js'
import { optionalText } from './service.js'

// Chuẩn bị một buổi (EVT-20): việc theo ba chặng, ban tổ chức, giấy tờ với trường. Có tên ở đây không có thêm quyền nào.

const LEAD_LABEL = 'Trưởng ban tổ chức'
const FORMER_LEAD_LABEL = 'Thành viên ban tổ chức'

const fieldError = (field: string, message: string) => new z.ZodError([{ code: 'custom', path: [field], message, input: undefined }])

export const isEditableStatus = (status: string) => status !== 'CANCELLED' && status !== 'ARCHIVED'

/** Khóa dòng của buổi rồi đọc lại: mọi lệnh ghi ở phần Chuẩn bị và Tổng kết xếp hàng qua đây. */
export async function lockEditableEvent(tx: Prisma.TransactionClient, id: string) {
  await tx.$queryRaw`SELECT id FROM events WHERE id = ${id} FOR UPDATE`
  const event = await tx.event.findUnique({
    where: { id },
    select: { title: true, status: true, startAt: true, endAt: true, postponedAt: true, cancelledAt: true, partner: true, departmentId: true, handoverNote: true, budget: true, updatedAt: true },
  })
  if (!event) throw notFound('Tụi mình không tìm thấy buổi này.')
  if (!isEditableStatus(event.status)) throw conflict(`Buổi này đã ${event.status === 'CANCELLED' ? 'hủy' : 'lưu trữ'} nên phần này không sửa được nữa.`)
  return event
}

const IN_CLUB: Prisma.UserWhereInput = { memberStatus: 'ACTIVE', status: { not: 'INACTIVE' } }

/** Chỉ giao cho người đang sinh hoạt trong CLB. */
async function assertInClub(tx: Prisma.TransactionClient, id: string, field: string) {
  if (!(await tx.user.count({ where: { id, ...IN_CLUB } }))) throw fieldError(field, 'Bạn này hiện không còn sinh hoạt trong CLB. Bạn chọn người khác giúp nhé.')
}

// ─── Đọc ────────────────────────────────────────────────────────────────────

/** Buổi gần nhất giống buổi này: cùng chuỗi, rồi trùng tên, rồi cùng loại. Số người và lời dặn chỉ lấy từ buổi người gọi quản lý được. */
async function findPrevious(user: AuthUser, event: { id: string; title: string; seriesName: string | null; eventType: string; startAt: Date }) {
  const rows = await db.event.findMany({
    where: {
      AND: [
        departmentScope(user),
        { OR: [{ title: event.title }, { eventType: event.eventType }, ...(event.seriesName ? [{ seriesName: event.seriesName }] : [])] },
      ],
      id: { not: event.id },
      startAt: { lt: event.startAt },
      attendanceFinalizedAt: { not: null },
      // Buổi cũ nhập lại không có danh sách người tới thì không có gì để so.
      registrations: { some: { status: 'REGISTERED', attendanceStatus: 'PRESENT' } },
    },
    orderBy: [{ startAt: 'desc' }, { id: 'desc' }],
    take: 50,
    select: {
      title: true,
      seriesName: true,
      handoverNote: true,
      _count: { select: { registrations: { where: { status: 'REGISTERED', attendanceStatus: 'PRESENT' } } } },
    },
  })
  const best = (event.seriesName && rows.find((row) => row.seriesName === event.seriesName)) || rows.find((row) => row.title === event.title) || rows[0]
  return best ? { title: best.title, presentCount: best._count.registrations, handoverNote: best.handoverNote } : null
}

/** Lời dặn mới nhất của buổi cùng kiểu, hiện khi chép việc từ mẫu. */
const findAdvice = (user: AuthUser, event: { id: string; startAt: Date }, contest: boolean) =>
  db.event.findFirst({
    where: { ...departmentScope(user), id: { not: event.id }, startAt: { lt: event.startAt }, handoverNote: { not: null }, eventType: contest ? CONTEST_TYPE : { not: CONTEST_TYPE } },
    orderBy: [{ startAt: 'desc' }, { id: 'desc' }],
    select: { title: true, handoverNote: true },
  })

const personSelect = { id: true, fullName: true, avatarUrl: true } satisfies Prisma.UserSelect

export async function getPrep(request: FastifyRequest, id: string) {
  const user = currentUser(request)
  const event = await db.event.findUnique({
    where: { id },
    select: {
      id: true,
      title: true,
      seriesName: true,
      eventType: true,
      status: true,
      audience: true,
      startAt: true,
      endAt: true,
      partner: true,
      clubRole: true,
      budget: true,
      postponedAt: true,
      checkInOpenedAt: true,
      attendanceFinalizedAt: true,
      tasks: {
        where: { archivedAt: null },
        orderBy: [{ dueAt: { sort: 'asc', nulls: 'last' } }, { createdAt: 'asc' }, { id: 'asc' }],
        select: {
          id: true,
          title: true,
          phase: true,
          auto: true,
          dueAt: true,
          doneAt: true,
          assignee: { select: { ...personSelect, departmentId: true, showZalo: true, phoneNumber: true } },
        },
      },
      organizers: { orderBy: [{ isLead: 'desc' }, { label: 'asc' }, { userId: 'asc' }], select: { label: true, isLead: true, user: { select: personSelect } } },
      papers: { select: { kind: true, status: true, statusDate: true, place: true, note: true, storedFile: { select: { originalName: true, scanStatus: true } } } },
      posts: { where: { status: 'PUBLISHED' }, orderBy: { publishedAt: 'asc' }, take: 1, select: { publishedAt: true } },
    },
  })
  if (!event) throw notFound('Tụi mình không tìm thấy buổi này.')
  const organizerIds = event.organizers.map((row) => row.user.id)
  const [noPhoto, previous, workshopAdvice, contestAdvice, onWeb, agreed] = await Promise.all([
    findNoPhoto([id]),
    findPrevious(user, event),
    findAdvice(user, event, false),
    findAdvice(user, event, true),
    eventOrganizerFaces(id),
    consentedSubjects('PUBLIC_NAME', organizerIds),
  ])
  const shownIds = new Set(onWeb.map((person) => person.userId))

  const report = event.papers.find((paper) => paper.kind === 'REPORT' && paper.status !== 'RETURNED')
  /** Việc tự đánh dấu thì xong lúc nào là tính từ dữ liệu của buổi. */
  const autoDoneAt: Record<TaskAuto, Date | null> = {
    SHOW_CODE: event.checkInOpenedAt,
    FINALIZE: event.attendanceFinalizedAt,
    RECAP_POST: event.posts[0]?.publishedAt ?? null,
    SUBMIT_REPORT: report?.statusDate ?? null,
  }
  const now = new Date()
  const editable = isEditableStatus(event.status)
  const tasks = event.tasks.map(({ assignee, auto, ...task }) => {
    const doneAt = auto ? autoDoneAt[auto] : task.doneAt
    // Buổi đã hủy hay lưu trữ thì không còn việc nào trễ để nhắc; đang hoãn thì chờ ngày mới.
    const late = editable && !event.postponedAt && !doneAt && task.dueAt !== null && task.dueAt < now
    // Số Zalo chỉ để nhắc việc trễ, và chỉ của người trong ban mình quản lý hoặc người đã cho xem.
    const phone = late && assignee && (assignee.showZalo || canAccessDepartment(user, assignee.departmentId)) ? assignee.phoneNumber : null
    return { ...task, auto, doneAt, late, assignee: assignee && { id: assignee.id, fullName: assignee.fullName, avatarUrl: assignee.avatarUrl, phone } }
  })
  const titles = new Set(tasks.map((task) => task.title))
  const autos = new Set(tasks.map((task) => task.auto))
  const advice = { WORKSHOP: workshopAdvice, CONTEST: contestAdvice }

  return {
    title: event.title,
    audience: event.audience,
    startAt: event.startAt,
    endAt: event.endAt,
    hasPartner: event.partner !== null,
    clubRole: event.clubRole,
    budget: event.budget,
    editable,
    tasks,
    organizers: event.organizers.map(({ user: person, ...row }) => ({ ...row, ...person, web: webState(shownIds.has(person.id), agreed.has(person.id)) })),
    papers: event.papers.map(({ storedFile, ...paper }) => ({ ...paper, fileName: storedFile?.scanStatus === 'CLEAN' ? storedFile.originalName : null })),
    noPhoto: noPhoto.map((person) => person.name),
    previous,
    defaultTemplate: event.eventType === CONTEST_TYPE ? 'CONTEST' : 'WORKSHOP',
    templates: (Object.keys(TASK_TEMPLATES) as TemplateKey[]).map((key) => ({
      key,
      label: TASK_TEMPLATES[key].label,
      /** `taken`: buổi này đã có việc đó */
      tasks: TASK_TEMPLATES[key].tasks.map((item) => ({ key: item.key, title: item.title, taken: titles.has(item.title) || (item.auto !== undefined && autos.has(item.auto)) })),
      advice: advice[key],
    })),
  }
}

/** Người chọn được khi giao việc hay thêm vào ban tổ chức. */
export async function listPrepPeople() {
  const people = await db.user.findMany({
    where: IN_CLUB,
    orderBy: [{ fullName: 'asc' }, { id: 'asc' }],
    take: 500,
    select: { id: true, fullName: true, department: { select: { name: true } } },
  })
  return { people }
}

// ─── Việc ───────────────────────────────────────────────────────────────────

const taskFields = z.object({
  title: z.string().trim().min(1, 'Bạn ghi tên việc giúp tụi mình nhé.').max(200),
  phase: z.enum(['BEFORE', 'DURING', 'AFTER']),
  dueAt: z.iso
    .datetime({ offset: true })
    .transform((value) => new Date(value))
    .nullish(),
  assigneeId: z.string().min(1).max(64).nullish(),
})
const taskPatch = taskFields.partial().extend({ done: z.boolean().optional(), archived: z.boolean().optional() })
const templateBody = z.object({ template: z.enum(['WORKSHOP', 'CONTEST']), keys: z.array(z.string().max(40)).min(1, 'Bạn chọn ít nhất một việc nhé.').max(20) })

const auditTask = (request: FastifyRequest, tx: Prisma.TransactionClient, action: AuditActionName, targetId: string, metadata: Record<string, unknown>) =>
  audit(request, { action, targetType: 'DEPARTMENT_TASK', targetId, category: AuditCategory.BUSINESS, result: AuditResult.SUCCESS, metadata }, tx)

export async function createEventTask(request: FastifyRequest, eventId: string, rawBody: unknown) {
  const user = currentUser(request)
  const input = taskFields.parse(rawBody)
  const assigneeId = input.assigneeId ?? null
  const data = { eventId, title: input.title, phase: input.phase, dueAt: input.dueAt ?? null, assigneeId, createdById: user.id }
  return db.$transaction(async (tx) => {
    await lockEditableEvent(tx, eventId)
    // Bấm hai lần, hay gửi lại sau khi rớt mạng: việc y hệt còn đang mở thì dùng luôn.
    const same = await tx.departmentTask.findFirst({ where: { ...data, auto: null, doneAt: null, archivedAt: null }, select: { id: true } })
    if (same) return same
    if (assigneeId) await assertInClub(tx, assigneeId, 'assigneeId')
    const { id } = await tx.departmentTask.create({ data, select: { id: true } })
    await notify(tx, { type: 'TASK_ASSIGNED', refId: id, userIds: [assigneeId], actorId: user.id })
    await auditTask(request, tx, AUDIT_ACTIONS.DEPARTMENT_TASK_CREATE, id, { eventId })
    return { id }
  })
}

/** Chép các việc đã chọn từ mẫu. Việc buổi này có rồi thì bỏ qua, nên bấm hai lần không ra việc đôi. */
export async function copyTemplateTasks(request: FastifyRequest, eventId: string, rawBody: unknown) {
  const user = currentUser(request)
  const { template, keys } = templateBody.parse(rawBody)
  return db.$transaction(async (tx) => {
    const event = await lockEditableEvent(tx, eventId)
    const existing = await tx.departmentTask.findMany({ where: { eventId, archivedAt: null }, select: { title: true, auto: true } })
    const now = new Date()
    const picked = TASK_TEMPLATES[template].tasks.filter(
      (item) => keys.includes(item.key) && !existing.some((task) => task.title === item.title || (item.auto !== undefined && task.auto === item.auto)),
    )
    const { count } = await tx.departmentTask.createMany({
      data: picked.map((item) => {
        const dueAt = item.dueAt({ startAt: event.startAt, endAt: event.endAt, hasPartner: event.partner !== null })
        // Mốc của mẫu đã qua thì để trống, không tạo ra việc vừa có đã trễ.
        return { eventId, title: item.title, phase: item.phase, auto: item.auto ?? null, dueAt: dueAt < now ? null : dueAt, createdById: user.id }
      }),
    })
    if (count > 0) {
      await audit(
        request,
        { action: AUDIT_ACTIONS.DEPARTMENT_TASK_CREATE, targetType: 'EVENT', targetId: eventId, category: AuditCategory.BUSINESS, result: AuditResult.SUCCESS, metadata: { template, count } },
        tx,
      )
    }
    return { created: count }
  })
}

/** Sửa, đánh dấu xong, bỏ hoặc lấy lại một việc. */
export async function updateEventTask(request: FastifyRequest, eventId: string, taskId: string, rawBody: unknown) {
  const user = currentUser(request)
  const { done, archived, ...fields } = taskPatch.parse(rawBody)
  return db.$transaction(async (tx) => {
    await lockEditableEvent(tx, eventId)
    const task = await tx.departmentTask.findFirst({ where: { id: taskId, eventId }, select: { auto: true, assigneeId: true, doneAt: true, archivedAt: true } })
    if (!task || (task.archivedAt && archived !== false)) throw notFound('Tụi mình không tìm thấy việc này.')
    if (done !== undefined && task.auto) throw conflict('Việc này tự đánh dấu khi bạn làm xong, nên không cần đánh dấu tay.')
    const assigned = fields.assigneeId && fields.assigneeId !== task.assigneeId ? fields.assigneeId : null
    if (assigned) await assertInClub(tx, assigned, 'assigneeId')

    const now = new Date()
    await tx.departmentTask.update({
      where: { id: taskId },
      data: {
        ...(fields.title !== undefined && { title: fields.title }),
        ...(fields.phase !== undefined && { phase: fields.phase }),
        ...(fields.dueAt !== undefined && { dueAt: fields.dueAt }),
        ...(fields.assigneeId !== undefined && { assigneeId: fields.assigneeId }),
        // Đánh dấu lại việc đã xong thì giữ ngày xong lần đầu.
        ...(done !== undefined && { doneAt: done ? (task.doneAt ?? now) : null }),
        ...(archived !== undefined && { archivedAt: archived ? now : null }),
      } satisfies Prisma.DepartmentTaskUncheckedUpdateInput,
    })
    await notify(tx, { type: 'TASK_ASSIGNED', refId: taskId, userIds: [assigned], actorId: user.id })
    if (done !== undefined) await auditTask(request, tx, AUDIT_ACTIONS.DEPARTMENT_TASK_DONE, taskId, { eventId, done })
    if (archived !== undefined) await auditTask(request, tx, AUDIT_ACTIONS.DEPARTMENT_TASK_ARCHIVE, taskId, { eventId, archived })
    return { id: taskId }
  })
}

// ─── Ban tổ chức ────────────────────────────────────────────────────────────

const organizerBody = z.discriminatedUnion('isLead', [
  z.object({ isLead: z.literal(true) }),
  z.object({ isLead: z.literal(false), label: z.string().trim().min(1, 'Bạn ghi phần bạn ấy lo giúp tụi mình nhé.').max(60) }),
])

/** Thêm một người, đổi phần việc, hoặc đặt làm trưởng ban tổ chức. Mỗi buổi chỉ một trưởng ban. */
export async function saveOrganizer(eventId: string, userId: string, rawBody: unknown) {
  const input = organizerBody.parse(rawBody)
  const data = { isLead: input.isLead, label: input.isLead ? LEAD_LABEL : input.label }
  return db.$transaction(async (tx) => {
    await lockEditableEvent(tx, eventId)
    if (!(await tx.eventOrganizer.count({ where: { eventId, userId } }))) await assertInClub(tx, userId, 'userId')
    if (input.isLead) {
      await tx.eventOrganizer.updateMany({ where: { eventId, isLead: true, userId: { not: userId } }, data: { isLead: false, label: FORMER_LEAD_LABEL } })
    }
    await tx.eventOrganizer.upsert({ where: { eventId_userId: { eventId, userId } }, create: { eventId, userId, ...data }, update: data })
    return { userId, ...data }
  })
}

export async function removeOrganizer(eventId: string, userId: string) {
  return db.$transaction(async (tx) => {
    await lockEditableEvent(tx, eventId)
    const { count } = await tx.eventOrganizer.deleteMany({ where: { eventId, userId } })
    if (count === 0) throw notFound('Bạn này không còn trong ban tổ chức. Bạn tải lại trang để xem danh sách mới nhất nhé.')
    return { userId }
  })
}

// ─── Giấy tờ với trường ─────────────────────────────────────────────────────

const paperKind = z.enum(['PLAN', 'PROPOSAL', 'ROOM', 'BUDGET', 'REPORT'])
/** Loại giấy nằm trên đường dẫn: sai loại là không có trang này. */
function parseKind(raw: string) {
  const kind = paperKind.safeParse(raw)
  if (!kind.success) throw notFound('Tụi mình không tìm thấy loại giấy này.')
  return kind.data
}

const paperBody = z.object({
  status: z.enum(['SUBMITTED', 'APPROVED', 'RETURNED']),
  date: z.iso.date('Bạn chọn ngày giúp tụi mình nhé.').refine((date) => date <= vnDay(new Date()), 'Ngày này chưa tới, bạn xem lại giúp nhé.'),
  place: optionalText(200),
  note: optionalText(500),
  /** không gửi là giữ tệp đang có, null là gỡ tệp */
  storedFileId: z.string().min(1).max(64).nullish(),
})

/** Chỉ nhận tài liệu do chính người gọi tải lên, đã quét xong và chưa gắn vào đâu, để không ai mượn mã tệp mà đọc giấy của ban khác. */
async function assertPaperFile(tx: Prisma.TransactionClient, userId: string, fileId: string) {
  const file = await tx.storedFile.findFirst({
    where: { id: fileId, purpose: 'DOCUMENT', uploadedById: userId, documentVersions: { none: {} }, eventPapers: { none: {} } },
    select: { scanStatus: true },
  })
  if (!file) throw fieldError('storedFileId', 'Tụi mình không tìm thấy tệp này. Bạn tải lại giúp nhé.')
  if (file.scanStatus !== 'CLEAN') throw fieldError('storedFileId', 'Tệp đang được kiểm tra, bạn đợi một phút rồi lưu lại nhé.')
}

export async function savePaper(request: FastifyRequest, eventId: string, rawKind: string, rawBody: unknown) {
  const user = currentUser(request)
  const kind = parseKind(rawKind)
  const { date, storedFileId, ...input } = paperBody.parse(rawBody)
  return db.$transaction(async (tx) => {
    await lockEditableEvent(tx, eventId)
    const where = { eventId_kind: { eventId, kind } }
    const current = await tx.eventPaper.findUnique({ where, select: { storedFileId: true, status: true } })
    if (storedFileId && storedFileId !== current?.storedFileId) await assertPaperFile(tx, user.id, storedFileId)
    const data = {
      status: input.status,
      statusDate: new Date(`${date}T00:00:00+07:00`),
      place: input.place ?? null,
      note: input.note ?? null,
      ...(storedFileId !== undefined && { storedFileId }),
    }
    const paper = await tx.eventPaper.upsert({ where, create: { eventId, kind, ...data }, update: data, select: { kind: true, status: true, statusDate: true, place: true, note: true } })
    await audit(
      request,
      {
        action: AUDIT_ACTIONS.EVENT_PAPER,
        targetType: 'EVENT',
        targetId: eventId,
        category: AuditCategory.BUSINESS,
        result: AuditResult.SUCCESS,
        metadata: { kind, status: input.status, previousStatus: current?.status ?? null, newFile: !!storedFileId },
      },
      tx,
    )
    return paper
  })
}

/** Tải tệp giấy tờ qua API, theo quyền của buổi. */
export async function sendPaperFile(context: { storage: FileStorage }, reply: FastifyReply, eventId: string, rawKind: string) {
  const paper = await db.eventPaper.findUnique({ where: { eventId_kind: { eventId, kind: parseKind(rawKind) } }, select: { storedFileId: true } })
  if (!paper?.storedFileId) throw notFound('Giấy này chưa có tệp.')
  return sendStoredFile(context, reply, { id: paper.storedFileId, purpose: 'DOCUMENT' }, 'private, no-store')
}
