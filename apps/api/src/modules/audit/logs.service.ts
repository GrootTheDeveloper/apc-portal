import type { FastifyRequest } from 'fastify'
import { z } from 'zod'

import { db } from '../../db/client.js'
import type { AuditCategory as Category, Prisma } from '../../db/generated/client.js'
import { AppError, forbidden, notFound } from '../../lib/errors.js'
import { pageArgs, pageQuery, toPage } from '../../lib/pagination.js'
import { incidentIdSchema, reasonSchema } from '../accounts/service.js'
import { type AuthUser, currentUser, denied, hasRole } from '../auth/rbac.js'
import { AUDIT_ACTIONS, audit, AuditCategory, AuditResult, cleanSensitiveData } from './service.js'

// Tra cứu nhật ký (B4, FLOW-21). Chỉ đọc. File riêng vì rbac.ts import audit/service.ts.

export const MAX_RANGE_DAYS = 31
const DAY_MS = 86_400_000

// Ô gõ tự do trên URL: chặn email và mã hồ sơ/mã đăng ký (`publicCode()`), không để lọt vào log hay audit (OPS-11).
const internalRef = z
  .string()
  .trim()
  .min(1)
  .max(200)
  .refine((value) => !value.includes('@') && !/^[2-9A-HJKMNP-Z]{12}$/.test(value), {
    error: 'Không nhập email, mã hồ sơ hay mã đăng ký; dùng tên đăng nhập hoặc ID nội bộ.',
  })

const filterSchema = pageQuery.extend({
  from: z.iso.datetime({ error: 'Chọn ngày bắt đầu.' }),
  /** không bao gồm mốc này: hết ngày 31 là 00:00 ngày kế tiếp */
  to: z.iso.datetime({ error: 'Chọn ngày kết thúc.' }),
  /** tên đăng nhập, ID tài khoản hoặc tên tác vụ nền */
  actor: internalRef.optional(),
  action: z.string().trim().min(1).max(100).regex(/^[a-z_.]+$/, 'Hành động có dạng account.lock.').optional(),
  targetType: z.string().trim().min(1).max(100).regex(/^\w+$/, 'Loại đối tượng có dạng USER.').optional(),
  targetId: internalRef.optional(),
  result: z.enum(AuditResult).optional(),
})
type Filter = z.infer<typeof filterSchema>
const incidentSchema = z.object({ incidentId: incidentIdSchema, reason: reasonSchema })
const idParams = z.object({ id: z.string().min(1).max(64) })

const listSelect = {
  id: true, createdAt: true, actorType: true, actor: { select: { id: true, username: true, fullName: true } },
  serviceName: true, actorRole: true, action: true, targetType: true, targetId: true, category: true, result: true,
} satisfies Prisma.AuditLogSelect
const detailSelect = {
  ...listSelect, reason: true, incidentId: true, metadata: true, ipAddress: true, userAgent: true,
} satisfies Prisma.AuditLogSelect

/** Loại nhật ký xem được thường xuyên (docs/02 §8.6); nhiều vai trò thì hợp quyền. */
function ownCategories(user: AuthUser): Category[] {
  return [
    ...(hasRole(user, 'BOARD') ? [AuditCategory.BUSINESS] : []),
    ...(hasRole(user, 'TECH_ADMIN') ? [AuditCategory.SECURITY, AuditCategory.OPERATIONS] : []),
  ]
}

function parseFilter(raw: unknown): Filter {
  const query = filterSchema.parse(raw)
  const span = Date.parse(query.to) - Date.parse(query.from)
  if (span <= 0) throw new AppError(422, 'validation', 'Ngày kết thúc phải sau ngày bắt đầu.')
  if (span > MAX_RANGE_DAYS * DAY_MS) {
    throw new AppError(422, 'validation', `Khoảng thời gian tối đa ${MAX_RANGE_DAYS} ngày. Vui lòng thu hẹp.`)
  }
  return query
}

async function listPage(categories: Category[], query: Filter) {
  const where: Prisma.AuditLogWhereInput = {
    category: { in: categories },
    createdAt: { gte: new Date(query.from), lt: new Date(query.to) },
    ...(query.actor
      ? { OR: [{ actorId: query.actor }, { serviceName: query.actor }, { actor: { username: { equals: query.actor, mode: 'insensitive' } } }] }
      : {}),
    ...(query.action ? { action: query.action } : {}),
    ...(query.targetType ? { targetType: query.targetType } : {}),
    ...(query.targetId ? { targetId: query.targetId } : {}),
    ...(query.result ? { result: query.result } : {}),
  }
  const [items, total] = await db.$transaction([
    db.auditLog.findMany({ where, select: listSelect, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], ...pageArgs(query) }),
    db.auditLog.count({ where }),
  ])
  return toPage(items, total, query)
}

async function findLog(id: string) {
  const row = await db.auditLog.findUnique({ where: { id }, select: detailSelect })
  if (!row) throw notFound()
  return row
}

/** Làm sạch lần nữa khi đọc: khóa nhạy cảm của dòng cũ và địa chỉ email nằm trong giá trị (SEC-09). */
function toDetail(row: Awaited<ReturnType<typeof findLog>>) {
  const safe = { reason: row.reason, metadata: cleanSensitiveData(row.metadata) ?? null }
  const masked = JSON.parse(JSON.stringify(safe), (_key, value: unknown) =>
    typeof value === 'string' ? value.replace(/[^\s<>@]+@[^\s<>@]+/g, '[email]') : value,
  ) as typeof safe
  return { ...row, ...masked }
}

export function listAuditLogs(user: AuthUser, rawQuery: unknown) {
  return listPage(ownCategories(user), parseFilter(rawQuery))
}

/** Dòng thuộc loại ngoài quyền: 403 (FLOW-21), có ghi nhật ký như mọi lần bị từ chối. */
export async function getAuditLog(request: FastifyRequest) {
  const row = await findLog(idParams.parse(request.params).id)
  if (!ownCategories(currentUser(request)).includes(row.category)) {
    throw await denied(request, forbidden('Loại nhật ký này chỉ xem được khi có mã sự cố và lý do.'))
  }
  return toDetail(row)
}

/** Quyền INCIDENT (docs/02 §8.6): chỉ các loại ngoài quyền thường, kèm mã sự cố + lý do, mỗi lần xem ghi audit SECURITY. */
export async function searchAuditLogsAsIncident(request: FastifyRequest) {
  const { incidentId, reason } = incidentSchema.parse(request.body ?? {})
  const query = parseFilter(request.body)
  const own = ownCategories(currentUser(request))
  const categories = Object.values(AuditCategory).filter((category) => !own.includes(category))
  const page = await listPage(categories, query)
  await audit(request, {
    action: AUDIT_ACTIONS.SYSTEM_INCIDENT_ACCESS, targetType: 'AUDIT_LOG',
    category: AuditCategory.SECURITY, result: AuditResult.SUCCESS, incidentId, reason,
    metadata: { categories, filters: query, total: page.total },
  })
  return page
}

export async function getAuditLogAsIncident(request: FastifyRequest) {
  const { id } = idParams.parse(request.params)
  const { incidentId, reason } = incidentSchema.parse(request.body ?? {})
  const row = await findLog(id)
  await audit(request, {
    action: AUDIT_ACTIONS.SYSTEM_INCIDENT_ACCESS, targetType: 'AUDIT_LOG', targetId: id,
    category: AuditCategory.SECURITY, result: AuditResult.SUCCESS, incidentId, reason,
    metadata: { category: row.category },
  })
  return toDetail(row)
}
