import type { FastifyReply, FastifyRequest } from 'fastify'
import { z } from 'zod'

import { db } from '../../db/client.js'
import type { LedgerKind, Prisma } from '../../db/generated/client.js'
import { schoolYearOf, schoolYearRange } from '../../lib/clubYear.js'
import { conflict, notFound } from '../../lib/errors.js'
import { formatVnd } from '../../lib/money.js'
import { pageArgs, pageQuery, toPage } from '../../lib/pagination.js'
import { startOfVnDay, vnDay } from '../../lib/vnTime.js'
import { AUDIT_ACTIONS, audit, AuditCategory, AuditResult } from '../audit/service.js'
import { fieldError } from '../auth/password-policy.js'
import { currentUser } from '../auth/rbac.js'
import { createExport, type ExportsContext } from '../exports/service.js'
import { sendStoredFile } from '../files/service.js'
import { YEAR_LOCKED, yearLocks } from '../years/clubYears.js'

// Sổ thu chi của CLB. Khoản đã bỏ vẫn còn dòng nhưng không hiện và không tính vào tổng nào.

const MAX_AMOUNT = 1_000_000_000
const MAX_ROWS = 5000
/** Tiền của một buổi có thể chi trước hoặc sau khi sang năm học mới. */
const EVENT_MARGIN = 90 * 24 * 3600 * 1000

const yearField = z.coerce.number().int().min(2000).max(2100).optional().transform((year) => year ?? schoolYearOf(new Date()))
const ACTIVE = { archivedAt: null } satisfies Prisma.LedgerEntryWhereInput
const inYear = (year: number) => {
  const { from, to } = schoolYearRange(year)
  return { ...ACTIVE, occurredOn: { gte: from, lt: to } } satisfies Prisma.LedgerEntryWhereInput
}

const entrySelect = {
  id: true,
  kind: true,
  amount: true,
  title: true,
  occurredOn: true,
  receiptId: true,
  archivedAt: true,
  updatedAt: true,
  event: { select: { id: true, title: true } },
  createdBy: { select: { fullName: true } },
} satisfies Prisma.LedgerEntrySelect
type EntryRow = Prisma.LedgerEntryGetPayload<{ select: typeof entrySelect }>

const toEntry = ({ id, kind, amount, title, event, updatedAt, occurredOn, receiptId, archivedAt, createdBy }: EntryRow) => ({
  id,
  kind,
  amount,
  title,
  event,
  updatedAt,
  date: vnDay(occurredOn),
  hasReceipt: receiptId !== null,
  archived: archivedAt !== null,
  createdBy: createdBy.fullName,
})

const NEWEST = [{ occurredOn: 'desc' }, { createdAt: 'desc' }, { id: 'desc' }] satisfies Prisma.LedgerEntryOrderByWithRelationInput[]

// ─── Đọc ────────────────────────────────────────────────────────────────────

/** Đang có = phần còn lại của mọi năm trước + thu trong năm - chi trong năm. `count` là số khoản trong năm. */
async function totalsOf(year: number) {
  const { from, to } = schoolYearRange(year)
  const [row] = await db.$queryRaw<{ carried: number; income: number; expense: number; count: number }[]>`
    SELECT
      COALESCE(SUM(CASE kind WHEN 'INCOME' THEN amount ELSE -amount END) FILTER (WHERE "occurredOn" < ${from}::timestamptz AT TIME ZONE 'UTC'), 0)::float8 AS carried,
      COALESCE(SUM(amount) FILTER (WHERE kind = 'INCOME' AND "occurredOn" >= ${from}::timestamptz AT TIME ZONE 'UTC'), 0)::float8 AS income,
      COALESCE(SUM(amount) FILTER (WHERE kind = 'EXPENSE' AND "occurredOn" >= ${from}::timestamptz AT TIME ZONE 'UTC'), 0)::float8 AS expense,
      COUNT(*) FILTER (WHERE "occurredOn" >= ${from}::timestamptz AT TIME ZONE 'UTC')::int AS count
    FROM ledger_entries
    WHERE "archivedAt" IS NULL AND "occurredOn" < ${to}::timestamptz AT TIME ZONE 'UTC'`
  const { carried, income, expense, count } = row!
  return { count, summary: { carried, income, expense, balance: carried + income - expense } }
}

