import { z } from 'zod'

import type { Prisma } from '../../db/generated/client.js'
import { schoolYearRange } from '../../lib/clubYear.js'
import { conflict, notFound } from '../../lib/errors.js'
import { type Client, clubEventWhere, currentYear, yearParam } from './clubYears.js'

// Học kỳ của năm học: kỳ 1 từ đầu năm, kỳ 2 và 3 từ ngày Ban Chủ nhiệm đặt. Số 0 là cả năm.

export type Term = 0 | 1 | 2 | 3
export type Semesters = { semester2StartsAt: Date | null; semester3StartsAt: Date | null }

export const semesterSelect = { startYear: true, semester2StartsAt: true, semester3StartsAt: true } satisfies Prisma.ClubYearSelect
export const NO_SEMESTERS: Semesters = { semester2StartsAt: null, semester3StartsAt: null }

const termSchema = z.string().regex(/^[0-3]$/)

export function termParam(raw: unknown): Term {
  const parsed = termSchema.safeParse((raw as { term?: unknown }).term)
  if (!parsed.success) throw notFound('Tụi mình không tìm thấy học kỳ này.')
  return Number(parsed.data) as Term
}

export const termLabel = (term: Term) => (term === 0 ? 'Cả năm' : `Học kỳ ${term}`)

/** Học kỳ chứa một thời điểm. */
export function termAt(at: Date, { semester2StartsAt, semester3StartsAt }: Semesters): 1 | 2 | 3 {
  if (semester3StartsAt && at >= semester3StartsAt) return 3
  return semester2StartsAt && at >= semester2StartsAt ? 2 : 1
}

/** Những học kỳ đã biết ngày bắt đầu. */
export const openTerms = ({ semester2StartsAt, semester3StartsAt }: Semesters): (1 | 2 | 3)[] => [1, ...(semester2StartsAt ? ([2] as const) : []), ...(semester3StartsAt ? ([3] as const) : [])]

/** Khoảng `[from, to)` của học kỳ; chưa đặt ngày bắt đầu thì là null. */
export function termRange(year: number, term: Term, { semester2StartsAt, semester3StartsAt }: Semesters) {
  const { from, to } = schoolYearRange(year)
  if (term === 0) return { from, to }
  const start = [from, semester2StartsAt, semester3StartsAt][term - 1]
  const end = [semester2StartsAt ?? semester3StartsAt, semester3StartsAt, null][term - 1]
  return start ? { from: start, to: end ?? to } : null
}

export function assertTermOpen(term: Term, semesters: Semesters) {
  if (term > 1 && !openTerms(semesters).includes(term as 2 | 3)) throw conflict(`Bạn đặt ngày bắt đầu học kỳ ${term} trước giúp tụi mình nhé.`)
}

/**
 * Buổi của CLB thuộc một học kỳ. Buổi gắn với kế hoạch thì theo năm của kế hoạch, nên có thể nằm ngoài năm học: khi đó tính
 * vào kỳ đầu hoặc kỳ cuối. Buổi đã hủy, buổi nội bộ của một ban không tính.
 */
export function termEventWhere(year: number, term: Term, semesters: Semesters) {
  const { from, to } = schoolYearRange(year)
  const range = termRange(year, term, semesters) ?? { from: to, to }
  return {
    ...clubEventWhere,
    AND: [
      { OR: [{ yearProgram: { year } }, { yearProgram: null, startAt: { gte: from, lt: to } }] },
      range.from > from ? { startAt: { gte: range.from } } : {},
      range.to < to ? { startAt: { lt: range.to } } : {},
    ],
  } satisfies Prisma.EventWhereInput
}

/** `:startYear` và `:term` để đọc; chữ `current` là năm đang chạy và học kỳ của hôm nay. */
export async function readPeriod(client: Client, raw: unknown, now = new Date()) {
  const { startYear, term } = raw as { startYear: string; term: string }
  const current = await currentYear(client)
  const year = startYear === 'current' ? current : yearParam(raw)
  const semesters = (await client.clubYear.findUnique({ where: { startYear: year }, select: semesterSelect })) ?? NO_SEMESTERS
  if (term !== 'current') return { year, current, term: termParam(raw), semesters }
  return { year, current, term: year === current ? termAt(now, semesters) : null, semesters }
}
