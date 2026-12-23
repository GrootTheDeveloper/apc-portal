import type { FastifyRequest } from 'fastify'
import { z } from 'zod'

import { db } from '../../db/client.js'
import type { AuditCategory as Category, Prisma } from '../../db/generated/client.js'
import { AppError, forbidden, notFound } from '../../lib/errors.js'
import { pageArgs, pageQuery, toPage } from '../../lib/pagination.js'
import { incidentIdSchema, reasonSchema } from '../accounts/service.js'
import { type AuthUser, currentUser, denied, hasRole } from '../auth/rbac.js'
import { actionsIn, actionsMatching, areaOf, AREAS, changeOf, resolveNames, summarize } from './describe.js'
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
    error: 'Bạn đừng nhập email, mã hồ sơ hay mã đăng ký vào đây nhé, tìm bằng tên là được.',
  })

const filterSchema = pageQuery.extend({
  from: z.iso.datetime({ error: 'Bạn chọn ngày bắt đầu nhé.' }),
  /** không bao gồm mốc này: hết ngày 31 là 00:00 ngày kế tiếp */
  to: z.iso.datetime({ error: 'Bạn chọn ngày kết thúc nhé.' }),
  /** tên đăng nhập, ID tài khoản hoặc tên tác vụ nền */
  actor: internalRef.optional(),
  action: z.string().trim().min(1).max(100).regex(/^[a-z_.]+$/, 'Tên việc cần viết theo dạng account.lock.').optional(),
  targetType: z.string().trim().min(1).max(100).regex(/^\w+$/, 'Loại nội dung cần viết theo dạng USER.').optional(),
  targetId: internalRef.optional(),
  result: z.enum(AuditResult).optional(),
  area: z.enum(AREAS).optional(),
  /** tên người hoặc công việc */
  q: internalRef.optional(),
  /** chỉ việc hệ thống tự làm */
  automatic: z.literal('1').optional(),
})
type Filter = z.infer<typeof filterSchema>
const incidentSchema = z.object({ incidentId: incidentIdSchema, reason: reasonSchema })
const idParams = z.object({ id: z.string().min(1).max(64) })

const listSelect = {
  id: true, createdAt: true, actorType: true, actor: { select: { id: true, username: true, fullName: true, avatarUrl: true } },
  serviceName: true, actorRole: true, action: true, targetType: true, targetId: true, category: true, result: true,
  reason: true, metadata: true,
} satisfies Prisma.AuditLogSelect
const detailSelect = {
  ...listSelect, incidentId: true, ipAddress: true, userAgent: true,
} satisfies Prisma.AuditLogSelect

/**
 * Phần nhật ký xem được thường xuyên (docs/02 §8.6); nhiều vai trò thì hợp quyền. Ban Chủ nhiệm thấy nghiệp vụ và hai nhóm
 * tài khoản, vai; người giữ quyền kỹ thuật thấy bảo mật và vận hành.
 */
function ownScope(user: AuthUser): Prisma.AuditLogWhereInput {
  return {
    OR: [
      ...(hasRole(user, 'BOARD')
        ? [{ category: AuditCategory.BUSINESS }, { action: { startsWith: 'account.' } }, { action: { startsWith: 'role.' } }]
        : []),
      ...(hasRole(user, 'TECH_ADMIN') ? [{ category: { in: [AuditCategory.SECURITY, AuditCategory.OPERATIONS] } }] : []),
    ],
  }
}

function inOwnScope(user: AuthUser, row: { category: Category; action: string }) {
  if (hasRole(user, 'TECH_ADMIN') && row.category !== AuditCategory.BUSINESS) return true
  return hasRole(user, 'BOARD') && (row.category === AuditCategory.BUSINESS || /^(account|role)\./.test(row.action))
}

function parseFilter(raw: unknown): Filter {
  const query = filterSchema.parse(raw)
  const span = Date.parse(query.to) - Date.parse(query.from)
  if (span <= 0) throw new AppError(422, 'validation', 'Ngày kết thúc cần sau ngày bắt đầu bạn nhé.')
  if (span > MAX_RANGE_DAYS * DAY_MS) {
    throw new AppError(422, 'validation', `Mỗi lần tụi mình xem được tối đa ${MAX_RANGE_DAYS} ngày, bạn thu hẹp khoảng ngày giúp nhé.`)
  }
  return query
}

/** Khóa nhạy cảm của dòng cũ và địa chỉ email nằm trong giá trị không ra ngoài (SEC-09). */
function mask<T>(value: T): T {
  return JSON.parse(JSON.stringify(value), (_key, item: unknown) =>
    typeof item === 'string' ? item.replace(/[^\s<>@]+@[^\s<>@]+/g, '[email]') : item,
  ) as T
}

