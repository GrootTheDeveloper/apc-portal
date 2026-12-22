import type { FastifyRequest } from 'fastify'
import { z } from 'zod'

import { db } from '../../db/client.js'
import { Prisma } from '../../db/generated/client.js'
import { conflict, forbidden, notFound } from '../../lib/errors.js'
import { pageArgs, pageQuery, toPage } from '../../lib/pagination.js'
import { AUDIT_ACTIONS, audit, type AuditActionName, AuditCategory, AuditResult } from '../audit/service.js'
import { currentUser } from '../auth/rbac.js'
import { revokeAllPublicConsents } from '../consent/service.js'
import { notify } from '../notices/notify.js'
import { createExport, type ExportsContext } from '../exports/service.js'
import { personalDataRows } from './personalData.js'

const TYPES = ['EXPORT', 'CORRECTION', 'DELETION'] as const
const STATUSES = ['NEW', 'PROCESSING', 'COMPLETED', 'REJECTED'] as const
const SCOPES = ['PROFILE', 'ACTIVITY', 'RECRUITMENT', 'CONSENT'] as const

const requiredText = (message: string, max = 1000) =>
  z.string({ error: message }).trim().min(1, message).max(max, `Tối đa ${max} ký tự.`)
const updatedAt = z.iso.datetime({ error: 'Thiếu thời điểm cập nhật. Vui lòng tải lại trang.' })

const createSchema = z.discriminatedUnion('type', [
  z.strictObject({
    type: z.enum(['EXPORT', 'CORRECTION']),
    reason: requiredText('Nhập lý do.'),
    scopes: z
      .array(z.enum(SCOPES), { error: 'Chọn ít nhất một phạm vi dữ liệu.' })
      .min(1, 'Chọn ít nhất một phạm vi dữ liệu.')
      .transform((items) => [...new Set(items)]),
  }),
  // Xóa có phạm vi cố định ở bản phát hành đầu: trường tùy chọn của hồ sơ và đồng ý công khai (PRD §13.1).
  z.strictObject({ type: z.literal('DELETION'), reason: requiredText('Nhập lý do.') }),
])

const transitionSchema = z.discriminatedUnion('status', [
  z.strictObject({ status: z.literal('PROCESSING'), updatedAt }),
  z.strictObject({ status: z.literal('COMPLETED'), updatedAt, result: requiredText('Nhập kết quả xử lý.') }),
  z.strictObject({ status: z.literal('REJECTED'), updatedAt, reason: requiredText('Nhập lý do từ chối.', 500) }),
])
const executeSchema = z.strictObject({ updatedAt })

const myListQuery = pageQuery.extend({ status: z.enum(STATUSES).optional() })
const adminListQuery = myListQuery.extend({ type: z.enum(TYPES).optional() })

/** Trường tùy chọn của hồ sơ bị xóa khi ẩn danh; họ tên, MSSV, lịch sử hoạt động giữ lại (RP-12, PRD §10.5). */
const OPTIONAL_PROFILE_FIELDS = ['avatarUrl', 'coverUrl', 'contactEmail', 'phoneNumber', 'skills', 'interestAreas', 'tagline', 'bio', 'linkUrl', 'className'] as const

const baseSelect = {
  id: true,
  type: true,
  reason: true,
  scopes: true,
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
  requester: { select: { id: true, fullName: true, studentId: true, status: true } },
  handledBy: { select: { id: true, fullName: true } },
} satisfies Prisma.DataRequestSelect

/** File quá 24 giờ hiện "hết hạn" ngay, không chờ tác vụ dọn file chuyển trạng thái. */
function withExport<T extends { exportFile: { status: string; expiresAt: Date } | null }>(row: T) {
  if (!row.exportFile || row.exportFile.expiresAt > new Date()) return row
  return { ...row, exportFile: { ...row.exportFile, status: 'EXPIRED' } }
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
  const scopes: (typeof SCOPES)[number][] = input.type === 'DELETION' ? ['PROFILE', 'CONSENT'] : input.scopes
  return db.$transaction(async (tx) => {
    const created = await tx.dataRequest.create({
      data: { requesterId: currentUser(request).id, type: input.type, reason: input.reason, scopes },
      select: baseSelect,
    })
    // Không ghi nội dung lý do: người gửi có thể nêu dữ liệu cá nhân trong đó (docs/02 §11).
    await auditSuccess(request, tx, AUDIT_ACTIONS.DATA_REQUEST_CREATE, created.id, { type: input.type, scopes })
    return created
  })
}