const expensesOf = (eventId: string) => ({ ...ACTIVE, eventId, kind: 'EXPENSE' }) satisfies Prisma.LedgerEntryWhereInput

/** Quyết toán của buổi gần nhất có khoản chi trong năm: buổi vừa qua trước, chưa có thì buổi sắp tới. */
async function latestSettlement(year: number) {
  const now = new Date()
  const paid = { ledgerEntries: { some: { ...inYear(year), kind: 'EXPENSE' } } } satisfies Prisma.EventWhereInput
  const select = { id: true, title: true, budget: true } satisfies Prisma.EventSelect
  const event =
    (await db.event.findFirst({ where: { ...paid, startAt: { lte: now } }, orderBy: [{ startAt: 'desc' }, { id: 'desc' }], select })) ??
    (await db.event.findFirst({ where: { ...paid, startAt: { gt: now } }, orderBy: [{ startAt: 'asc' }, { id: 'asc' }], select }))
  if (!event) return null
  const { _sum, _count } = await db.ledgerEntry.aggregate({ where: expensesOf(event.id), _sum: { amount: true }, _count: { _all: true, receiptId: true } })
  return { ...event, spent: _sum.amount ?? 0, missing: _count._all - _count.receiptId }
}

const listQuery = pageQuery.extend({ year: yearField })

export async function getLedger(rawQuery: unknown) {
  const { year, ...page } = listQuery.parse(rawQuery)
  const [items, { count, summary }, settlement, clubYear] = await Promise.all([
    db.ledgerEntry.findMany({ where: inYear(year), orderBy: NEWEST, ...pageArgs(page), select: entrySelect }),
    totalsOf(year),
    latestSettlement(year),
    db.clubYear.findUnique({ where: { startYear: year }, select: { lockedAt: true } }),
  ])
  return { year, locked: !!clubYear?.lockedAt, ...toPage(items.map(toEntry), count, page), summary, settlement }
}

/** Các buổi để chọn ở ô "Sự kiện liên quan". */
export async function getLedgerOptions(rawQuery: unknown) {
  const { from, to } = schoolYearRange(z.object({ year: yearField }).parse(rawQuery).year)
  const events = await db.event.findMany({
    where: { startAt: { gte: new Date(from.getTime() - EVENT_MARGIN), lt: new Date(to.getTime() + EVENT_MARGIN) } },
    orderBy: [{ startAt: 'desc' }, { id: 'desc' }],
    take: 200,
    select: { id: true, title: true, startAt: true },
  })
  return { events }
}

/** Ảnh hóa đơn chỉ mở được qua khoản của nó; khoản đã bỏ thì không mở được nữa. */
export async function sendReceipt(context: ExportsContext, reply: FastifyReply, id: string) {
  const entry = await db.ledgerEntry.findFirst({ where: { id, ...ACTIVE }, select: { receiptId: true } })
  if (!entry?.receiptId) throw notFound('Khoản này chưa có ảnh hóa đơn.')
  return sendStoredFile(context, reply, { id: entry.receiptId, purpose: 'RECEIPT' }, 'private, no-store')
}

// ─── Ghi ────────────────────────────────────────────────────────────────────

