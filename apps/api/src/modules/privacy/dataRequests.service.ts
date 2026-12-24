import type { FastifyRequest } from 'fastify'
import { z } from 'zod'

import { db } from '../../db/client.js'
import { type DataRequestStatus, DataRequestType, Prisma } from '../../db/generated/client.js'
import { conflict, forbidden, notFound } from '../../lib/errors.js'
import { pageArgs, pageQuery, toPage } from '../../lib/pagination.js'
import { AUDIT_ACTIONS, audit, type AuditActionName, AuditCategory, AuditResult } from '../audit/service.js'
import { currentUser } from '../auth/rbac.js'
import { revokeAllConsents } from '../consent/service.js'
import { notify } from '../notices/notify.js'
import { createExport, type ExportsContext } from '../exports/service.js'
import { memberFields } from '../members/fields.js'
import { listExpiring } from '../retention/service.js'
import { lockUser } from './consents.service.js'
import { belongsTo, describeSubjects, eraseOutsider, findOutsiderRecords, foundText, stopContacting, type Subject } from './outsiders.js'
import { outsiderDataRows, personalDataRows } from './personalData.js'

/** Số ngày tụi mình hẹn xử lý, khớp với trang Quyền riêng tư. */
const DUE_DAYS = { EXPORT: 10, CORRECTION: 10, DELETION: 20, PHOTO_REMOVAL: 15, STOP_CONTACT: 15 } as const
const STATUSES = ['NEW', 'PROCESSING', 'COMPLETED', 'REJECTED'] as const
const SCOPES = ['PROFILE', 'ACTIVITY', 'RECRUITMENT', 'CONSENT'] as const

const requiredText = (message: string, max = 1000) =>
  z.string({ error: message }).trim().min(1, message).max(max, `Bạn viết gọn trong ${max} ký tự giúp tụi mình nhé.`)
const updatedAt = z.iso.datetime({ error: 'Tụi mình chưa rõ bạn đang sửa bản nào. Bạn tải lại trang rồi thử lại nhé.' })

