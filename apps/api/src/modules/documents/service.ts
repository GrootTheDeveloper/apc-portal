import type { FastifyReply, FastifyRequest } from 'fastify'
import { z } from 'zod'

import { db } from '../../db/client.js'
import type { Document as DocumentRecord, Prisma, Role } from '../../db/generated/client.js'
import { conflict, forbidden, notFound } from '../../lib/errors.js'
import { pageArgs, toPage, wholeListQuery } from '../../lib/pagination.js'
import { AUDIT_ACTIONS, audit, AuditCategory, AuditResult } from '../audit/service.js'
import { assertInScope, type AuthUser, canAccessDepartment, currentUser, departmentScope, hasRole, isTechOnly } from '../auth/rbac.js'
import { incidentIdSchema, reasonSchema } from '../accounts/service.js'
import { sendStoredFile, type FilesContext } from '../files/service.js'

const documentParams = z.object({ id: z.string().min(1).max(64) })
const versionParams = documentParams.extend({ versionId: z.string().min(1).max(64) })
const documentBase = z.object({
  title: z.string().trim().min(1, 'Bạn đặt tên cho tài liệu nhé.').max(160),
  description: z.string().trim().max(2000).nullish(),
  category: z.string().trim().min(1, 'Bạn chọn một mục cho tài liệu nhé.').max(80),
  departmentId: z.string().trim().min(1).nullish(),
  scope: z.enum(['DEPARTMENT', 'CLUB']),
  // Bỏ trống khi sửa thì giữ nguyên giá trị đang có.
  allowedRoles: z.array(z.enum(['MEMBER', 'DEPARTMENT_MANAGER', 'BOARD'])).max(3).optional(),
  eventId: z.string().min(1).max(64).nullish(),
  projectId: z.string().min(1).max(64).nullish(),
})
// Lý do không bắt buộc: thao tác tài liệu nào cũng làm lại được.
const optionalReason = z.string().trim().max(500, 'Lý do tối đa 500 ký tự.').optional()
const createSchema = documentBase.extend({ storedFileId: z.string().min(1).max(64), reason: optionalReason })
const updateSchema = documentBase.extend({ updatedAt: z.iso.datetime(), reason: optionalReason })
const fileActionSchema = z.object({
  storedFileId: z.string().min(1).max(64),
  note: z.string().trim().max(200, 'Bạn ghi ngắn trong 200 ký tự nhé.').optional(),
  reason: optionalReason,
  updatedAt: z.iso.datetime(),
})
const stateActionSchema = z.object({ reason: optionalReason, updatedAt: z.iso.datetime() })
const listQuerySchema = wholeListQuery.extend({ status: z.enum(['ACTIVE', 'ARCHIVED', 'ALL']).default('ALL') })
const metadataSchema = z.object({ incidentId: incidentIdSchema, reason: reasonSchema })

/** Tài liệu đã cất chỉ lấy lại được trong chừng này. */
const RESTORE_WINDOW = 30 * 24 * 60 * 60 * 1000
const restoreUntil = (archivedAt: Date | null) => (archivedAt ? new Date(archivedAt.getTime() + RESTORE_WINDOW) : null)

type AdminActor = FastifyRequest & { user: AuthUser }
type DocWithVersion = Prisma.DocumentGetPayload<{
  include: {
    department: { select: { id: true; name: true; code: true; status: true } }
    createdBy: { select: { fullName: true } }
    archivedBy: { select: { fullName: true } }
    versions: { orderBy: { versionNumber: 'desc' }; take: 1; include: { storedFile: true; uploadedBy: { select: { id: true; fullName: true } } } }
  }
}>

const latestVersion = {
  versions: {
    orderBy: { versionNumber: 'desc' as const },
    take: 1,
    include: { storedFile: true, uploadedBy: { select: { id: true, fullName: true } } },
  },
}
const adminInclude = {
  department: { select: { id: true, name: true, code: true, status: true } },
  createdBy: { select: { fullName: true } },
  archivedBy: { select: { fullName: true } },
  ...latestVersion,
}

function managedDepartmentIds(user: AuthUser) {
  return departmentScope(user).departmentId?.in ?? []
}