const fields = z.strictObject({
  kind: z.enum(['INCOME', 'EXPENSE']),
  amount: z
    .number({ error: 'Bạn ghi số tiền giúp tụi mình nhé.' })
    .int('Số tiền là số nguyên đồng bạn nhé.')
    .min(1, 'Số tiền cần lớn hơn 0 bạn nhé.')
    .max(MAX_AMOUNT, 'Mỗi khoản tối đa 1 tỷ đồng, bạn xem lại giúp nhé.'),
  title: z.string({ error: 'Bạn đặt tên cho khoản này nhé.' }).overwrite((value) => value.replace(/\s+/g, ' ')).trim().min(1, 'Bạn đặt tên cho khoản này nhé.').max(120, 'Tên này dài quá 120 ký tự rồi, bạn rút gọn giúp nhé.'),
  date: z.iso
    .date('Bạn chọn ngày giúp tụi mình nhé.')
    .refine((date) => date <= vnDay(new Date()), 'Ngày này chưa tới, bạn xem lại giúp nhé.')
    .refine((date) => date >= '2000-01-01', 'Ngày này xa quá, bạn xem lại năm giúp nhé.'),
  eventId: z.string().min(1).max(64).nullish(),
  /** không gửi là giữ ảnh đang có, null là gỡ ảnh */
  receiptId: z.string().min(1).max(64).nullish(),
})
const updateSchema = fields.partial().extend({ archived: z.boolean().optional(), updatedAt: z.iso.datetime() })

const STALE = 'Có người vừa sửa khoản này. Bạn tải lại trang để xem bản mới nhé.'

async function checkLinks(tx: Prisma.TransactionClient, userId: string, input: { eventId?: string | null | undefined; receiptId?: string | null | undefined }, current: { eventId: string | null; receiptId: string | null }) {
  if (input.eventId && input.eventId !== current.eventId && (await tx.event.count({ where: { id: input.eventId } })) === 0) {
    throw fieldError('eventId', 'Tụi mình không tìm thấy buổi này. Bạn chọn buổi khác nhé.')
  }
  if (!input.receiptId || input.receiptId === current.receiptId) return
  // Chỉ nhận ảnh do chính người ghi tải lên và chưa gắn vào khoản nào.
  const file = await tx.storedFile.findFirst({ where: { id: input.receiptId, purpose: 'RECEIPT', uploadedById: userId, ledgerEntry: null }, select: { scanStatus: true } })
  if (!file) throw fieldError('receiptId', 'Tụi mình không tìm thấy ảnh này. Bạn tải lại giúp nhé.')
  if (file.scanStatus !== 'CLEAN') throw fieldError('receiptId', 'Ảnh đang được kiểm tra, bạn đợi một phút rồi lưu lại nhé.')
}

type Action = 'LEDGER_CREATE' | 'LEDGER_UPDATE' | 'LEDGER_ARCHIVE' | 'LEDGER_RESTORE'
const record = (request: FastifyRequest, tx: Prisma.TransactionClient, action: Action, targetId: string, metadata: Record<string, unknown>) =>
  audit(request, { action: AUDIT_ACTIONS[action], targetType: 'LEDGER_ENTRY', targetId, category: AuditCategory.BUSINESS, result: AuditResult.SUCCESS, metadata }, tx)

type Values = { kind: LedgerKind; amount: number; title: string; date: string; eventId: string | null; receiptId: string | null }
/** Một khoản như người đọc nhật ký cần thấy; mã ảnh để tìm lại được chứng từ đã thay. */
const logged = ({ kind, amount, ...values }: Values, event: string | null | undefined) => ({ ...values, kind: kind === 'INCOME' ? 'Thu' : 'Chi', amount: formatVnd(amount), event: event ?? null })

