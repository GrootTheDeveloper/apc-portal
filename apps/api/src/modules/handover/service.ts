import type { FastifyRequest } from 'fastify'
import { z } from 'zod'

import { db } from '../../db/client.js'
import type { Prisma } from '../../db/generated/client.js'
import { termYearRange } from '../../lib/clubYear.js'
import { conflict, forbidden, notFound } from '../../lib/errors.js'
import { formatVnDateTime } from '../../lib/vnTime.js'
import { effectiveRoleWindow } from '../accounts/privileged.js'
import { AUDIT_ACTIONS, audit, AuditCategory, AuditResult } from '../audit/service.js'
import { fieldError } from '../auth/password-policy.js'
import { type AuthUser, currentUser } from '../auth/rbac.js'
import { createExport, type ExportsContext } from '../exports/service.js'
import { notify } from '../notices/notify.js'
import { currentYear, documentSelect, lockYear, toDocument, yearParam } from '../years/clubYears.js'
import { sameVersion } from '../years/reports.service.js'
import { draftLines, hasLeft, itemSelect, keyOf, type Line, toPerson } from './lines.js'
import { settleHandover } from './settle.js'

// Bàn giao nhiệm kỳ cho năm mới (mở từ bước 4 của Sang năm mới): soạn dần rồi lên lịch. Sau khi lên lịch thì danh sách
// đứng yên, người nhận bấm "Đã nhận" ở Bảng tin; vai đổi ở settle.ts.

type Tx = Prisma.TransactionClient

const PAPERS = { minutes: 'minutesDocumentId', proposal: 'proposalDocumentId', decision: 'decisionDocumentId' } as const
type Paper = keyof typeof PAPERS
const PAPER_KEYS = Object.keys(PAPERS) as Paper[]

const handoverSelect = {
  id: true,
  status: true,
  effectiveAt: true,
  updatedAt: true,
  minutesDocument: { select: documentSelect },
  proposalDocument: { select: documentSelect },
  decisionDocument: { select: documentSelect },
  items: { select: itemSelect, orderBy: { id: 'asc' } },
} satisfies Prisma.HandoverSelect

/** Từ ngày 1 tháng 10 mới lên lịch được, một tháng trước khi hết nhiệm kỳ. */
const opensAt = (year: number) => new Date(`${year}-10-01T00:00:00+07:00`)

/** Người nhận phải đang sinh hoạt và đăng nhập được. */
const receiverWhere = { status: 'ACTIVE', memberStatus: 'ACTIVE' } satisfies Prisma.UserWhereInput

const toLine = (item: Prisma.HandoverItemGetPayload<{ select: typeof itemSelect }>): Line & { acceptedAt: Date | null } => ({
  key: keyOf(item),
  kind: item.kind,
  title: item.title,
  state: null,
  role: item.role,
  position: item.position,
  departmentId: item.departmentId,
  from: item.fromUser,
  to: item.toUser,
  note: item.note,
  oldRemovedAt: item.oldRemovedAt,
  acceptedAt: item.acceptedAt,
})