// Quản lý Ban chỉ quản lý tài liệu phạm vi ban mình; tài liệu toàn CLB chỉ BOARD quản lý.
const canManage = (user: AuthUser, document: Pick<DocumentRecord, 'departmentId' | 'scope'>) =>
  hasRole(user, 'BOARD') || (document.scope === 'DEPARTMENT' && canAccessDepartment(user, document.departmentId))

function assertManaged(user: AuthUser, document: Pick<DocumentRecord, 'departmentId' | 'scope'>) {
  if (!canManage(user, document)) throw notFound()
}

function assertScopeAllowed(user: AuthUser, scope: 'DEPARTMENT' | 'CLUB', departmentId: string | null) {
  if (scope === 'DEPARTMENT' && !departmentId) throw zodFieldError('departmentId', 'Bạn chọn ban giữ tài liệu này nhé.')
  if (hasRole(user, 'BOARD')) return
  if (scope === 'CLUB') throw forbidden('Trưởng ban chỉ chia sẻ được tài liệu trong ban mình. Bạn nhắn Ban Chủ nhiệm nếu muốn chia sẻ cho cả CLB nhé.')
  if (!departmentId || !managedDepartmentIds(user).includes(departmentId)) {
    throw forbidden('Bạn chỉ chia sẻ được tài liệu trong ban mình quản lý.')
  }
}

async function assertActiveDepartment(departmentId: string | null) {
  if (!departmentId) return
  const department = await db.department.findUnique({ where: { id: departmentId }, select: { status: true } })
  if (!department) throw zodFieldError('departmentId', 'Tụi mình không tìm thấy ban này, bạn chọn lại nhé.')
  if (department.status !== 'ACTIVE') throw zodFieldError('departmentId', 'Ban này không còn hoạt động nên không nhận tài liệu mới. Bạn chọn ban khác nhé.')
}

function zodFieldError(field: string, message: string) {
  return new z.ZodError([{ code: 'custom', path: [field], message, input: undefined }])
}

async function loadManagedDocument(user: AuthUser, id: string, tx = db) {
  const document = await tx.document.findUnique({ where: { id }, select: { id: true, departmentId: true, scope: true, status: true, updatedAt: true } })
  if (!document) throw notFound()
  assertManaged(user, document)
  return document
}

function assertFresh(updatedAt: string, actual: Date) {
  if (new Date(updatedAt).getTime() !== actual.getTime()) throw conflict('Có người vừa sửa tài liệu này. Bạn tải lại trang rồi thử lại nhé.')
}

async function touchDocument(tx: Prisma.TransactionClient, id: string, expectedUpdatedAt: string, data: Prisma.DocumentUncheckedUpdateManyInput = {}) {
  const { count } = await tx.document.updateMany({
    where: { id, updatedAt: new Date(expectedUpdatedAt) },
    data: { ...data, updatedAt: new Date(Math.max(Date.now(), new Date(expectedUpdatedAt).getTime() + 1)) },
  })
  if (!count) throw conflict('Có người vừa sửa tài liệu này. Bạn tải lại trang rồi thử lại nhé.')
}

async function assertDocumentFile(storedFileId: string, uploadedById: string) {
  const file = await db.storedFile.findFirst({
    where: { id: storedFileId, purpose: 'DOCUMENT', visibility: 'INTERNAL', uploadedById, scanStatus: { not: 'REJECTED' } },
    select: { id: true },
  })
  if (!file) throw zodFieldError('storedFileId', 'Tụi mình chưa dùng được tệp này. Bạn tải tệp lên lại giúp nhé.')
  return file
}

/** Chỉ gắn được vào buổi, dự án mình quản lý; ngoài ban trả 404 như không tồn tại. */
async function assertTargets(user: AuthUser, eventId: string | null | undefined, projectId: string | null | undefined) {
  if (eventId) {
    const event = await db.event.findUnique({ where: { id: eventId }, select: { departmentId: true } })
    if (!event) throw notFound()
    assertInScope(user, event.departmentId)
  }
  if (projectId) {
    const project = await db.project.findUnique({ where: { id: projectId }, select: { departmentId: true } })
    if (!project) throw notFound()
    assertInScope(user, project.departmentId)
  }
}