/** Năm đã chốt chỉ để xem: không thêm, sửa, bỏ khoản của năm đó, cũng không chuyển khoản vào hay ra. */
async function assertYearsOpen(tx: Prisma.TransactionClient, date: string, current?: string) {
  const yearOf = (day: string) => schoolYearOf(startOfVnDay(day))
  const year = yearOf(date)
  const locks = await yearLocks(tx, [...new Set([year, yearOf(current ?? date)])])
  if (current && locks.get(yearOf(current))) throw conflict(YEAR_LOCKED)
  if (locks.get(year)) throw conflict(YEAR_LOCKED, { field: 'date' })
  // Gõ nhầm năm: ô chọn năm không có năm đó, nên nhận vào là không ai mở lại được khoản này để sửa.
  if (date !== current && !locks.has(year) && year !== schoolYearOf(new Date())) {
    throw fieldError('date', `Portal chưa có năm học ${year}-${year + 1}. Bạn xem lại ngày giúp nhé.`)
  }
}

export async function createEntry(request: FastifyRequest) {
  const { id: createdById } = currentUser(request)
  const { date, eventId = null, receiptId = null, ...input } = fields.parse(request.body)
  return db.$transaction(async (tx) => {
    await assertYearsOpen(tx, date)
    await checkLinks(tx, createdById, { eventId, receiptId }, { eventId: null, receiptId: null })
    const row = await tx.ledgerEntry.create({ data: { ...input, eventId, receiptId, occurredOn: startOfVnDay(date), createdById }, select: entrySelect })
    await record(request, tx, 'LEDGER_CREATE', row.id, logged({ ...input, date, eventId, receiptId }, row.event?.title))
    return toEntry(row)
  })
}

/** Sửa, bỏ, hoặc lấy lại một khoản. */
export async function updateEntry(request: FastifyRequest, id: string) {
  const user = currentUser(request)
  const { updatedAt, archived, ...input } = updateSchema.parse(request.body)
  return db.$transaction(async (tx) => {
    const current = await tx.ledgerEntry.findUnique({ where: { id }, select: { ...entrySelect, eventId: true } })
    if (!current) throw notFound('Tụi mình không tìm thấy khoản này.')
    const old: Values = { kind: current.kind, amount: current.amount, title: current.title, date: vnDay(current.occurredOn), eventId: current.eventId, receiptId: current.receiptId }
    const next = { ...old, ...Object.fromEntries(Object.entries(input).filter(([, value]) => value !== undefined)) } as Values
    await assertYearsOpen(tx, next.date, old.date)
    if (current.updatedAt.getTime() !== Date.parse(updatedAt)) throw conflict(STALE)
    if (current.archivedAt ? archived !== false : archived === false) throw conflict(current.archivedAt ? 'Khoản này đã được bỏ khỏi sổ rồi.' : 'Khoản này vẫn đang ở trong sổ.')

    // Web gửi đủ các ô của form, nên phải so từng ô mới biết ô nào thật sự đổi.
    const changed = (Object.keys(old) as (keyof Values)[]).filter((key) => old[key] !== next[key])
    if (changed.length === 0 && archived === undefined) return toEntry(current)
    await checkLinks(tx, user.id, next, current)
    const { date, ...values } = next
    const { count } = await tx.ledgerEntry.updateMany({
      where: { id, updatedAt: current.updatedAt },
      data: { ...values, occurredOn: startOfVnDay(date), ...(archived !== undefined && { archivedAt: archived ? new Date() : null }) } satisfies Prisma.LedgerEntryUncheckedUpdateManyInput,
    })
    if (count === 0) throw conflict(STALE)
    const row = await tx.ledgerEntry.findUniqueOrThrow({ where: { id }, select: entrySelect })
    const shown: string[] = [...changed, ...(changed.includes('eventId') ? ['event'] : [])]
    const pick = (values: object) => Object.fromEntries(Object.entries(values).filter(([key]) => shown.includes(key)))
    const action = archived === undefined ? 'LEDGER_UPDATE' : archived ? 'LEDGER_ARCHIVE' : 'LEDGER_RESTORE'
    await record(request, tx, action, id, { changed, ...(changed.length > 0 && { before: pick(logged(old, current.event?.title)), after: pick(logged(next, row.event?.title)) }) })
    return toEntry(row)
  })
}

// ─── Tải về ─────────────────────────────────────────────────────────────────

