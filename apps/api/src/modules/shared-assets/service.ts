import type { FastifyRequest } from 'fastify'
import { z } from 'zod'

import { db } from '../../db/client.js'
import type { Prisma } from '../../db/generated/client.js'
import { conflict, notFound } from '../../lib/errors.js'
import { endOfVnDay, vnDay } from '../../lib/vnTime.js'
import { AUDIT_ACTIONS, audit, AuditCategory, AuditResult } from '../audit/service.js'
import { fieldError } from '../auth/password-policy.js'
import { ASSET_WARN_DAYS } from '../overview/tasks.js'

// Đồ và tài khoản chung của CLB: ai giữ, ai thay được, khi nào hết hạn. Không có chỗ nào để ghi mật khẩu.

const DAY = 24 * 3600 * 1000

const personSelect = { id: true, fullName: true, avatarUrl: true } satisfies Prisma.UserSelect
const assetSelect = {
  id: true,
  name: true,
  purpose: true,
  address: true,
  recovery: true,
  expiresAt: true,
  archivedAt: true,
  updatedAt: true,
  holder: { select: { ...personSelect, status: true } },
  backup: { select: { ...personSelect, status: true } },
} satisfies Prisma.SharedAssetSelect
type AssetRow = Prisma.SharedAssetGetPayload<{ select: typeof assetSelect }>

/** Người đã nghỉ hẳn thì coi như món đồ chưa có ai giữ. */
const personOf = (user: AssetRow['holder']) => (user && user.status !== 'INACTIVE' ? { id: user.id, fullName: user.fullName, avatarUrl: user.avatarUrl } : null)

function toAsset({ holder, backup, expiresAt, archivedAt, ...row }: AssetRow, now: Date) {
  const daysLeft = expiresAt && Math.round((Date.parse(vnDay(expiresAt)) - Date.parse(vnDay(now))) / DAY)
  return {
    ...row,
    archived: archivedAt !== null,
    holder: personOf(holder),
    backup: personOf(backup),
    expiresOn: expiresAt && vnDay(expiresAt),
    daysLeft,
    expiring: daysLeft !== null && daysLeft <= ASSET_WARN_DAYS,
  }
}

/** Những bạn chọn được làm người giữ: tài khoản đang dùng được và còn trong CLB. */
export const assetPeopleWhere = { status: 'ACTIVE', memberStatus: { in: ['ACTIVE', 'PAUSED'] } } satisfies Prisma.UserWhereInput

export async function listAssets() {
  const now = new Date()
  const [rows, people] = await Promise.all([
    db.sharedAsset.findMany({ where: { archivedAt: null }, select: assetSelect, orderBy: [{ createdAt: 'asc' }, { id: 'asc' }] }),
    db.user.findMany({ where: assetPeopleWhere, select: { ...personSelect, department: { select: { name: true } } }, orderBy: [{ fullName: 'asc' }, { id: 'asc' }] }),
  ])
  return { items: rows.map((row) => toAsset(row, now)), people: people.map(({ department, ...person }) => ({ ...person, department: department?.name ?? null })) }
}

const text = (max: number) => z.string().trim().max(max, `Phần này dài quá ${max} ký tự rồi, bạn rút gọn giúp nhé.`).nullish().transform((value) => (value === '' ? null : value))
const person = z.string().min(1).max(64).nullish()
const fields = z.strictObject({
  name: z.string({ error: 'Bạn đặt tên cho món đồ này nhé.' }).trim().min(1, 'Bạn đặt tên cho món đồ này nhé.').max(120, 'Tên này dài quá 120 ký tự rồi, bạn rút gọn giúp nhé.'),
  purpose: text(200),
  address: text(500),
  recovery: text(2000),
  holderId: person,
  backupId: person,
  expiresOn: z.iso.date('Ngày này chưa đúng, bạn chọn lại nhé.').nullish(),
})
const updateSchema = fields.partial().extend({ archived: z.boolean().optional(), updatedAt: z.iso.datetime() })
type Fields = z.infer<typeof fields>

const STALE = 'Có người vừa sửa món này. Bạn tải lại trang để xem bản mới nhé.'