export async function getHandover(request: FastifyRequest, now = new Date()) {
  const year = yearParam(request.params)
  const [current, row, clubYear, people, unseated] = await Promise.all([
    currentYear(db, now),
    db.handover.findUnique({ where: { year }, select: handoverSelect }),
    db.clubYear.findUnique({ where: { startYear: year }, select: { advisors: true, lockedAt: true } }),
    db.user.findMany({ where: receiverWhere, select: { id: true, fullName: true, avatarUrl: true, department: { select: { name: true } } }, orderBy: [{ fullName: 'asc' }, { id: 'asc' }] }),
    // Vai Ban Chủ nhiệm chưa ghi chức danh thì không nằm ở dòng nào, nên phải nhắc.
    db.userRole.findMany({ where: { role: 'BOARD', position: null, status: 'ACTIVE', ...effectiveRoleWindow(now) }, select: { user: { select: { fullName: true } } } }),
  ])
  const draft = !row || row.status === 'DRAFT'
  const lines = draft ? (await draftLines(db, year, row?.items ?? [], now)).map((line) => ({ ...line, acceptedAt: null })) : row.items.map(toLine)
  return {
    year,
    current,
    status: row?.status ?? 'DRAFT',
    effectiveAt: row?.effectiveAt ?? termYearRange(year).from,
    opensAt: opensAt(year),
    canSchedule: draft && now >= opensAt(year),
    locked: Boolean(clubYear?.lockedAt),
    updatedAt: row?.updatedAt ?? null,
    lines: lines.map(({ from, ...line }) => ({ ...line, from: from && toPerson(from), fromLeft: hasLeft(from) })),
    papers: { minutes: toDocument(row?.minutesDocument), proposal: toDocument(row?.proposalDocument), decision: toDocument(row?.decisionDocument) },
    advisors: clubYear?.advisors ?? null,
    people: people.map(({ department, ...person }) => ({ ...person, department: department?.name ?? null })),
    unseated: unseated.map(({ user }) => user.fullName),
  }
}

const id = z.string().min(1).max(64)
const note = z.string().trim().max(1000, 'Lời dặn dài quá 1000 ký tự rồi, bạn rút gọn giúp nhé.').transform((value) => value || null)
const itemSchema = z.strictObject({
  key: z.string().min(3).max(100),
  toUserId: id.nullable().optional(),
  note: note.optional(),
  oldRemoved: z.boolean().optional(),
  /** việc gõ thêm: tên của việc, và bỏ việc đó đi */
  title: z.string().trim().min(1, 'Bạn ghi tên việc giúp tụi mình nhé.').max(160, 'Tên việc dài quá 160 ký tự rồi, bạn rút gọn giúp nhé.').optional(),
  removed: z.boolean().optional(),
})
const patchSchema = z.strictObject({
  items: z.array(itemSchema).max(200).default([]),
  papers: z.strictObject({ minutes: id.optional(), proposal: id.optional(), decision: id.optional() }).default({}),
  advisors: z.string().trim().max(200, 'Phần này dài quá 200 ký tự rồi, bạn rút gọn giúp nhé.').transform((value) => value || null).optional(),
  updatedAt: z.iso.datetime().nullable(),
})

const STALE = 'Có người vừa sửa phần bàn giao này. Bạn tải lại trang để xem bản mới nhé.'

/** Khóa dòng bàn giao tới hết transaction để hai người bấm cùng lúc thì người sau thấy việc của người trước. */
async function lockHandover(tx: Tx, year: number) {
  await tx.$queryRaw`SELECT id FROM handovers WHERE year = ${year} FOR UPDATE`
  return tx.handover.findUnique({ where: { year }, select: handoverSelect })
}

/** Tự lưu từng dòng. Sau khi lên lịch chỉ còn đổi được người nhận chưa bấm Đã nhận, lời dặn của dòng đó và ô "Đã gỡ người cũ". */
export async function updateHandover(request: FastifyRequest) {
  const year = yearParam(request.params)
  const input = patchSchema.parse(request.body)
  return db.$transaction(async (tx) => {
    await lockYear(tx, year)
    const found = await lockHandover(tx, year)
    if (!sameVersion(found, input.updatedAt)) throw conflict(STALE)
    await checkReceivers(tx, input.items)
    const { id: handoverId } = found ?? (await tx.handover.create({ data: { year, effectiveAt: termYearRange(year).from }, select: { id: true } }))
    if (found && found.status !== 'DRAFT') await updateScheduled(tx, request, found, input.items)
    else await saveDraft(tx, year, handoverId, found?.items ?? [], input.items)

    const papers = PAPER_KEYS.flatMap((paper) => (input.papers[paper] ? [[paper, input.papers[paper]] as const] : []))
    for (const [paper, documentId] of papers) {
      if ((await tx.document.count({ where: { id: documentId, status: 'ACTIVE' } })) === 0) throw fieldError(`papers.${paper}`, 'Tài liệu này không còn dùng được, bạn chọn tệp khác nhé.')
    }
    if (input.advisors !== undefined) await tx.clubYear.update({ where: { startYear: year }, data: { advisors: input.advisors }, select: { startYear: true } })
    // Trang tự lưu sau mỗi lần ngừng gõ nên bản nháp không ghi nhật ký, trừ lúc đính giấy.
    if (papers.length > 0) await record(request, tx, year, 'HANDOVER_UPDATE', { papers: papers.map(([paper]) => paper) })
    return tx.handover.update({ where: { id: handoverId }, data: { updatedAt: new Date(), ...Object.fromEntries(papers.map(([paper, documentId]) => [PAPERS[paper], documentId])) }, select: { updatedAt: true } })
  })
}