const viDate = (value: Date) => vnDay(value).split('-').reverse().join('/')
const proof = (row: { kind: string; receiptId: string | null }) => (row.receiptId ? 'Có ảnh' : row.kind === 'EXPENSE' ? 'Thiếu ảnh' : 'Không cần')
const OLDEST = [{ occurredOn: 'asc' }, { createdAt: 'asc' }, { id: 'asc' }] satisfies Prisma.LedgerEntryOrderByWithRelationInput[]

/** Cả năm học, từ khoản đầu năm, dòng cuối là tổng. */
export async function exportLedger(request: FastifyRequest, context: ExportsContext) {
  const { year } = z.object({ year: yearField }).parse(request.body ?? {})
  const [rows, { summary }] = await Promise.all([
    db.ledgerEntry.findMany({ where: inYear(year), orderBy: OLDEST, take: MAX_ROWS, select: entrySelect }),
    totalsOf(year),
  ])
  if (rows.length === 0) throw conflict('Năm học này chưa có khoản nào để tải.')
  const { carried, income, expense, balance } = summary
  const line = (date: string, title: string, thu: number | '', chi: number | '', rest: { event?: string; proof?: string; by?: string } = {}) => ({
    Ngày: date,
    'Khoản mục': title,
    'Sự kiện': rest.event ?? '',
    'Chứng từ': rest.proof ?? '',
    'Người ghi': rest.by ?? '',
    'Thu (đồng)': thu,
    'Chi (đồng)': chi,
  })
  return createExport(
    request,
    {
      kind: 'ledger',
      filename: `apc-thu-chi-${year}-${year + 1}.csv`,
      rows: [
        ...(carried === 0 ? [] : [line('', 'Năm trước chuyển sang', carried, '')]),
        ...rows.map((row) =>
          line(viDate(row.occurredOn), row.title, row.kind === 'INCOME' ? row.amount : '', row.kind === 'EXPENSE' ? row.amount : '', {
            event: row.event?.title ?? '',
            proof: proof(row),
            by: row.createdBy.fullName,
          }),
        ),
        line('', 'Tổng cộng', carried + income, expense),
        line('', 'Đang có', balance, ''),
      ],
    },
    context,
  )
}

/** Bảng quyết toán một buổi: các khoản chi, tổng, so với dự trù. */
export async function exportSettlement(request: FastifyRequest, eventId: string, context: ExportsContext) {
  const event = await db.event.findUnique({ where: { id: eventId }, select: { title: true, slug: true, budget: true } })
  if (!event) throw notFound('Tụi mình không tìm thấy buổi này.')
  const [rows, { _sum }] = await Promise.all([
    db.ledgerEntry.findMany({ where: expensesOf(eventId), orderBy: OLDEST, take: MAX_ROWS, select: entrySelect }),
    db.ledgerEntry.aggregate({ where: expensesOf(eventId), _sum: { amount: true } }),
  ])
  if (rows.length === 0) throw conflict('Buổi này chưa có khoản chi nào để quyết toán.')
  const spent = _sum.amount ?? 0
  const line = (date: string, title: string, amount: number, chungTu = '', by = '') => ({ Ngày: date, 'Khoản mục': title, 'Số tiền (đồng)': amount, 'Chứng từ': chungTu, 'Người ghi': by })
  return createExport(
    request,
    {
      kind: 'ledger',
      filename: `apc-quyet-toan-${event.slug}.csv`,
      rows: [
        ...rows.map((row) => line(viDate(row.occurredOn), row.title, row.amount, proof(row), row.createdBy.fullName)),
        line('', `Tổng chi buổi ${event.title}`, spent),
        ...(event.budget === null ? [] : [line('', 'Dự trù', event.budget), line('', spent > event.budget ? 'Vượt dự trù' : 'Còn lại so với dự trù', Math.abs(event.budget - spent))]),
      ],
    },
    context,
  )
}