export async function listMyDataRequests(userId: string, rawQuery: unknown) {
  const query = myListQuery.parse(rawQuery)
  const where = { requesterId: userId, ...(query.status ? { status: query.status } : {}) }
  const [items, total] = await db.$transaction([
    db.dataRequest.findMany({ where, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], select: baseSelect, ...pageArgs(query) }),
    db.dataRequest.count({ where }),
  ])
  return toPage(items.map(withExport), total, query)
}

/** Yêu cầu của người khác và yêu cầu không tồn tại trả cùng một 404. */
export async function getMyDataRequest(userId: string, id: string) {
  const row = await db.dataRequest.findFirst({ where: { id, requesterId: userId }, select: baseSelect })
  if (!row) throw notFound('Không tìm thấy yêu cầu.')
  return withExport(row)
}

// ─── Ban Chủ nhiệm ───────────────────────────────────────────────────────────

export async function listDataRequests(rawQuery: unknown) {
  const query = adminListQuery.parse(rawQuery)
  const where = { ...(query.status ? { status: query.status } : {}), ...(query.type ? { type: query.type } : {}) }
  const [items, total] = await db.$transaction([
    db.dataRequest.findMany({ where, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], select: adminSelect, ...pageArgs(query) }),
    db.dataRequest.count({ where }),
  ])
  return toPage(items.map(withExport), total, query)
}

export async function getDataRequest(id: string) {
  const row = await db.dataRequest.findUnique({ where: { id }, select: adminSelect })
  if (!row) throw notFound('Không tìm thấy yêu cầu.')
  return withExport(row)
}

/**
 * Yêu cầu BOARD sắp xử lý. Docs không nói BOARD có được tự xử lý yêu cầu của chính mình, nên chọn cách chặt hơn:
 * 403, một BOARD khác phải xử lý (production luôn có ít nhất hai BOARD, RP-18).
 */
