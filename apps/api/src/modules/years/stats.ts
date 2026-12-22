import type { Prisma } from '../../db/generated/client.js'
import { schoolYearOf, schoolYearRange } from '../../lib/clubYear.js'
import { type Client, clubEventWhere, eventTurnout } from './clubYears.js'

// Số tổng của từng năm. `manualStats`, `finalStats` của ClubYear dùng đúng các khóa này; giá trị là số, hoặc chữ như "hơn 500".
export const STAT_KEYS = ['members', 'applications', 'accepted', 'programs', 'visits', 'fanpagePosts', 'fanpageFollowers'] as const
export type StatKey = (typeof STAT_KEYS)[number]
type Value = number | string | null
export type YearStats = Record<StatKey, Value>

export const statsYearSelect = {
  startYear: true,
  status: true,
  lockedAt: true,
  manualStats: true,
  finalStats: true,
  _count: { select: { members: true } },
  reports: { select: { term: true, fanpagePosts: true, fanpageFollowers: true }, orderBy: { term: 'asc' } },
} satisfies Prisma.ClubYearSelect

type StatsYear = Prisma.ClubYearGetPayload<{ select: typeof statsYearSelect }>

function saved(json: unknown): Partial<YearStats> {
  if (typeof json !== 'object' || json === null) return {}
  return Object.fromEntries(
    STAT_KEYS.flatMap((key) => {
      const raw = (json as Record<string, unknown>)[key]
      // Số gõ tay lưu dạng chữ: "17" vẫn là số, "hơn 500" giữ nguyên.
      const value = typeof raw === 'string' && /^\s*\d+\s*$/.test(raw) ? Number(raw) : raw
      return typeof value === 'number' || (typeof value === 'string' && value.trim() !== '') ? [[key, value]] : []
    }),
  )
}

/** Báo cáo cả năm (kỳ 0) thắng; chưa có thì cộng bài và lấy số theo dõi mới nhất của các kỳ. */
function fanpage(reports: StatsYear['reports']) {
  const whole = reports.find((report) => report.term === 0)
  const terms = reports.filter((report) => report.term > 0)
  const posts = terms.flatMap((report) => report.fanpagePosts ?? [])
  return {
    fanpagePosts: whole?.fanpagePosts ?? (posts.length > 0 ? posts.reduce((sum, count) => sum + count, 0) : null),
    fanpageFollowers: whole?.fanpageFollowers ?? terms.flatMap((report) => report.fanpageFollowers ?? []).at(-1) ?? null,
  }
}

/** Số đếm được từ dữ liệu; không có gì để đếm thì là null, không phải 0. */
async function countYears(client: Client, years: StatsYear[]) {
  const starts = years.map((year) => year.startYear)
  const from = schoolYearRange(Math.min(...starts)).from
  const to = schoolYearRange(Math.max(...starts)).to
  const [activeMembers, programs, events, rounds] = await Promise.all([
    client.user.count({ where: { memberStatus: 'ACTIVE', status: { not: 'INACTIVE' } } }),
    client.yearProgram.findMany({ where: { year: { in: starts }, kind: 'PROGRAM', status: { not: 'CANCELLED' } }, select: { year: true, inPlan: true } }),
    client.event.findMany({
      where: { status: { in: ['PUBLISHED', 'ENDED', 'ARCHIVED'] }, cancelReason: null, OR: [{ yearProgram: { year: { in: starts } } }, { startAt: { gte: from, lt: to } }] },
      select: { id: true, startAt: true, audience: true, status: true, attendanceFinalizedAt: true, yearProgram: { select: { year: true } } },
    }),
    client.recruitmentRound.findMany({
      where: { status: { not: 'DRAFT' }, OR: [{ clubYear: { in: starts } }, { clubYear: null, opensAt: { gte: from, lt: to } }] },
      select: { id: true, clubYear: true, opensAt: true },
    }),
  ])
  const [turnout, applications] = await Promise.all([
    eventTurnout(client, events.flatMap((event) => (event.attendanceFinalizedAt ? [event.id] : []))),
    client.membershipApplication.groupBy({
      by: ['recruitmentRoundId', 'status'],
      where: { recruitmentRoundId: { in: rounds.map((round) => round.id) }, status: { not: 'WITHDRAWN' } },
      _count: { _all: true },
    }),
  ])

  // Buổi gắn với kế hoạch thì theo năm của kế hoạch.
  const eventYear = new Map(events.map((event) => [event.id, event.yearProgram?.year ?? schoolYearOf(event.startAt)]))
  const roundYear = new Map(rounds.map((round) => [round.id, round.clubYear ?? schoolYearOf(round.opensAt)]))
  const audiences: readonly string[] = clubEventWhere.audience.in
  const sum = (rows: { _count: { _all: number } }[]) => rows.reduce((total, row) => total + row._count._all, 0)

  return new Map(
    years.map((year) => {
      const own = programs.filter((program) => program.year === year.startYear)
      const held = events.filter((event) => eventYear.get(event.id) === year.startYear)
      const closed = year.status === 'CLOSED'
      const outside = held.filter((event) => !event.yearProgram && event.status !== 'PUBLISHED' && audiences.includes(event.audience))
      const received = applications.filter((row) => roundYear.get(row.recruitmentRoundId) === year.startYear)
      const visits = held.reduce((total, event) => total + (event.attendanceFinalizedAt ? turnout(event.id).present : 0), 0)
      const live: YearStats & { pending: number } = {
        members: year.status === 'RUNNING' ? activeMembers : year._count.members || null,
        applications: sum(received) || null,
        accepted: received.length > 0 ? sum(received.filter((row) => row.status === 'ACCEPTED')) : null,
        // Năm đang mở thì đếm việc đề ra, năm đã khép thì đếm mọi chương trình đã có.
        programs: (closed ? own.length + outside.length : own.filter((program) => program.inPlan).length) || null,
        visits: visits || null,
        ...fanpage(year.reports),
        pending: sum(received.filter((row) => row.status === 'NEW' || row.status === 'REVIEWING' || row.status === 'INTERVIEW')),
      }
      return [year.startYear, live] as const
    }),
  )
}

/** Số gõ tay thắng số đếm; năm đã chốt dùng số đã đóng băng. */
export async function loadStats(client: Client, years: StatsYear[]) {
  if (years.length === 0) return new Map<number, YearStats & { pending: number }>()
  const counted = await countYears(client, years)
  return new Map(
    years.map((year) => {
      const live = counted.get(year.startYear)!
      const manual = saved(year.manualStats)
      const final = saved(year.finalStats)
      const merged = Object.fromEntries(
        STAT_KEYS.map((key) => [key, manual[key] ?? (year.lockedAt ? (final[key] ?? live[key]) : (live[key] ?? final[key])) ?? null]),
      ) as YearStats
      return [year.startYear, { ...merged, pending: live.pending }] as const
    }),
  )
}

/** Số để đóng băng lúc khóa: đếm lại, phần không đếm được thì giữ số đã lưu trước đó. */
export async function freezeStats(client: Client, year: StatsYear) {
  const live = (await countYears(client, [year])).get(year.startYear)!
  const final = saved(year.finalStats)
  return Object.fromEntries(STAT_KEYS.flatMap((key) => (live[key] ?? final[key] ?? null) === null ? [] : [[key, live[key] ?? final[key]]])) as Prisma.InputJsonObject
}