const imageUrl = z
  .string({ error: 'Bạn dán link ảnh hoặc link bài đăng giúp tụi mình nhé.' })
  .trim()
  .max(2000, 'Link này dài quá, bạn chép lại link gốc giúp nhé.')
  .transform((value) => (!value || /^https?:\/\//i.test(value) ? value : `https://${value}`))
  .refine((value) => URL.canParse(value) && new URL(value).hostname.includes('.'), 'Bạn dán link ảnh hoặc link bài đăng giúp tụi mình nhé.')

const createSchema = z.discriminatedUnion('type', [
  z.strictObject({
    type: z.enum(['EXPORT', 'CORRECTION']),
    reason: requiredText('Bạn ghi lý do giúp tụi mình nhé.'),
    scopes: z
      .array(z.enum(SCOPES), { error: 'Bạn chọn ít nhất một phần dữ liệu nhé.' })
      .min(1, 'Bạn chọn ít nhất một phần dữ liệu nhé.')
      .transform((items) => [...new Set(items)]),
  }),
  // Xóa có phạm vi cố định ở bản phát hành đầu: trường tùy chọn của hồ sơ và đồng ý công khai (PRD §13.1).
  z.strictObject({ type: z.literal('DELETION'), reason: requiredText('Bạn ghi lý do giúp tụi mình nhé.') }),
  z.strictObject({
    type: z.literal('PHOTO_REMOVAL'),
    reason: requiredText('Bạn mô tả ảnh giúp tụi mình nhé.'),
    imageUrl,
  }),
])

const blankToNull = (value: unknown) => (typeof value === 'string' && !value.trim() ? null : value)
/** Ban Chủ nhiệm ghi giúp người nhắn từ ngoài. Cần ít nhất một cách nhận ra người đó để tìm đúng dữ liệu. */
const recordSchema = z
  .strictObject({
    name: memberFields.fullName,
    email: z.preprocess(blankToNull, memberFields.email.nullish()).transform((value) => value ?? null),
    phone: memberFields.phoneNumber.transform((value) => value ?? null),
    studentId: z.preprocess(blankToNull, memberFields.studentId.nullish()).transform((value) => value ?? null),
    type: z.enum(DataRequestType, { error: 'Bạn chọn yêu cầu giúp tụi mình nhé.' }),
    imageUrl: z.string().nullish(),
  })
  .superRefine((input, ctx) => {
    if (!input.email && !input.phone && !input.studentId) {
      ctx.addIssue({ code: 'custom', path: ['email'], message: 'Bạn điền ít nhất một ô email, số Zalo hoặc MSSV để tụi mình tìm đúng người nhé.' })
    }
  })
  .transform((input, ctx) => {
    if (input.type !== 'PHOTO_REMOVAL') return { ...input, imageUrl: null }
    const link = imageUrl.safeParse(input.imageUrl ?? '')
    if (!link.success) ctx.addIssue({ code: 'custom', path: ['imageUrl'], message: link.error.issues[0]!.message })
    return { ...input, imageUrl: link.data ?? null }
  })

const transitionSchema = z.discriminatedUnion('status', [
  z.strictObject({ status: z.literal('PROCESSING'), updatedAt }),
  z.strictObject({ status: z.literal('COMPLETED'), updatedAt, result: requiredText('Bạn ghi lại đã làm gì giúp tụi mình nhé.').optional() }),
  z.strictObject({ status: z.literal('REJECTED'), updatedAt, reason: requiredText('Bạn ghi lý do từ chối yêu cầu này giúp tụi mình nhé.', 500) }),
])
const executeSchema = z.strictObject({ updatedAt })

const myListQuery = pageQuery.extend({ status: z.enum(STATUSES).optional() })
const adminListQuery = myListQuery.extend({ type: z.enum(DataRequestType).optional(), state: z.enum(['open', 'closed']).optional() })
const OPEN: DataRequestStatus[] = ['NEW', 'PROCESSING']

/** Trường tùy chọn của hồ sơ bị xóa khi ẩn danh; họ tên, MSSV, lịch sử hoạt động giữ lại (RP-12, PRD §10.5). */
const OPTIONAL_PROFILE_FIELDS = ['avatarUrl', 'coverUrl', 'contactEmail', 'phoneNumber', 'skills', 'interestAreas', 'tagline', 'bio', 'linkUrl', 'links', 'className'] as const

const baseSelect = {
  id: true,
  type: true,
  reason: true,
  scopes: true,
  imageUrl: true,
  status: true,
  rejectReason: true,
  result: true,
  processingAt: true,
  closedAt: true,
  createdAt: true,
  updatedAt: true,
  exportFile: { select: { id: true, status: true, filename: true, expiresAt: true } },
} satisfies Prisma.DataRequestSelect
const adminSelect = {
  ...baseSelect,
  executedAt: true,
  requester: { select: { id: true, fullName: true, studentId: true, status: true, memberStatus: true, avatarUrl: true, department: { select: { name: true } } } },
  subjectName: true,
  subjectEmail: true,
  subjectPhone: true,
  subjectStudentId: true,
  handledBy: { select: { id: true, fullName: true } },
} satisfies Prisma.DataRequestSelect

const dueDate = ({ type, createdAt }: { type: keyof typeof DUE_DAYS; createdAt: Date }) => new Date(createdAt.getTime() + DUE_DAYS[type] * 86_400_000)

/** Kèm hạn tụi mình hẹn xử lý. File quá 24 giờ hiện "hết hạn" ngay, không chờ tác vụ dọn file chuyển trạng thái. */
function present<T extends { type: keyof typeof DUE_DAYS; createdAt: Date; exportFile: { status: string; expiresAt: Date } | null }>(row: T) {
  const exportFile = row.exportFile && row.exportFile.expiresAt <= new Date() ? { ...row.exportFile, status: 'EXPIRED' } : row.exportFile
  return { ...row, exportFile, dueAt: dueDate(row) }
}

type SubjectColumns = { requesterId?: string | null; subjectName: string | null; subjectEmail: string | null; subjectPhone: string | null; subjectStudentId: string | null }
const subjectOf = (row: SubjectColumns): Subject => ({ name: row.subjectName ?? '', email: row.subjectEmail, phone: row.subjectPhone, studentId: row.subjectStudentId })

/** Thêm `outsider`: người không có tài khoản từng nộp đơn hay giữ chỗ, để biết đang nói chuyện với ai. */
async function presentForBoard(rows: Prisma.DataRequestGetPayload<{ select: typeof adminSelect }>[]) {
  const outside = rows.filter((row) => !row.requester)
  const describe = await describeSubjects(outside.map(subjectOf))
  return rows.map((row) => ({ ...present(row), outsider: row.requester ? null : describe(subjectOf(row)) }))
}

function auditSuccess(
  request: FastifyRequest,
  tx: Prisma.TransactionClient,
  action: AuditActionName,
  id: string,
  metadata: Record<string, unknown>,
  reason: string | null = null,
) {
  return audit(
    request,
    {
      action,
      targetType: 'DATA_REQUEST',
      targetId: id,
      category: AuditCategory.BUSINESS,
      result: AuditResult.SUCCESS,
      metadata,
      reason,
    },
    tx,
  )
}

// ─── Thành viên ──────────────────────────────────────────────────────────────

export async function createDataRequest(request: FastifyRequest, rawInput: unknown) {
  const input = createSchema.parse(rawInput)
  const scopes: (typeof SCOPES)[number][] = input.type === 'DELETION' ? ['PROFILE', 'CONSENT'] : input.type === 'PHOTO_REMOVAL' ? [] : input.scopes
  const requesterId = currentUser(request).id
  return db.$transaction(async (tx) => {
    if (input.type === 'DELETION') {
      await lockUser(tx, requesterId)
      const open = await tx.dataRequest.count({ where: { requesterId, type: 'DELETION', status: { in: ['NEW', 'PROCESSING'] } } })
      if (open > 0) throw conflict('Bạn đã gửi yêu cầu xóa rồi, tụi mình đang xử lý nhé.')
    }
    const created = await tx.dataRequest.create({
      data: { requesterId, type: input.type, reason: input.reason, scopes, imageUrl: input.type === 'PHOTO_REMOVAL' ? input.imageUrl : null },
      select: baseSelect,
    })
    // Không ghi nội dung lý do: người gửi có thể nêu dữ liệu cá nhân trong đó (docs/02 §11).
    await auditSuccess(request, tx, AUDIT_ACTIONS.DATA_REQUEST_CREATE, created.id, { type: input.type, scopes })
    return present(created)
  })
}

export async function listMyDataRequests(userId: string, rawQuery: unknown) {
  const query = myListQuery.parse(rawQuery)
  const where = { requesterId: userId, ...(query.status ? { status: query.status } : {}) }
  const [items, total] = await db.$transaction([
    db.dataRequest.findMany({ where, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], select: baseSelect, ...pageArgs(query) }),
    db.dataRequest.count({ where }),
  ])
  return toPage(items.map(present), total, query)
}

/** Yêu cầu của người khác và yêu cầu không tồn tại trả cùng một 404. */
export async function getMyDataRequest(userId: string, id: string) {
  const row = await db.dataRequest.findFirst({ where: { id, requesterId: userId }, select: baseSelect })
  if (!row) throw notFound('Tụi mình không tìm thấy yêu cầu này.')
  return present(row)
}

// ─── Ban Chủ nhiệm ───────────────────────────────────────────────────────────

export async function listDataRequests(rawQuery: unknown) {
  const query = adminListQuery.parse(rawQuery)
  const { state, status, type } = query
  const where: Prisma.DataRequestWhereInput = {
    AND: [status ? { status } : {}, type ? { type } : {}, state ? { status: { [state === 'open' ? 'in' : 'notIn']: OPEN } } : {}],
  }
  if (state === 'open') {
    // Hạn tùy loại yêu cầu nên không xếp được bằng cột; số yêu cầu đang mở luôn ít.
    const keys = await db.dataRequest.findMany({ where, select: { id: true, type: true, createdAt: true } })
    keys.sort((a, b) => dueDate(a).getTime() - dueDate(b).getTime() || a.id.localeCompare(b.id))
    const { skip, take } = pageArgs(query)
    const ids = keys.slice(skip, skip + take).map(({ id }) => id)
    const rows = await db.dataRequest.findMany({ where: { id: { in: ids } }, select: adminSelect })
    return toPage(await presentForBoard(rows.sort((a, b) => ids.indexOf(a.id) - ids.indexOf(b.id))), keys.length, query)
  }
  const [items, total] = await db.$transaction([
    db.dataRequest.findMany({ where, orderBy: [state ? { closedAt: 'desc' } : { createdAt: 'desc' }, { id: 'desc' }], select: adminSelect, ...pageArgs(query) }),
    db.dataRequest.count({ where }),
  ])
  return toPage(await presentForBoard(items), total, query)
}

export async function countDataRequests() {
  const [open, closed, expiring] = await Promise.all([
    db.dataRequest.count({ where: { status: { in: OPEN } } }),
    db.dataRequest.count({ where: { status: { notIn: OPEN } } }),
    listExpiring(),
  ])
  return { open, closed, expiring: expiring.reduce((sum, { count }) => sum + count, 0) }
}

export async function getDataRequest(id: string) {
  const row = await db.dataRequest.findUnique({ where: { id }, select: adminSelect })
  if (!row) throw notFound('Tụi mình không tìm thấy yêu cầu này.')
  return (await presentForBoard([row]))[0]!
}

/** Ghi giúp một người nhắn từ ngoài. "Không liên hệ" làm xong ngay lúc ghi. */
export async function recordDataRequest(request: FastifyRequest, rawInput: unknown) {
  const { type, imageUrl: image, ...subject } = recordSchema.parse(rawInput)
  const id = await db.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('data-request-record'))`
    const same = (value: string) => ({ equals: value, mode: 'insensitive' as const })
    const users = await tx.user.findMany({
      where: { OR: [{ fullName: same(subject.name) }, ...(subject.email ? [{ email: same(subject.email) }, { contactEmail: same(subject.email) }] : [])] },
      select: { id: true, fullName: true, email: true, contactEmail: true, phoneNumber: true, studentId: true, status: true, memberStatus: true },
    })
    const accounts = users.filter((user) => belongsTo(subject, { name: user.fullName, emails: [user.email, user.contactEmail], phone: user.phoneNumber, studentId: user.studentId }))
    const done = type === 'STOP_CONTACT'
    const field = subject.email ? 'email' : 'name'
    if (done && accounts.some(({ memberStatus }) => memberStatus === 'ACTIVE' || memberStatus === 'PAUSED')) {
      throw conflict('Bạn này đang là thành viên nên tụi mình vẫn cần liên lạc khi có việc. Nếu bạn ấy muốn rời CLB, bạn đổi tình trạng trong hồ sơ giúp nhé.', { field })
    }
    if (!done && accounts.some(({ status }) => status === 'ACTIVE' || status === 'PENDING_ACTIVATION')) {
      throw conflict('Bạn này đang có tài khoản. Bạn nhờ bạn ấy tự gửi ở trang Quyền riêng tư để tụi mình biết đúng người nhé.', { field })
    }
    const account = accounts[0] ?? null

    const open = await tx.dataRequest.findMany({ where: { type, status: { in: OPEN }, subjectName: { not: null }, imageUrl: image }, select: { subjectName: true, subjectEmail: true, subjectPhone: true, subjectStudentId: true } })
    if (open.some((row) => belongsTo(subject, { name: row.subjectName, emails: [row.subjectEmail], phone: row.subjectPhone, studentId: row.subjectStudentId }))) {
      throw conflict('Yêu cầu này đã được ghi rồi và đang chờ xử lý. Bạn xem ở mục Đang chờ nhé.')
    }

    const now = new Date()
    if (done) await stopContacting(tx, subject, account)
    const created = await tx.dataRequest.create({
      data: {
        requesterId: account?.id ?? null,
        subjectName: subject.name,
        subjectEmail: subject.email,
        subjectPhone: subject.phone,
        subjectStudentId: subject.studentId,
        type,
        imageUrl: image,
        reason: 'Ban Chủ nhiệm ghi tay.',
        scopes: type === 'EXPORT' ? [...SCOPES] : [],
        ...(done
          ? { status: 'COMPLETED' as const, handledById: currentUser(request).id, processingAt: now, executedAt: now, closedAt: now, result: 'Tụi mình đã gắn nhãn đừng liên hệ và gỡ tên khỏi danh sách nhắc.' }
          : {}),
      },
      select: { id: true },
    })
    await auditSuccess(request, tx, AUDIT_ACTIONS.DATA_REQUEST_CREATE, created.id, { type, byHand: true, status: done ? 'COMPLETED' : 'NEW' })
    return created.id
  })
  return getDataRequest(id)
}

/** Tụi mình đang giữ gì của người ngoài CLB này, chỉ số lượng. */
export async function findRequestRecords(id: string) {
  const row = await db.dataRequest.findUnique({ where: { id } })
  if (!row || row.requesterId) throw notFound('Tụi mình không tìm thấy yêu cầu này.')
  const { found, isMember } = await findOutsiderRecords(subjectOf(row))
  return { ...found, isMember, text: foundText(found) }
}

/**
 * Yêu cầu BOARD sắp xử lý. Docs không nói BOARD có được tự xử lý yêu cầu của chính mình, nên chọn cách chặt hơn:
 * 403, một BOARD khác phải xử lý (production luôn có ít nhất hai BOARD, RP-18).
 */
async function loadForProcessing(request: FastifyRequest, id: string) {
  const row = await db.dataRequest.findUnique({ where: { id } })
  if (!row) throw notFound('Tụi mình không tìm thấy yêu cầu này.')
  if (row.requesterId === currentUser(request).id) {
    const message = 'Đây là yêu cầu của chính bạn, nên bạn nhờ một bạn khác trong Ban Chủ nhiệm xử lý giúp nhé.'
    await audit(request, {
      action: AUDIT_ACTIONS.DATA_REQUEST_PROCESS,
      targetType: 'DATA_REQUEST',
      targetId: id,
      category: AuditCategory.BUSINESS,
      result: AuditResult.FAILURE,
      reason: message,
    })
    throw forbidden(message)
  }
  return row
}

const STALE = 'Có người vừa cập nhật yêu cầu này. Bạn tải lại để xem bản mới nhất nhé.'

/**
 * Chuyển trạng thái có điều kiện trên trạng thái và `updatedAt` đã đọc: hai BOARD bấm cùng lúc thì chỉ một người
 * thắng, người kia nhận 409 (BR-16, STATE-09).
 */
async function transition(
  tx: Prisma.TransactionClient,
  id: string,
  from: 'NEW' | 'PROCESSING',
  seenUpdatedAt: string,
  data: Prisma.DataRequestUncheckedUpdateManyInput,
) {
  const { count } = await tx.dataRequest.updateMany({
    where: { id, status: from, updatedAt: new Date(seenUpdatedAt) },
    data,
  })
  if (count === 0) throw conflict(STALE)
  if (data.status === 'COMPLETED' || data.status === 'REJECTED') {
    const { requesterId } = await tx.dataRequest.findUniqueOrThrow({ where: { id }, select: { requesterId: true } })
    await notify(tx, { type: 'DATA_REQUEST_DONE', refId: id, userIds: [requesterId] })
  }
}

export async function processDataRequest(request: FastifyRequest, id: string, rawInput: unknown) {
  const input = transitionSchema.parse(rawInput)
  const current = await loadForProcessing(request, id)
  const from = input.status === 'PROCESSING' ? 'NEW' : 'PROCESSING'
  if (current.status !== from) throw conflict('Yêu cầu này đang ở bước khác nên chưa làm việc này được. Bạn tải lại để xem bản mới nhất nhé.')
  let result: string | null = null
  if (input.status === 'COMPLETED') {
    if (current.type === 'CORRECTION' || current.type === 'PHOTO_REMOVAL') {
      result = z.object({ result: requiredText('Bạn ghi lại đã làm gì giúp tụi mình nhé.') }).parse(input).result
    } else {
      // Xuất và xóa chỉ xong bằng thao tác thật (tạo file, xóa dữ liệu), không đánh dấu tay.
      if (!current.executedAt) throw conflict(current.type === 'EXPORT' ? 'Bạn tạo tệp dữ liệu trước rồi mới đóng yêu cầu nhé.' : 'Bạn xóa dữ liệu trước rồi mới đóng yêu cầu nhé.')
      result = current.result
    }
  }
  if (input.status === 'REJECTED' && current.executedAt) throw conflict('Tụi mình đã làm xong yêu cầu này rồi, bạn báo lại rồi đóng giúp nhé.')

  const now = new Date()
  await db.$transaction(async (tx) => {
    await transition(tx, id, from, input.updatedAt, {
      status: input.status,
      handledById: currentUser(request).id,
      ...(input.status === 'PROCESSING' ? { processingAt: now } : { closedAt: now }),
      ...(input.status === 'COMPLETED' ? { result, executedAt: current.executedAt ?? now } : {}),
      ...(input.status === 'REJECTED' ? { rejectReason: input.reason } : {}),
    })
    await auditSuccess(
      request,
      tx,
      AUDIT_ACTIONS.DATA_REQUEST_PROCESS,
      id,
      { type: current.type, from, to: input.status },
      input.status === 'REJECTED' ? input.reason : null,
    )
  })
  return getDataRequest(id)
}

/** Kiểm trước khi tạo file/ẩn danh: đúng loại, đang xử lý. */
function assertExecutable(row: { type: string; status: string }, type: 'EXPORT' | 'DELETION') {
  if (row.type !== type) throw conflict('Việc này không khớp với loại yêu cầu bạn đang mở. Bạn tải lại trang rồi thử lại nhé.')
  if (row.status !== 'PROCESSING') throw conflict('Yêu cầu này chưa bắt đầu xử lý hoặc đã đóng rồi, nên chưa làm việc này được. Bạn tải lại để xem bản mới nhất nhé.')
}

/** Yêu cầu Ban Chủ nhiệm ghi tay: làm xong vẫn mở, tới khi nhắn báo cho người đó rồi mới đóng. */
const isByHand = (row: { subjectName: string | null }) => row.subjectName !== null

const executed = (request: FastifyRequest, row: { subjectName: string | null }, result: string) => {
  const now = new Date()
  return { result, handledById: currentUser(request).id, executedAt: now, ...(isByHand(row) ? {} : { status: 'COMPLETED' as const, closedAt: now }) }
}

/**
 * Tạo file dữ liệu cá nhân, tải được trong 24 giờ (DATA-09, FLOW-28 bước 4). Người đăng nhập được thì tự tải; người ngoài CLB
 * hay tài khoản đã ngừng thì Ban Chủ nhiệm tải rồi gửi, và tải được cả trước khi xóa dữ liệu.
 */
export async function exportDataRequest(request: FastifyRequest, context: ExportsContext, id: string, rawInput: unknown) {
  const input = executeSchema.parse(rawInput)
  const current = await loadForProcessing(request, id)
  const beforeErase = isByHand(current) && current.type === 'DELETION'
  assertExecutable(current, beforeErase ? 'DELETION' : 'EXPORT')
  if (current.updatedAt.getTime() !== new Date(input.updatedAt).getTime()) throw conflict(STALE)

  const requester = current.requesterId ? await db.user.findUniqueOrThrow({ where: { id: current.requesterId }, select: { id: true, status: true } }) : null
  const rows = requester ? await personalDataRows(requester.id, beforeErase ? SCOPES : current.scopes) : await outsiderDataRows((await findOutsiderRecords(subjectOf(current))).ids)
  if (rows.length === 0 && beforeErase) throw conflict('Tụi mình không tìm thấy dữ liệu nào của bạn ấy nên không có gì để tải.')

  // Người ngoài CLB mà không có dữ liệu thì không tạo file trống, chỉ ghi lại là đã tìm.
  const file = rows.length || requester
    ? await createExport(
        request,
        {
          kind: 'data_request',
          filename: `du-lieu-ca-nhan-${new Date().toISOString().slice(0, 10)}.csv`,
          rows,
          ...(requester?.status === 'ACTIVE' ? { downloaderId: requester.id } : {}),
        },
        context,
      )
    : null
  try {
    await db.$transaction(async (tx) => {
      const result = file ? 'Tụi mình đã tạo tệp dữ liệu cá nhân. Tệp tải được trong 24 giờ.' : 'Tụi mình đã tìm và không thấy dữ liệu nào.'
      const done = executed(request, current, result)
      await transition(tx, id, 'PROCESSING', input.updatedAt, { ...(beforeErase ? { handledById: done.handledById } : done), ...(file ? { exportFileId: file.id } : {}) })
      // Tạo lại thì tệp cũ hết hạn, để mỗi yêu cầu chỉ còn một tệp.
      await expireExport(tx, current.exportFileId)
      await auditSuccess(request, tx, AUDIT_ACTIONS.DATA_REQUEST_PROCESS, id, {
        type: current.type,
        from: 'PROCESSING',
        to: beforeErase || isByHand(current) ? 'PROCESSING' : 'COMPLETED',
        exportFileId: file?.id ?? null,
      })
    })
  } catch (error) {
    // Người khác đã đóng yêu cầu trong lúc tạo file: file này hết hạn ngay, tác vụ dọn file sẽ xóa khỏi kho.
    if (file) await db.exportFile.update({ where: { id: file.id }, data: { expiresAt: new Date() } })
    throw error
  }
  return getDataRequest(id)
}

const ALREADY_ERASED = 'Dữ liệu của bạn ấy đã được xóa rồi. Bạn báo lại cho bạn ấy rồi đóng yêu cầu nhé.'

/** File tải trước khi xóa cũng hết hạn theo, tác vụ dọn file sẽ xóa khỏi kho. */
async function expireExport(tx: Prisma.TransactionClient, exportFileId: string | null) {
  if (exportFileId) await tx.exportFile.update({ where: { id: exportFileId }, data: { expiresAt: new Date() } })
}

/** Xóa dữ liệu của người ngoài CLB, tất cả trong một transaction. Không tìm thấy gì cũng ghi lại là đã tìm. */
export async function eraseDataRequest(request: FastifyRequest, id: string, rawInput: unknown) {
  const input = executeSchema.parse(rawInput)
  const current = await loadForProcessing(request, id)
  assertExecutable(current, 'DELETION')
  if (current.requesterId) throw conflict('Bạn ấy có tài khoản. Bạn dùng nút xóa thông tin trong hồ sơ nhé.')
  if (current.executedAt) throw conflict(ALREADY_ERASED)
  await db.$transaction(
    async (tx) => {
      // Giành dòng trước: bấm hai lần thì lần sau dừng ở đây, không xóa lại.
      await transition(tx, id, 'PROCESSING', input.updatedAt, { executedAt: new Date(), handledById: currentUser(request).id })
      const found = await eraseOutsider(tx, subjectOf(current))
      const text = foundText(found)
      await tx.dataRequest.update({ where: { id }, data: { result: text ? `Tụi mình đã xóa ${text}.` : 'Tụi mình đã tìm và không thấy dữ liệu nào.' } })
      await expireExport(tx, current.exportFileId)
      await auditSuccess(request, tx, AUDIT_ACTIONS.DATA_REQUEST_ANONYMIZE, id, found)
    },
    { timeout: 20_000 },
  )
  return getDataRequest(id)
}

/** Ẩn danh hồ sơ theo yêu cầu xóa, tất cả trong một transaction (QĐ-2, FLOW-28 bước 6). */
export async function anonymizeDataRequest(request: FastifyRequest, id: string, rawInput: unknown) {
  const input = executeSchema.parse(rawInput)
  const current = await loadForProcessing(request, id)
  assertExecutable(current, 'DELETION')
  if (!current.requesterId) throw conflict('Bạn ấy không có tài khoản. Bạn dùng nút xóa dữ liệu của người ngoài CLB nhé.')
  if (current.executedAt) throw conflict(ALREADY_ERASED)
  const userId = current.requesterId

  await db.$transaction(async (tx) => {
    const result = 'Tụi mình đã xóa ảnh, thông tin liên lạc, phần tự giới thiệu và các giải bạn tự thêm, đồng thời gỡ bạn khỏi web và thu hồi mọi đồng ý.'
    await transition(tx, id, 'PROCESSING', input.updatedAt, executed(request, current, result))
    await expireExport(tx, current.exportFileId)
    await lockUser(tx, userId)
    const profile = await tx.user.findUniqueOrThrow({
      where: { id: userId },
      select: Object.fromEntries(OPTIONAL_PROFILE_FIELDS.map((field) => [field, true])) as Record<(typeof OPTIONAL_PROFILE_FIELDS)[number], true>,
    })
    await tx.user.update({
      where: { id: userId },
      data: {
        avatarUrl: null,
        avatarCutout: false,
        showcasePins: [],
        coverUrl: null,
        contactEmail: null,
        phoneNumber: null,
        showZalo: false,
        skills: Prisma.DbNull,
        interestAreas: Prisma.DbNull,
        tagline: null,
        bio: null,
        linkUrl: null,
        links: [],
        className: null,
      },
    })
    // Kèm những hồ sơ liên hệ đã gộp vào người này: số, email cũ và bản lưu để tách lại vẫn nằm ở đó.
    const contacts = await tx.contact.findMany({ where: { OR: [{ userId }, { mergedInto: { userId } }, { mergedInto: { mergedInto: { userId } } }] }, select: { id: true } })
    const contactIds = contacts.map((contact) => contact.id)
    await tx.contact.updateMany({
      where: { id: { in: contactIds } },
      data: { email: null, otherEmails: [], phoneNumber: null, affiliation: null, currentJob: null, currentCity: null, quote: null, helpWith: [], note: null, mergeBackup: Prisma.DbNull },
    })
    await tx.consentRecord.updateMany({ where: { subjectType: 'CONTACT', subjectId: { in: contactIds }, revokedAt: null }, data: { revokedAt: new Date() } })
    await tx.faceCard.updateMany({ where: { userId }, data: { label: null, link: null, photoFileId: null } })
    const { count: achievements } = await tx.achievement.deleteMany({ where: { userId } })
    const revokedConsents = await revokeAllConsents(tx, userId)
    // Chỉ ghi tên trường, không ghi giá trị cũ (docs/02 §11).
    await auditSuccess(request, tx, AUDIT_ACTIONS.DATA_REQUEST_ANONYMIZE, id, {
      userId,
      fields: OPTIONAL_PROFILE_FIELDS.filter((field) => (field === 'links' ? profile.links.length > 0 : profile[field] !== null)),
      achievements,
      revokedConsents,
    })
    await auditSuccess(request, tx, AUDIT_ACTIONS.DATA_REQUEST_PROCESS, id, {
      type: 'DELETION',
      from: 'PROCESSING',
      to: isByHand(current) ? 'PROCESSING' : 'COMPLETED',
    })
  })
  return getDataRequest(id)
}