type ItemInput = z.infer<typeof itemSchema>

async function checkReceivers(tx: Tx, items: ItemInput[]) {
  const ids = [...new Set(items.flatMap((item) => item.toUserId ?? []))]
  const ready = await tx.user.findMany({ where: { id: { in: ids }, ...receiverWhere }, select: { id: true } })
  const issues = items.flatMap((item) =>
    item.toUserId && !ready.some((user) => user.id === item.toUserId) ? [{ code: 'custom' as const, path: ['items', item.key], message: 'Bạn này không nhận bàn giao được nữa, bạn chọn người khác giúp nhé.', input: undefined }] : [])
  if (issues.length > 0) throw new z.ZodError(issues)
}

const fieldsOf = (line: Line) => ({ kind: line.kind, title: line.title, role: line.role, position: line.position, departmentId: line.departmentId, fromUserId: line.from?.id ?? null })
const refOf = (key: string) => ({ refType: key.slice(0, key.indexOf(':')), refId: key.slice(key.indexOf(':') + 1) })

async function saveDraft(tx: Tx, year: number, handoverId: string, saved: Prisma.HandoverItemGetPayload<{ select: typeof itemSelect }>[], items: ItemInput[]) {
  if (items.length === 0) return
  const lines = new Map((await draftLines(tx, year, saved, new Date())).map((line) => [line.key, line]))
  for (const item of items) {
    const ref = refOf(item.key)
    const where = { handoverId_refType_refId: { handoverId, ...ref } }
    const line = lines.get(item.key)
    if (ref.refType === 'OTHER') {
      if (item.removed) {
        await tx.handoverItem.deleteMany({ where: { handoverId, ...ref } })
        continue
      }
      if (!line && !item.title) throw conflict(STALE)
    } else if (!line || item.removed || item.title) throw conflict(STALE)
    const change = {
      ...(item.toUserId !== undefined && { toUserId: item.toUserId }),
      ...(item.note !== undefined && { note: item.note }),
      ...(item.title && { title: item.title }),
      ...(item.oldRemoved !== undefined && { oldRemovedAt: item.oldRemoved ? new Date() : null }),
    }
    const base = line ? fieldsOf(line) : { kind: 'TASK' as const, title: item.title! }
    await tx.handoverItem.upsert({ where, create: { handoverId, ...ref, ...base, ...change }, update: change })
  }
}