export async function listDocumentTargets(user: AuthUser) {
  const scope = departmentScope(user)
  const [events, projects] = await Promise.all([
    db.event.findMany({
      where: { ...scope, status: { notIn: ['CANCELLED', 'ARCHIVED'] } },
      select: { id: true, title: true, startAt: true },
      orderBy: { startAt: 'desc' },
      take: 100,
    }),
    db.project.findMany({ where: { ...scope, status: { not: 'ARCHIVED' } }, select: { id: true, title: true }, orderBy: { title: 'asc' }, take: 100 }),
  ])
  return { events, projects }
}

function serializeDocument(document: DocWithVersion) {
  const version = document.versions[0]
  return {
    id: document.id,
    title: document.title,
    description: document.description,
    category: document.category,
    department: document.department,
    departmentId: document.departmentId,
    scope: document.scope,
    allowedRoles: document.allowedRoles,
    status: document.status,
    linkUrl: document.linkUrl,
    eventId: document.eventId,
    projectId: document.projectId,
    createdBy: document.createdBy,
    archivedAt: document.archivedAt,
    archivedBy: document.archivedBy,
    restoreUntil: restoreUntil(document.archivedAt),
    updatedAt: document.updatedAt,
    createdAt: document.createdAt,
    currentVersion: version
      ? {
          id: version.id,
          versionNumber: version.versionNumber,
          originalName: version.storedFile.originalName,
          mimeType: version.storedFile.mimeType,
          size: version.storedFile.size,
          scanStatus: version.storedFile.scanStatus,
          note: version.note,
          createdAt: version.createdAt,
          uploadedBy: version.uploadedBy,
        }
      : null,
  }
}

function serializeVersion(version: { id: string; versionNumber: number; createdAt: Date }) {
  return { id: version.id, versionNumber: version.versionNumber, createdAt: version.createdAt }
}

export async function listAdminDocuments(user: AuthUser, rawQuery: unknown) {
  const query = listQuerySchema.parse(rawQuery)
  const where: Prisma.DocumentWhereInput = {
    ...(query.status === 'ALL' ? {} : { status: query.status }),
    ...(!hasRole(user, 'BOARD') ? { scope: 'DEPARTMENT' as const, departmentId: { in: managedDepartmentIds(user) } } : {}),
  }
  const [items, total] = await db.$transaction([
    db.document.findMany({ where, include: adminInclude, orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }], ...pageArgs(query) }),
    db.document.count({ where }),
  ])
  return toPage(items.map(serializeDocument), total, query)
}

export async function getAdminDocument(user: AuthUser, rawId: unknown) {
  const { id } = documentParams.parse(rawId)
  const document = await db.document.findUnique({ where: { id }, include: adminInclude })
  if (!document) throw notFound()
  assertManaged(user, document)
  return serializeDocument(document)
}

export async function createDocument(request: AdminActor, rawInput: unknown) {
  const input = createSchema.parse(rawInput)
  const user = currentUser(request)
  assertScopeAllowed(user, input.scope, input.departmentId ?? null)
  await assertActiveDepartment(input.departmentId ?? null)
  await assertDocumentFile(input.storedFileId, user.id)
  await assertTargets(user, input.eventId, input.projectId)
  const document = await db.$transaction(async (tx) => {
    const created = await tx.document.create({
      data: {
        title: input.title,
        description: input.description ?? null,
        category: input.category,
        departmentId: input.departmentId ?? null,
        scope: input.scope,
        allowedRoles: input.allowedRoles ?? [],
        eventId: input.eventId ?? null,
        projectId: input.projectId ?? null,
        createdById: user.id,
        versions: { create: { versionNumber: 1, storedFileId: input.storedFileId, uploadedById: user.id } },
      },
      include: adminInclude,
    })
    await audit(request, {
      action: AUDIT_ACTIONS.DOCUMENT_UPLOAD,
      targetType: 'DOCUMENT',
      targetId: created.id,
      category: AuditCategory.BUSINESS,
      result: AuditResult.SUCCESS,
      reason: input.reason || null,
      metadata: { scope: created.scope, departmentId: created.departmentId, allowedRoles: created.allowedRoles, versionId: created.versions[0]?.id },
    }, tx)
    return created
  })
  return serializeDocument(document)
}

