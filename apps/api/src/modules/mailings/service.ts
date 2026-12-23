import type { FastifyRequest } from 'fastify'
import { z } from 'zod'

import { db } from '../../db/client.js'
import { Prisma } from '../../db/generated/client.js'
import { conflict, notFound } from '../../lib/errors.js'
import { pageArgs, pageQuery, toPage } from '../../lib/pagination.js'
import { AUDIT_ACTIONS, audit, AuditCategory, AuditResult } from '../audit/service.js'
import { currentUser } from '../auth/rbac.js'
import { enqueueEmail, enqueueEmails } from '../email/service.js'
import { audienceSchema, describeAudience, findRecipients } from './audience.js'
import { NAME_TOKEN } from './render.js'

// Thư Ban Chủ nhiệm tự soạn (NTF-08). Nháp sửa thoải mái; đã gửi thì đứng yên để còn biết đã nói gì với ai.

/** Hộp thư thường gửi được chừng 500 thư một ngày. */
export const MAX_RECIPIENTS = 500

const text = (label: string, max: number) =>
  z
    .string()
    .trim()
    .min(1, `${label} còn trống.`)
    .max(max, `${label} dài tối đa ${max} ký tự.`)
    .refine((value) => !/[{}]/.test(value.replaceAll(NAME_TOKEN, '')), `Chỉ có mục ${NAME_TOKEN} tự điền được, bạn bỏ dấu ngoặc nhọn ở chỗ khác giúp nhé.`)
const draftSchema = z.strictObject({
  subject: text('Tiêu đề', 150).refine((value) => !/[\r\n]/.test(value), 'Tiêu đề chỉ có một dòng.'),
  body: text('Nội dung', 10_000),
  audience: audienceSchema,
})
const stamp = z.coerce.date()
const idSchema = z.object({ id: z.string().min(1).max(64) })
const STALE = 'Thư này vừa được sửa ở chỗ khác. Bạn tải lại trang để xem bản mới nhé.'

const select = {
  id: true, subject: true, body: true, audience: true, status: true, audienceLabel: true, recipientCount: true, sentAt: true, updatedAt: true,
  createdBy: { select: { fullName: true } },
  sentBy: { select: { fullName: true } },
} satisfies Prisma.MailingSelect
type Row = Prisma.MailingGetPayload<{ select: typeof select }>

/** Số thư theo tình trạng của từng lần gửi. */
async function progressOf(ids: string[]) {
  const rows = ids.length === 0 ? [] : await db.notificationDelivery.groupBy({ by: ['refId', 'status'], where: { refType: 'MAILING', type: 'MAILING', refId: { in: ids } }, _count: true })
  return (id: string) => {
    const count = (...status: string[]) => rows.filter((row) => row.refId === id && status.includes(row.status)).reduce((sum, row) => sum + row._count, 0)
    return { sent: count('SENT'), failed: count('FAILED'), waiting: count('PENDING', 'SENDING', 'RETRY') }
  }
}

async function toItem(row: Row, progress: Awaited<ReturnType<typeof progressOf>>) {
  const audience = audienceSchema.safeParse(row.audience).data ?? null
  const label = row.audienceLabel ?? (audience && (await describeAudience(audience))?.label) ?? null
  return { ...row, audience, audienceLabel: label, progress: row.status === 'SENT' ? progress(row.id) : null }
}

export async function listMailings(rawQuery: unknown) {
  const query = pageQuery.parse(rawQuery)
  const where = { status: { in: ['DRAFT', 'SENT'] } } satisfies Prisma.MailingWhereInput
  // Nháp đứng trước vì còn việc phải làm.
  const [rows, total] = await db.$transaction([
    db.mailing.findMany({ where, select, orderBy: [{ status: 'asc' }, { updatedAt: 'desc' }, { id: 'asc' }], ...pageArgs(query) }),
    db.mailing.count({ where }),
  ])
  const progress = await progressOf(rows.map((row) => row.id))
  return toPage(await Promise.all(rows.map((row) => toItem(row, progress))), total, query)
}

export async function getMailing(rawParams: unknown) {
  const { id } = idSchema.parse(rawParams)
  const row = await db.mailing.findFirst({ where: { id, status: { in: ['DRAFT', 'SENT'] } }, select })
  if (!row) throw notFound('Tụi mình không tìm thấy thư này.')
  return toItem(row, await progressOf([id]))
}

/** Ai sẽ nhận, để người soạn nhìn lại trước khi gửi. */
export async function previewAudience(rawBody: unknown) {
  const { audience } = z.strictObject({ audience: audienceSchema }).parse(rawBody)
  const items = await findRecipients(audience)
  return { count: items.length, items: items.slice(0, MAX_RECIPIENTS) }
}