/** Người trùng tên đang tìm, là người làm hoặc là đối tượng; thêm buổi trùng tên và các việc có câu chứa từ đó. */
async function searchWhere(q: string): Promise<Prisma.AuditLogWhereInput> {
  const contains = { contains: q, mode: 'insensitive' as const }
  const [users, events] = await Promise.all([
    db.user.findMany({ where: { fullName: contains }, select: { id: true }, take: 100 }),
    db.event.findMany({ where: { title: contains }, select: { id: true }, take: 100 }),
  ])
  return {
    OR: [
      { actor: { fullName: contains } },
      { action: { in: actionsMatching(q) } },
      { targetId: { in: [...users, ...events].map((row) => row.id) } },
    ],
  }
}

/** Người từng làm việc gì đó trong khoảng ngày, cho ô "Mọi người". */
async function actorsIn(where: Prisma.AuditLogWhereInput) {
  const rows = await db.auditLog.groupBy({ by: ['actorId'], where: { AND: [where, { actorId: { not: null } }] } })
  return db.user.findMany({
    where: { id: { in: rows.flatMap((row) => row.actorId ?? []) } },
    select: { id: true, fullName: true },
    orderBy: [{ fullName: 'asc' }, { id: 'asc' }],
  })
}

async function listPage(user: AuthUser, scope: Prisma.AuditLogWhereInput, query: Filter) {
  const range: Prisma.AuditLogWhereInput = { AND: [scope, { createdAt: { gte: new Date(query.from), lt: new Date(query.to) } }] }
  const where: Prisma.AuditLogWhereInput = {
    AND: [
      range,
      query.actor
        ? { OR: [{ actorId: query.actor }, { serviceName: query.actor }, { actor: { username: { equals: query.actor, mode: 'insensitive' } } }] }
        : {},
      query.automatic ? { actorType: 'SERVICE' } : {},
      query.action ? { action: query.action } : {},
      query.area ? { action: { in: actionsIn(query.area) } } : {},
      query.q ? await searchWhere(query.q) : {},
      query.targetType ? { targetType: query.targetType } : {},
      query.targetId ? { targetId: query.targetId } : {},
      query.result ? { result: query.result } : {},
    ],
  }
  const [[rows, total], actors] = await Promise.all([
    db.$transaction([
      db.auditLog.findMany({ where, select: listSelect, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], ...pageArgs(query) }),
      db.auditLog.count({ where }),
    ]),
    actorsIn(range),
  ])
  const names = await resolveNames(rows, hasRole(user, 'BOARD'))
  const items = rows.map(({ metadata, reason, ...row }) => {
    const source = { ...row, metadata: cleanSensitiveData(metadata) ?? null }
    return { ...row, area: areaOf(row.action), ...mask({ reason, summary: summarize(source, names), change: changeOf(source, names) }) }
  })
  return { ...toPage(items, total, query), actors }
}

async function findLog(id: string) {
  const row = await db.auditLog.findUnique({ where: { id }, select: detailSelect })
  if (!row) throw notFound()
  return row
}

/** Làm sạch lần nữa khi đọc. */
async function toDetail(user: AuthUser, row: Awaited<ReturnType<typeof findLog>>) {
  const metadata = cleanSensitiveData(row.metadata) ?? null
  const names = await resolveNames([row], hasRole(user, 'BOARD'))
  const source = { ...row, metadata }
  return {
    ...row,
    area: areaOf(row.action),
    ...mask({ reason: row.reason, metadata, summary: summarize(source, names), change: changeOf(source, names) }),
  }
}

export function listAuditLogs(user: AuthUser, rawQuery: unknown) {
  return listPage(user, ownScope(user), parseFilter(rawQuery))
}

/** Dòng thuộc loại ngoài quyền: 403 (FLOW-21), có ghi nhật ký như mọi lần bị từ chối. */
export async function getAuditLog(request: FastifyRequest) {
  const user = currentUser(request)
  const row = await findLog(idParams.parse(request.params).id)
  if (!inOwnScope(user, row)) {
    throw await denied(request, forbidden('Loại nhật ký này chỉ xem được khi có mã sự cố và lý do.'))
  }
  const detail = await toDetail(user, row)
  // Địa chỉ IP và trình duyệt chỉ người giữ quyền kỹ thuật thấy khi không có sự cố.
  if (hasRole(user, 'TECH_ADMIN')) return detail
  const { ipAddress: _ip, userAgent: _agent, ...rest } = detail
  return rest
}

/** Quyền INCIDENT (docs/02 §8.6): chỉ các loại ngoài quyền thường, kèm mã sự cố + lý do, mỗi lần xem ghi audit SECURITY. */
export async function searchAuditLogsAsIncident(request: FastifyRequest) {
  const { incidentId, reason } = incidentSchema.parse(request.body ?? {})
  const query = parseFilter(request.body)
  const user = currentUser(request)
  const page = await listPage(user, { NOT: ownScope(user) }, query)
  await audit(request, {
    action: AUDIT_ACTIONS.SYSTEM_INCIDENT_ACCESS, targetType: 'AUDIT_LOG',
    category: AuditCategory.SECURITY, result: AuditResult.SUCCESS, incidentId, reason,
    metadata: { filters: query, total: page.total },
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
  return toDetail(currentUser(request), row)
}