export async function updateDocument(request: AdminActor, rawId: unknown, rawInput: unknown) {
  const { id } = documentParams.parse(rawId)
  const input = updateSchema.parse(rawInput)
  const user = currentUser(request)
  return db.$transaction(async (tx) => {
    const current = await tx.document.findUnique({ where: { id } })
    if (!current) throw notFound()
    assertManaged(user, current)
    assertFresh(input.updatedAt, current.updatedAt)
    if (current.status !== 'ACTIVE') throw conflict('Tài liệu này đang được cất. Bạn khôi phục rồi sửa tiếp nhé.')
    assertScopeAllowed(user, input.scope, input.departmentId ?? null)
    if ((input.departmentId ?? null) !== current.departmentId) await assertActiveDepartment(input.departmentId ?? null)
    // Chỉ kiểm chỗ gắn mới: buổi người khác gắn sẵn không chặn việc đổi tên.
    await assertTargets(user, input.eventId === current.eventId ? null : input.eventId, input.projectId === current.projectId ? null : input.projectId)
    await touchDocument(tx, id, input.updatedAt, {
        title: input.title,
        ...(input.description === undefined ? {} : { description: input.description }),
        category: input.category,
        departmentId: input.departmentId ?? null,
        scope: input.scope,
        ...(input.allowedRoles === undefined ? {} : { allowedRoles: input.allowedRoles }),
        ...(input.eventId === undefined ? {} : { eventId: input.eventId }),
        ...(input.projectId === undefined ? {} : { projectId: input.projectId }),
    })
    const updated = await tx.document.findUniqueOrThrow({ where: { id }, include: adminInclude })
    await audit(request, {
      action: AUDIT_ACTIONS.DOCUMENT_UPDATE_PERMISSION,
      targetType: 'DOCUMENT', targetId: id, category: AuditCategory.BUSINESS, result: AuditResult.SUCCESS,
      reason: input.reason || null,
      metadata: { title: updated.title, scope: updated.scope, departmentId: updated.departmentId, allowedRoles: updated.allowedRoles },
    }, tx)
    return serializeDocument(updated)
  })
}

async function nextVersion(tx: Prisma.TransactionClient, documentId: string, storedFileId: string, uploadedById: string, note: string | null) {
  const last = await tx.documentVersion.findFirst({ where: { documentId }, orderBy: { versionNumber: 'desc' }, select: { versionNumber: true } })
  return tx.documentVersion.create({ data: { documentId, storedFileId, uploadedById, note, versionNumber: (last?.versionNumber ?? 0) + 1 } })
}

export async function replaceDocumentFile(request: AdminActor, rawId: unknown, rawInput: unknown) {
  const { id } = documentParams.parse(rawId)
  const input = fileActionSchema.parse(rawInput)
  const user = currentUser(request)
  return db.$transaction(async (tx) => {
    const document = await tx.document.findUnique({ where: { id } })
    if (!document) throw notFound()
    // Kiểm phạm vi trước để người ngoài ban luôn nhận 404, không nhận lỗi về tệp.
    assertManaged(user, document)
    await assertDocumentFile(input.storedFileId, user.id)
    assertFresh(input.updatedAt, document.updatedAt)
    if (document.status !== 'ACTIVE') throw conflict('Tài liệu này đang được cất. Bạn khôi phục tài liệu rồi thay tệp nhé.')
    const version = await nextVersion(tx, id, input.storedFileId, user.id, input.note || null)
    await touchDocument(tx, id, input.updatedAt)
    await audit(request, {
      action: AUDIT_ACTIONS.DOCUMENT_REPLACE,
      targetType: 'DOCUMENT', targetId: id, category: AuditCategory.BUSINESS, result: AuditResult.SUCCESS,
      reason: input.reason || null, metadata: { versionId: version.id, versionNumber: version.versionNumber },
    }, tx)
    return serializeVersion(version)
  })
}