const values = ({ subject, body, audience }: z.infer<typeof draftSchema>) => ({ subject, body, audience: audience as Prisma.InputJsonValue })

export async function createMailing(request: FastifyRequest, rawBody: unknown) {
  return db.mailing.create({ data: { ...values(draftSchema.parse(rawBody)), createdById: currentUser(request).id }, select: { id: true, updatedAt: true } })
}

export async function updateMailing(rawParams: unknown, rawBody: unknown) {
  const { id } = idSchema.parse(rawParams)
  const { updatedAt, ...draft } = draftSchema.extend({ updatedAt: stamp }).parse(rawBody)
  const { count } = await db.mailing.updateMany({ where: { id, status: 'DRAFT', updatedAt }, data: values(draft) })
  if (count === 0) throw await staleOrMissing(id)
  return db.mailing.findUniqueOrThrow({ where: { id }, select: { id: true, updatedAt: true } })
}

async function staleOrMissing(id: string) {
  const row = await db.mailing.findUnique({ where: { id }, select: { status: true } })
  if (!row || row.status === 'ARCHIVED') return notFound('Tụi mình không tìm thấy thư này.')
  return conflict(row.status === 'SENT' ? 'Thư này đã được gửi rồi nên không sửa được nữa.' : STALE)
}

/** Bỏ bản nháp. Thư đã gửi thì giữ lại. */
export async function archiveMailing(rawParams: unknown) {
  const { id } = idSchema.parse(rawParams)
  const { count } = await db.mailing.updateMany({ where: { id, status: 'DRAFT' }, data: { status: 'ARCHIVED' } })
  if (count === 0) throw await staleOrMissing(id)
}

export async function testMailing(request: FastifyRequest, rawParams: unknown) {
  const { id } = idSchema.parse(rawParams)
  const [mailing, user] = await Promise.all([
    db.mailing.findFirst({ where: { id, status: 'DRAFT' }, select: { id: true } }),
    db.user.findUniqueOrThrow({ where: { id: currentUser(request).id }, select: { email: true } }),
  ])
  if (!mailing) throw await staleOrMissing(id)
  return enqueueEmail(db, { type: 'MAILING_TEST', to: user.email, refType: 'MAILING', refId: id })
}

/**
 * Gửi đi: khóa nội dung rồi xếp mỗi người một thư trong cùng transaction, nên bấm hai lần cũng chỉ gửi một lượt.
 * `expected` là số người mà người gửi vừa xác nhận; danh sách đã khác thì dừng để họ nhìn lại.
 */
export async function sendMailing(request: FastifyRequest, rawParams: unknown, rawBody: unknown, now = new Date()) {
  const { id } = idSchema.parse(rawParams)
  const { updatedAt, expected } = z.strictObject({ updatedAt: stamp, expected: z.number().int().min(1) }).parse(rawBody)
  const mailing = await db.mailing.findFirst({ where: { id, status: 'DRAFT', updatedAt }, select: { audience: true } })
  if (!mailing) throw await staleOrMissing(id)
  const audience = audienceSchema.parse(mailing.audience)
  const [people, about] = await Promise.all([findRecipients(audience), describeAudience(audience)])
  if (people.length === 0 || !about) throw conflict('Nhóm này hiện chưa có ai để gửi, bạn chọn nhóm khác nhé.')
  if (people.length > MAX_RECIPIENTS) throw conflict(`Nhóm này có ${people.length} người. Mỗi lần gửi tối đa ${MAX_RECIPIENTS} người, bạn chia nhỏ ra giúp nhé.`)
  if (people.length !== expected) throw conflict(`Danh sách vừa thay đổi, giờ có ${people.length} người. Bạn xem lại rồi gửi nhé.`, { reason: 'audience_changed' })

  await db.$transaction(
    async (tx) => {
      const { count } = await tx.mailing.updateMany({
        where: { id, status: 'DRAFT', updatedAt },
        data: { status: 'SENT', sentAt: now, sentById: currentUser(request).id, audienceLabel: about.label, recipientCount: people.length },
      })
      if (count === 0) throw conflict(STALE)
      await enqueueEmails(tx, people.map(({ email }) => ({ type: 'MAILING' as const, to: email, refType: 'MAILING', refId: id })))
      await audit(
        request,
        { action: AUDIT_ACTIONS.MAILING_SEND, targetType: 'MAILING', targetId: id, category: AuditCategory.BUSINESS, result: AuditResult.SUCCESS, metadata: { audience: audience.kind, recipientCount: people.length } },
        tx,
      )
    },
    { timeout: 30_000 },
  )
  return { sent: people.length }
}