async function updateScheduled(tx: Tx, request: FastifyRequest, handover: Prisma.HandoverGetPayload<{ select: typeof handoverSelect }>, items: ItemInput[]) {
  if (items.length === 0) return
  const year = yearParam(request.params)
  const changed: string[] = []
  const receivers: string[] = []
  let ownRole = false
  let rolesMoved = false
  const next = handover.items.map((item) => ({ ...item }))
  for (const input of items) {
    const item = next.find((row) => keyOf(row) === input.key)
    if (!item || input.removed || input.title) throw conflict('Bàn giao đã lên lịch nên danh sách không thêm bớt được nữa.')
    const reassign = input.toUserId !== undefined && input.toUserId !== (item.toUser?.id ?? null)
    if ((reassign || input.note !== undefined) && item.acceptedAt) throw conflict(`${item.toUser?.fullName ?? 'Bạn ấy'} đã nhận phần này rồi nên không đổi được nữa.`)
    if (reassign && !input.toUserId) throw fieldError(`items.${input.key}`, 'Bàn giao đã lên lịch nên bạn chọn một người nhận giúp nhé.')
    if (reassign) {
      item.toUser = await tx.user.findUniqueOrThrow({ where: { id: input.toUserId! }, select: { id: true, fullName: true, avatarUrl: true } })
      receivers.push(input.toUserId!)
      if (item.kind === 'ROLE') {
        rolesMoved = true
        ownRole ||= input.toUserId === currentUser(request).id
      }
    }
    await tx.handoverItem.update({
      where: { id: item.id },
      data: {
        ...(reassign && { toUserId: input.toUserId!, acceptedAt: sameHands(item) ? new Date() : null }),
        ...(input.note !== undefined && { note: input.note }),
        ...(input.oldRemoved !== undefined && { oldRemovedAt: input.oldRemoved ? new Date() : null }),
      },
    })
    changed.push(input.key)
  }
  // Người khác đã giao vai cho mình từ lúc lên lịch thì vẫn sửa được các dòng còn lại.
  if (ownRole) throw forbidden(OWN_ROLE)
  if (rolesMoved) await assertRoles(tx, next.map(toLine))
  if (receivers.length > 0) {
    await notify(tx, { type: 'HANDOVER_ASSIGNED', refId: handover.id, userIds: receivers, actorId: currentUser(request).id })
  }
  await record(request, tx, year, 'HANDOVER_UPDATE', { changed })
}

/** Đồ và việc vẫn do người cũ giữ tiếp thì không cần bấm nhận. Vai thì luôn cần, vì nhận tiếp là thêm một nhiệm kỳ. */
const sameHands = (item: { kind: string; fromUser: { id: string } | null; toUser: { id: string } | null }) => item.kind !== 'ROLE' && item.fromUser !== null && item.fromUser.id === item.toUser?.id

const OWN_ROLE = 'Bạn có tên trong phần Người mới, mà không ai tự giao vai cho chính mình được. Bạn nhờ một bạn khác trong Ban Chủ nhiệm làm giúp nhé.'

/** Các luật về bộ vai mới: BR-21 (không giữ cả Ban Chủ nhiệm lẫn kỹ thuật), mỗi bạn một ghế, đủ 2 người. */
async function assertRoles(tx: Tx, lines: Line[]) {
  const roles = lines.filter((line) => line.kind === 'ROLE' && line.to)
  const board = roles.filter((line) => line.role === 'BOARD').map((line) => line.to!)
  const twice = board.find((person, index) => board.findIndex(({ id }) => id === person.id) !== index)
  if (twice) throw conflict(`${twice.fullName} đang được chọn cho hai chức danh trong Ban Chủ nhiệm. Mỗi bạn chỉ giữ một chức danh thôi nhé.`)
  if (board.length < 2) throw conflict('Ban Chủ nhiệm mới cần ít nhất 2 bạn. Bạn chọn thêm người ở bước Người mới nhé.')
  const tech = roles.filter((line) => line.role === 'TECH_ADMIN').map((line) => line.to!)
  const holders = await tx.userRole.findMany({
    where: { userId: { in: [...board, ...tech].map(({ id }) => id) }, role: { in: ['BOARD', 'TECH_ADMIN'] }, status: { in: ['PENDING', 'ACTIVE'] }, ...effectiveRoleWindow(new Date()) },
    select: { userId: true, role: true },
  })
  const holds = (role: 'BOARD' | 'TECH_ADMIN', userId: string) => holders.some((row) => row.role === role && row.userId === userId)
  const both = board.find(({ id }) => holds('TECH_ADMIN', id) || tech.some((person) => person.id === id)) ?? tech.find(({ id }) => holds('BOARD', id))
  if (both) throw conflict(`${both.fullName} đang giữ vai còn lại nên chưa nhận được: một bạn không vừa ở Ban Chủ nhiệm vừa giữ quyền kỹ thuật. Bạn chọn người khác, hoặc gỡ vai cũ ở Phân quyền trước nhé.`)
}

