import { z } from 'zod'

import { db } from '../../db/client.js'
import type { Prisma } from '../../db/generated/client.js'
import { schoolYearOf, schoolYearRange } from '../../lib/clubYear.js'
import { conflict, notFound } from '../../lib/errors.js'

export type Client = Prisma.TransactionClient | typeof db

const params = z.object({ startYear: z.string().regex(/^20\d{2}$/) })

/** `:startYear` trên URL; sai dạng thì như trang không có. */
export function yearParam(raw: unknown): number {
  const parsed = params.safeParse(raw)
  if (!parsed.success) throw notFound('Tụi mình không tìm thấy năm học này.')
  return Number(parsed.data.startYear)
}

/** "Năm nay" của CLB: năm mới chỉ bắt đầu khi Ban Chủ nhiệm sang năm, nên có thể chậm hơn lịch vài tháng. */
export async function currentYear(client: Client = db, now = new Date()) {
  const running = await client.clubYear.findFirst({ where: { status: 'RUNNING' }, select: { startYear: true } })
  return running?.startYear ?? schoolYearOf(now)
}

export const YEAR_LOCKED = 'Năm học này đã chốt nên bạn chỉ có thể xem lại. Ban Chủ nhiệm mở lại năm học rồi sửa nhé.'

/**
 * Gọi đầu mỗi transaction ghi vào một năm: tạo dòng năm nếu chưa có, giữ khóa dòng tới hết transaction, và chặn năm đã chốt.
 */
export async function lockYear(tx: Prisma.TransactionClient, year: number, now = new Date()) {
  const first = year === schoolYearOf(now) && (await tx.clubYear.count({ where: { status: 'RUNNING' } })) === 0
  await tx.clubYear.createMany({ data: { startYear: year, status: first ? 'RUNNING' : 'PLANNED' }, skipDuplicates: true })
  const [row] = await tx.$queryRaw<{ lockedAt: Date | null }[]>`SELECT "lockedAt" FROM club_years WHERE "startYear" = ${year} FOR UPDATE`
  if (!row) throw conflict()
  if (row.lockedAt) throw conflict(YEAR_LOCKED)
}

/**
 * Mỗi năm đã chốt (`true`) hay còn mở (`false`); năm chưa có trên Portal thì không nằm trong kết quả. Giữ khóa đọc tới hết
 * transaction để không ai chốt năm giữa chừng; khác `lockYear` ở chỗ không tạo dòng cho năm chưa có. Khóa theo thứ tự năm
 * tăng dần, cùng chiều với lúc sang năm.
 */
export async function yearLocks(tx: Prisma.TransactionClient, years: number[]) {
  const rows = await tx.$queryRaw<{ startYear: number; lockedAt: Date | null }[]>`
    SELECT "startYear", "lockedAt" FROM club_years WHERE "startYear" = ANY(${years}::int[]) ORDER BY "startYear" FOR SHARE`
  return new Map(rows.map((row) => [row.startYear, row.lockedAt !== null]))
}

/** Buổi của cả CLB tính là chương trình của năm: không tính họp nội bộ ban, buổi nháp, buổi đã hủy. */
export const clubEventWhere = {
  audience: { in: ['PUBLIC', 'CLUB'] },
  status: { in: ['PUBLISHED', 'ENDED', 'ARCHIVED'] },
  cancelReason: null,
} satisfies Prisma.EventWhereInput

/** Buổi CLB tổ chức thêm trong năm mà không nằm trong kế hoạch. */
export function outsideEventWhere(year: number) {
  const { from, to } = schoolYearRange(year)
  return { ...clubEventWhere, yearProgram: null, startAt: { gte: from, lt: to } } satisfies Prisma.EventWhereInput
}

export type YearState = 'LOCKED' | 'RUNNING' | 'OPEN' | 'EMPTY'

/** Các năm trong ô chọn, mới nhất trước: năm đã có dữ liệu, năm nay, năm kế tiếp và năm đang xem. */
export async function yearChoices(selected: number, current: number): Promise<{ year: number; state: YearState }[]> {
  const rows = await db.clubYear.findMany({
    select: { startYear: true, status: true, lockedAt: true, _count: { select: { programs: { where: { status: { not: 'CANCELLED' } } } } } },
  })
  const byYear = new Map(rows.map((row) => [row.startYear, row]))
  return [...new Set([...byYear.keys(), current, current + 1, selected])]
    .sort((a, b) => b - a)
    .map((year) => {
      const row = byYear.get(year)
      const state = row?.lockedAt ? 'LOCKED' : year === current ? 'RUNNING' : row?._count.programs ? 'OPEN' : 'EMPTY'
      return { year, state }
    })
}

/** Số người giữ chỗ và số người có mặt của từng buổi. */
export async function eventTurnout(client: Client, eventIds: string[]) {
  const rows = await client.eventRegistration.groupBy({
    by: ['eventId', 'attendanceStatus'],
    where: { eventId: { in: eventIds }, status: 'REGISTERED' },
    _count: { _all: true },
  })
  const turnout = new Map<string, { registered: number; present: number }>()
  for (const row of rows) {
    const entry = turnout.get(row.eventId) ?? { registered: 0, present: 0 }
    entry.registered += row._count._all
    if (row.attendanceStatus === 'PRESENT') entry.present += row._count._all
    turnout.set(row.eventId, entry)
  }
  return (eventId: string) => turnout.get(eventId) ?? { registered: 0, present: 0 }
}

const documentVersion = {
  where: { storedFile: { scanStatus: 'CLEAN' } },
  orderBy: { versionNumber: 'desc' },
  take: 1,
  select: { id: true },
} satisfies Prisma.Document$versionsArgs

export const documentSelect = { id: true, title: true, status: true, linkUrl: true, versions: documentVersion } satisfies Prisma.DocumentSelect

/** Tài liệu để mở hoặc tải; đã cất hoặc chưa có tệp sạch thì coi như chưa có. */
export function toDocument(document: Prisma.DocumentGetPayload<{ select: typeof documentSelect }> | null | undefined) {
  if (!document || document.status !== 'ACTIVE') return null
  const versionId = document.versions[0]?.id ?? null
  if (!versionId && !document.linkUrl) return null
  return { id: document.id, title: document.title, linkUrl: document.linkUrl, versionId }
}