export async function listAdminVersions(user: AuthUser, rawParams: unknown) {
  const { id } = documentParams.parse(rawParams)
  await loadManagedDocument(user, id)
  const versions = await db.documentVersion.findMany({
    where: { documentId: id }, orderBy: { versionNumber: 'desc' },
    include: { storedFile: { select: { originalName: true, mimeType: true, size: true, scanStatus: true } }, uploadedBy: { select: { id: true, fullName: true } } },
  })
  return versions.map((version) => ({
    id: version.id,
    versionNumber: version.versionNumber,
    createdAt: version.createdAt,
    note: version.note,
    isCurrent: versions[0]?.id === version.id,
    storedFile: version.storedFile,
    uploadedBy: version.uploadedBy,
  }))
}

export async function restoreDocumentVersion(request: AdminActor, rawParams: unknown, rawInput: unknown) {
  const { id, versionId } = versionParams.parse(rawParams)
  const input = stateActionSchema.parse(rawInput)
  const user = currentUser(request)
  return db.$transaction(async (tx) => {
    const document = await tx.document.findUnique({ where: { id } })
    if (!document) throw notFound()
    assertManaged(user, document)
    assertFresh(input.updatedAt, document.updatedAt)
    if (document.status === 'ARCHIVED') throw conflict('Tài liệu này đang được cất. Bạn khôi phục tài liệu trước nhé.')
    const old = await tx.documentVersion.findFirst({
      where: { id: versionId, documentId: id, storedFile: { scanStatus: 'CLEAN' } },
      select: { storedFileId: true, versionNumber: true },
    })
    if (!old) throw notFound()
    const version = await nextVersion(tx, id, old.storedFileId, user.id, `Lấy lại nội dung bản ${old.versionNumber}`)
    await touchDocument(tx, id, input.updatedAt)
    await audit(request, {
      action: AUDIT_ACTIONS.DOCUMENT_REPLACE,
      targetType: 'DOCUMENT', targetId: id, category: AuditCategory.BUSINESS, result: AuditResult.SUCCESS,
      reason: input.reason || null, metadata: { restoredFromVersionId: versionId, versionId: version.id, versionNumber: version.versionNumber },
    }, tx)
    return serializeVersion(version)
  })
}

async function changeStatus(request: AdminActor, rawId: unknown, rawInput: unknown, status: 'ACTIVE' | 'ARCHIVED') {
  const { id } = documentParams.parse(rawId)
  const input = stateActionSchema.parse(rawInput)
  const user = currentUser(request)
  return db.$transaction(async (tx) => {
    const document = await tx.document.findUnique({ where: { id } })
    if (!document) throw notFound()
    assertManaged(user, document)
    assertFresh(input.updatedAt, document.updatedAt)
    if (document.status === status) throw conflict(status === 'ARCHIVED' ? 'Tài liệu này đã được cất rồi.' : 'Tài liệu này đang được dùng.')
    const until = restoreUntil(document.archivedAt)
    if (status === 'ACTIVE' && until && until.getTime() < Date.now()) {
      throw conflict('Tài liệu này đã cất quá 30 ngày nên không lấy lại được nữa.')
    }
    const archived = status === 'ARCHIVED'
    await touchDocument(tx, id, input.updatedAt, { status, archivedAt: archived ? new Date() : null, archivedById: archived ? user.id : null })
    const updated = await tx.document.findUniqueOrThrow({ where: { id }, include: adminInclude })
    await audit(request, {
      action: AUDIT_ACTIONS.DOCUMENT_ARCHIVE,
      targetType: 'DOCUMENT', targetId: id, category: AuditCategory.BUSINESS, result: AuditResult.SUCCESS,
      reason: input.reason || null, metadata: { from: document.status, to: status },
    }, tx)
    return serializeDocument(updated)
  })
}

export const archiveDocument = (request: AdminActor, id: unknown, input: unknown) => changeStatus(request, id, input, 'ARCHIVED')
export const restoreDocument = (request: AdminActor, id: unknown, input: unknown) => changeStatus(request, id, input, 'ACTIVE')