type Changes = Omit<{ [K in keyof Fields]?: Exclude<Fields[K], undefined> }, 'expiresOn'> & { expiresAt?: Date | null }
/** Chỉ những ô có gửi lên. */
function toData({ expiresOn, ...input }: { [K in keyof Fields]?: Fields[K] | undefined }): Changes {
  const sent = Object.fromEntries(Object.entries(input).filter(([, value]) => value !== undefined)) as Changes
  return expiresOn === undefined ? sent : { ...sent, expiresAt: expiresOn ? endOfVnDay(expiresOn) : null }
}

/** Người mới được chọn phải còn trong CLB, và người dự phòng phải là một bạn khác. */
async function checkPeople(tx: Prisma.TransactionClient, input: { holderId?: string | null | undefined; backupId?: string | null | undefined }, current: { holderId: string | null; backupId: string | null }) {
  for (const field of ['holderId', 'backupId'] as const) {
    const id = input[field]
    if (id && id !== current[field] && (await tx.user.count({ where: { id, ...assetPeopleWhere } })) === 0) throw fieldError(field, 'Bạn này không còn trong CLB, bạn chọn người khác nhé.')
  }
  const holderId = input.holderId === undefined ? current.holderId : input.holderId
  const backupId = input.backupId === undefined ? current.backupId : input.backupId
  if (backupId && holderId === backupId) throw fieldError('backupId', 'Người dự phòng nên là một bạn khác, để khi cần vẫn có người thay.')
}

async function checkName(tx: Prisma.TransactionClient, name: string, exceptId?: string) {
  const found = await tx.sharedAsset.findFirst({ where: { name: { equals: name, mode: 'insensitive' }, ...(exceptId && { NOT: { id: exceptId } }) }, select: { id: true, archivedAt: true } })
  if (found && !found.archivedAt) throw conflict('Đồ chung này đã có trong danh sách rồi.', { field: 'name' })
  return found
}

/** Nhật ký chỉ ghi phần nào đã đổi, không chép địa chỉ hay cách lấy lại. */
const record = (request: FastifyRequest, tx: Prisma.TransactionClient, action: 'SHARED_ASSET_CREATE' | 'SHARED_ASSET_UPDATE' | 'SHARED_ASSET_ARCHIVE', id: string, changed: string[]) =>
  audit(request, { action: AUDIT_ACTIONS[action], targetType: 'SHARED_ASSET', targetId: id, category: AuditCategory.BUSINESS, result: AuditResult.SUCCESS, metadata: { changed } }, tx)

export async function createAsset(request: FastifyRequest) {
  const input = fields.parse(request.body)
  return db.$transaction(async (tx) => {
    await checkPeople(tx, input, { holderId: null, backupId: null })
    // Tên của món đã cất: đưa món cũ trở lại với thông tin mới, không tạo món thứ hai.
    const old = await checkName(tx, input.name)
    const data = { ...toData(input), name: input.name }
    const blank = { purpose: null, address: null, recovery: null, holderId: null, backupId: null, expiresAt: null, archivedAt: null }
    const row = old
      ? await tx.sharedAsset.update({ where: { id: old.id }, data: { ...blank, ...data }, select: assetSelect })
      : await tx.sharedAsset.create({ data, select: assetSelect })
    await record(request, tx, 'SHARED_ASSET_CREATE', row.id, Object.keys(input))
    return toAsset(row, new Date())
  })
}

export async function updateAsset(request: FastifyRequest, id: string) {
  const { updatedAt, archived, ...input } = updateSchema.parse(request.body)
  return db.$transaction(async (tx) => {
    const current = await tx.sharedAsset.findUnique({ where: { id }, select: { holderId: true, backupId: true, updatedAt: true } })
    if (!current) throw notFound('Tụi mình không tìm thấy món đồ này.')
    await checkPeople(tx, input, current)
    if (input.name) await checkName(tx, input.name, id)
    const { count } = await tx.sharedAsset.updateMany({
      where: { id, updatedAt: new Date(updatedAt) },
      data: { ...toData(input), ...(archived !== undefined && { archivedAt: archived ? new Date() : null }) },
    })
    if (count === 0) throw conflict(STALE)
    await record(request, tx, archived ? 'SHARED_ASSET_ARCHIVE' : 'SHARED_ASSET_UPDATE', id, [...Object.keys(input), ...(archived !== undefined ? ['archived'] : [])])
    return toAsset(await tx.sharedAsset.findUniqueOrThrow({ where: { id }, select: assetSelect }), new Date())
  })
}