async function loadForProcessing(request: FastifyRequest, id: string) {
  const row = await db.dataRequest.findUnique({ where: { id } })
  if (!row) throw notFound('Không tìm thấy yêu cầu.')
  if (row.requesterId === currentUser(request).id) {
    const message = 'Không thể tự xử lý yêu cầu dữ liệu của chính mình. Cần một thành viên Ban Chủ nhiệm khác.'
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

const STALE = 'Yêu cầu vừa được người khác cập nhật. Vui lòng tải lại.'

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
  if (current.status !== from) throw conflict('Yêu cầu không ở trạng thái cho phép bước chuyển này. Vui lòng tải lại.')
  // Xuất và xóa chỉ hoàn thành bằng thao tác thật (tạo file, ẩn danh), không đánh dấu tay.
  if (input.status === 'COMPLETED' && current.type !== 'CORRECTION') {
    throw conflict(current.type === 'EXPORT' ? 'Cần tạo file xuất để hoàn thành yêu cầu này.' : 'Cần ẩn danh hồ sơ để hoàn thành yêu cầu này.')
  }

  const now = new Date()
  await db.$transaction(async (tx) => {
    await transition(tx, id, from, input.updatedAt, {
      status: input.status,
      handledById: currentUser(request).id,
      ...(input.status === 'PROCESSING' ? { processingAt: now } : { closedAt: now }),
      ...(input.status === 'COMPLETED' ? { result: input.result } : {}),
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
  if (row.type !== type) throw conflict('Thao tác không khớp loại yêu cầu.')
  if (row.status !== 'PROCESSING') throw conflict('Chỉ thực hiện được khi yêu cầu đang xử lý.')
}

/** Tạo file giao cho người yêu cầu tải trong 24 giờ rồi hoàn thành yêu cầu (DATA-09, FLOW-28 bước 4). */
export async function exportDataRequest(request: FastifyRequest, context: ExportsContext, id: string, rawInput: unknown) {
  const input = executeSchema.parse(rawInput)
  const current = await loadForProcessing(request, id)
  assertExecutable(current, 'EXPORT')
  if (!current.requesterId) throw conflict('Yêu cầu này của người ngoài CLB, không có tài khoản để thực hiện.')
  if (current.updatedAt.getTime() !== new Date(input.updatedAt).getTime()) throw conflict(STALE)

  const file = await createExport(
    request,
    {
      kind: 'data_request',
      filename: `du-lieu-ca-nhan-${new Date().toISOString().slice(0, 10)}.csv`,
      rows: await personalDataRows(current.requesterId, current.scopes),
      downloaderId: current.requesterId,
    },
    context,
  )
  try {
    await db.$transaction(async (tx) => {
      await transition(tx, id, 'PROCESSING', input.updatedAt, {
        status: 'COMPLETED',
        result: 'Đã tạo file dữ liệu cá nhân. File tải được trong 24 giờ.',
        handledById: currentUser(request).id,
        closedAt: new Date(),
        exportFileId: file.id,
      })
      await auditSuccess(request, tx, AUDIT_ACTIONS.DATA_REQUEST_PROCESS, id, {
        type: 'EXPORT',
        from: 'PROCESSING',
        to: 'COMPLETED',
        exportFileId: file.id,
      })
    })
  } catch (error) {
    // Người khác đã đóng yêu cầu trong lúc tạo file: file này hết hạn ngay, tác vụ dọn file sẽ xóa khỏi kho.
    await db.exportFile.update({ where: { id: file.id }, data: { expiresAt: new Date() } })
    throw error
  }
  return getDataRequest(id)
}

/** Ẩn danh hồ sơ theo yêu cầu xóa, tất cả trong một transaction (QĐ-2, FLOW-28 bước 6). */
export async function anonymizeDataRequest(request: FastifyRequest, id: string, rawInput: unknown) {
  const input = executeSchema.parse(rawInput)
  const current = await loadForProcessing(request, id)
  assertExecutable(current, 'DELETION')
  if (!current.requesterId) throw conflict('Yêu cầu này của người ngoài CLB, không có tài khoản để thực hiện.')
  const userId = current.requesterId

  await db.$transaction(async (tx) => {
    await transition(tx, id, 'PROCESSING', input.updatedAt, {
      status: 'COMPLETED',
      result: 'Đã xóa các trường tùy chọn của hồ sơ và thu hồi mọi đồng ý công khai.',
      handledById: currentUser(request).id,
      closedAt: new Date(),
    })
    await tx.$queryRaw`SELECT id FROM users WHERE id = ${userId} FOR UPDATE`
    const profile = await tx.user.findUniqueOrThrow({
      where: { id: userId },
      select: Object.fromEntries(OPTIONAL_PROFILE_FIELDS.map((field) => [field, true])) as Record<(typeof OPTIONAL_PROFILE_FIELDS)[number], true>,
    })
    await tx.user.update({
      where: { id: userId },
      data: {
        avatarUrl: null,
        coverUrl: null,
        contactEmail: null,
        phoneNumber: null,
        showZalo: false,
        skills: Prisma.DbNull,
        interestAreas: Prisma.DbNull,
        tagline: null,
        bio: null,
        linkUrl: null,
        className: null,
      },
    })
    const revokedConsents = await revokeAllPublicConsents(tx, userId)
    // Chỉ ghi tên trường, không ghi giá trị cũ (docs/02 §11).
    await auditSuccess(request, tx, AUDIT_ACTIONS.DATA_REQUEST_ANONYMIZE, id, {
      userId,
      fields: OPTIONAL_PROFILE_FIELDS.filter((field) => profile[field] !== null),
      revokedConsents,
    })
    await auditSuccess(request, tx, AUDIT_ACTIONS.DATA_REQUEST_PROCESS, id, {
      type: 'DELETION',
      from: 'PROCESSING',
      to: 'COMPLETED',
    })
  })
  return getDataRequest(id)
}