const record = (request: FastifyRequest, tx: Tx, year: number, action: 'HANDOVER_SCHEDULE' | 'HANDOVER_UPDATE', metadata: Record<string, unknown>) =>
  audit(request, { action: AUDIT_ACTIONS[action], targetType: 'CLUB_YEAR', targetId: String(year), category: AuditCategory.SECURITY, result: AuditResult.SUCCESS, metadata }, tx)

const scheduleSchema = z.strictObject({ updatedAt: z.iso.datetime() })

/** Chốt danh sách và báo cho người nhận. Chưa ai đổi vai ở bước này. */
export async function scheduleHandover(request: FastifyRequest, now = new Date()) {
  const year = yearParam(request.params)
  const { updatedAt } = scheduleSchema.parse(request.body)
  return db.$transaction(async (tx) => {
    await lockYear(tx, year)
    const found = await lockHandover(tx, year)
    if (!found) throw conflict('Bạn chọn người mới trước rồi lên lịch nhé.')
    if (found.status !== 'DRAFT') throw conflict('Bàn giao này đã lên lịch rồi. Bạn tải lại trang để xem ai đã nhận nhé.')
    if (!sameVersion(found, updatedAt)) throw conflict(STALE)
    if (now < opensAt(year)) throw conflict(`Từ ngày 01/10/${year} bạn mới lên lịch được. Từ giờ tới lúc đó bạn cứ soạn dần nhé.`)
    if (now >= termYearRange(year).to) throw conflict('Nhiệm kỳ này đã qua rồi nên không lên lịch bàn giao được nữa.')
    const lines = await draftLines(tx, year, found.items, now)
    // RP-05: không ai tự giao vai cho mình.
    if (lines.some((line) => line.kind === 'ROLE' && line.to?.id === currentUser(request).id)) throw forbidden(OWN_ROLE)
    await assertRoles(tx, lines)
    await checkReceivers(tx, lines.map((line) => ({ key: line.key, toUserId: line.to?.id ?? null })))

    // Việc đã xong từ lúc soạn thì không còn trong danh sách, bỏ dòng cũ đi rồi ghi lại đủ mọi dòng.
    await tx.handoverItem.deleteMany({ where: { handoverId: found.id } })
    await tx.handoverItem.createMany({
      data: lines.map((line) => ({
        handoverId: found.id,
        ...refOf(line.key),
        ...fieldsOf(line),
        toUserId: line.to?.id ?? null,
        note: line.note,
        oldRemovedAt: line.oldRemovedAt,
        acceptedAt: sameHands({ kind: line.kind, fromUser: line.from, toUser: line.to }) ? now : null,
      })),
    })
    const saved = await tx.handover.update({ where: { id: found.id }, data: { status: 'SCHEDULED' }, select: { status: true, updatedAt: true, effectiveAt: true } })
    const waiting = lines.filter((line) => line.to && !sameHands({ kind: line.kind, fromUser: line.from, toUser: line.to }))
    await notify(tx, { type: 'HANDOVER_ASSIGNED', refId: found.id, userIds: waiting.map((line) => line.to!.id), actorId: currentUser(request).id })
    await record(request, tx, year, 'HANDOVER_SCHEDULE', { lines: lines.length, withoutReceiver: lines.filter((line) => !line.to).length })
    return { year, ...saved }
  })
}

const KIND_LABEL = { ROLE: 'Người mới', TASK: 'Việc đang dở', ASSET: 'Đồ dùng chung' }