/** Cựu thành viên không vào thư viện tài liệu. */
async function assertLibraryReader(user: AuthUser) {
  const person = await db.user.findUnique({ where: { id: user.id }, select: { memberStatus: true } })
  if (person?.memberStatus === 'ALUMNI') throw forbidden('Thư viện tài liệu dành cho thành viên đang sinh hoạt.')
}

export function portalAccessWhere(user: AuthUser): Prisma.DocumentWhereInput {
  if (isTechOnly(user)) throw notFound()
  if (hasRole(user, 'BOARD')) return { status: 'ACTIVE' }
  const departments = new Set([...(user.departmentId ? [user.departmentId] : []), ...managedDepartmentIds(user)])
  const roles = [...new Set(user.roles.map(({ role }) => role))] as Role[]
  return {
    status: 'ACTIVE',
    OR: [
      { scope: 'CLUB' },
      ...(departments.size ? [{ scope: 'DEPARTMENT' as const, departmentId: { in: [...departments] } }] : []),
    ],
    AND: [{ OR: [{ allowedRoles: { isEmpty: true } }, { allowedRoles: { hasSome: roles } }] }],
  }
}

export async function listPortalDocuments(user: AuthUser, rawQuery: unknown) {
  const query = wholeListQuery.parse(rawQuery)
  await assertLibraryReader(user)
  const where = portalAccessWhere(user)
  const [items, total] = await db.$transaction([
    db.document.findMany({ where, include: adminInclude, orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }], ...pageArgs(query) }),
    db.document.count({ where }),
  ])
  return toPage(items.map(serializeDocument), total, query)
}

export async function getPortalDocument(user: AuthUser, rawId: unknown) {
  const { id } = documentParams.parse(rawId)
  await assertLibraryReader(user)
  const where = portalAccessWhere(user)
  const document = await db.document.findFirst({ where: { AND: [where, { id }] }, include: adminInclude })
  if (!document) throw notFound()
  return serializeDocument(document)
}

export async function downloadDocumentVersion(
  context: FilesContext,
  user: AuthUser,
  reply: FastifyReply,
  rawParams: unknown,
) {
  const { id, versionId } = versionParams.parse(rawParams)
  await assertLibraryReader(user)
  const where = portalAccessWhere(user)
  const access = await db.document.findFirst({
    where: { AND: [where, { id }] },
    select: { departmentId: true, scope: true },
  })
  if (!access) throw notFound()
  // Bản đã bị thay thì chỉ người quản lý tài liệu tải được (docs/02 §8.5).
  const version = await db.documentVersion.findFirst({
    where: { ...(canManage(user, access) ? { id: versionId } : {}), documentId: id, storedFile: { scanStatus: 'CLEAN' } },
    orderBy: { versionNumber: 'desc' },
    select: { id: true, storedFileId: true },
  })
  if (!version || version.id !== versionId) throw notFound()
  return sendStoredFile(context, reply, { id: version.storedFileId, purpose: 'DOCUMENT', visibility: 'INTERNAL' }, 'private, no-store')
}

export async function getDocumentStorageMetadata(request: FastifyRequest, rawParams: unknown, rawInput: unknown) {
  const { id, versionId } = versionParams.parse(rawParams)
  const input = metadataSchema.parse(rawInput)
  const version = await db.documentVersion.findFirst({
    where: { id: versionId, documentId: id },
    select: {
      id: true,
      storedFile: { select: { storageKey: true, size: true, scanStatus: true, mimeType: true, purpose: true, visibility: true } },
    },
  })
  if (!version) throw notFound()
  await audit(request, {
    action: AUDIT_ACTIONS.SYSTEM_INCIDENT_ACCESS,
    targetType: 'DOCUMENT_VERSION', targetId: version.id,
    category: AuditCategory.SECURITY, result: AuditResult.SUCCESS,
    incidentId: input.incidentId, reason: input.reason,
    metadata: { storageKey: version.storedFile.storageKey, size: version.storedFile.size, scanStatus: version.storedFile.scanStatus },
  })
  return { storageKey: version.storedFile.storageKey, size: version.storedFile.size, scanStatus: version.storedFile.scanStatus }
}