export async function exportHandover(request: FastifyRequest, context: ExportsContext) {
  const view = await getHandover(request)
  const rows = view.lines.map((line) => ({
    Phần: KIND_LABEL[line.kind],
    'Nội dung': line.title,
    'Người giao': line.from?.fullName ?? '',
    'Người nhận': line.to?.fullName ?? 'Chưa có người nhận',
    'Lời dặn': line.note ?? '',
    'Đã gỡ người cũ và đổi mật khẩu': line.kind === 'ASSET' ? (line.oldRemovedAt ? 'Rồi' : 'Chưa') : '',
    'Đã nhận lúc': line.acceptedAt ? formatVnDateTime(line.acceptedAt) : '',
  }))
  return createExport(request, { kind: 'year_report', filename: `bien-ban-ban-giao-${view.year}-${view.year + 1}.csv`, rows }, context)
}

// ─── NGƯỜI NHẬN ─────────────────────────────────────────────────────────────

/** Những phần đang chờ mình bấm "Đã nhận", cho thẻ ở Bảng tin. */
export async function myHandover(user: AuthUser) {
  const items = await db.handoverItem.findMany({
    where: { toUserId: user.id, acceptedAt: null, handover: { status: 'SCHEDULED' } },
    select: { id: true, kind: true, role: true, title: true, note: true, fromUser: { select: { fullName: true } }, handover: { select: { year: true, effectiveAt: true } } },
    orderBy: [{ handover: { year: 'asc' } }, { kind: 'asc' }, { id: 'asc' }],
  })
  if (!items[0]) return null
  return {
    year: items[0].handover.year,
    effectiveAt: items[0].handover.effectiveAt,
    items: items.map(({ fromUser, handover: _handover, ...item }) => ({ ...item, from: fromUser?.fullName ?? null })),
  }
}

export async function acceptItem(request: FastifyRequest, itemId: string, now = new Date()) {
  const user = currentUser(request)
  return db.$transaction(async (tx) => {
    const own = { id: itemId, toUserId: user.id, handover: { status: { not: 'DRAFT' as const } } }
    const item = await tx.handoverItem.findFirst({ where: own, select: { handoverId: true, kind: true, refType: true, refId: true } })
    if (!item) throw notFound('Tụi mình không tìm thấy phần bàn giao này. Có thể phần này vừa được chuyển cho bạn khác.')
    await tx.$queryRaw`SELECT id FROM handovers WHERE id = ${item.handoverId} FOR UPDATE`
    // Bấm lại lần nữa thì trả lời như lần đầu, không ghi thêm gì.
    const { count } = await tx.handoverItem.updateMany({ where: { ...own, acceptedAt: null }, data: { acceptedAt: now } })
    const handover = await tx.handover.findUniqueOrThrow({ where: { id: item.handoverId }, select: { year: true, effectiveAt: true } })
    if (count > 0) {
      if (item.kind === 'ASSET') {
        await tx.sharedAsset.updateMany({ where: { id: item.refId!, backupId: user.id }, data: { backupId: null } })
        await tx.sharedAsset.updateMany({ where: { id: item.refId! }, data: { holderId: user.id } })
      }
      if (item.refType === 'YEAR_PROGRAM') await tx.yearProgram.updateMany({ where: { id: item.refId!, ownerId: null }, data: { ownerId: user.id } })
      await audit(
        request,
        { action: AUDIT_ACTIONS.HANDOVER_ACCEPT, targetType: 'HANDOVER_ITEM', targetId: itemId, category: AuditCategory.SECURITY, result: AuditResult.SUCCESS, metadata: { year: handover.year, kind: item.kind, refType: item.refType } },
        tx,
      )
      await settleHandover(tx, item.handoverId, now)
    }
    return { id: itemId, kind: item.kind, effectiveAt: handover.effectiveAt, accepted: true }
  })
}
