import { db } from '../../db/client.js'
import type { Prisma } from '../../db/generated/client.js'
import { notFound } from '../../lib/errors.js'
import { consentedSubjects } from '../consent/service.js'
import { CONTEST_TYPE } from './certificates.js'
import { contestStandings, publicRulesId, publicRulesSelect } from './contest.js'
import { publicVisible, recapPost } from './service.js'

// Trang cuộc thi cho mọi người xem, không cần đăng nhập.

const contestWhere = { AND: [publicVisible, { eventType: CONTEST_TYPE }] } satisfies Prisma.EventWhereInput
// Trang chung và "lần trước" chỉ nói về cuộc thi CLB tự đứng ra tổ chức.
const hostedWhere = { AND: [contestWhere, { clubRole: 'HOST' as const, status: { not: 'CANCELLED' as const } }] } satisfies Prisma.EventWhereInput
const publicSelect = {
  id: true, slug: true, title: true, summary: true, status: true, postponedAt: true, coverImageUrl: true, location: true,
  startAt: true, endAt: true, description: true, posts: recapPost, qualifierStartAt: true, qualifierEndAt: true,
  registrationOpensAt: true, registrationClosesAt: true, allowGuestRegistration: true, capacity: true, resultsPublishedAt: true,
  rulesFile: publicRulesSelect,
  prizes: { where: { archivedAt: null }, orderBy: [{ order: 'asc' }, { id: 'asc' }], select: { id: true, name: true, quantity: true } },
  _count: { select: { registrations: { where: { status: 'REGISTERED' } } } },
} satisfies Prisma.EventSelect
type Row = Prisma.EventGetPayload<{ select: typeof publicSelect }>

/**
 * Người đạt giải theo từng giải, điểm cao đứng trước. Tên và khóa chỉ trả khi bạn ấy đang đồng ý: khách đồng ý trên chính đăng ký
 * này, thành viên theo cài đặt riêng tư. Chưa đồng ý thì chỉ còn giải và điểm.
 */
async function publicWinners(event: Pick<Row, 'id' | 'resultsPublishedAt' | 'prizes'>) {
  if (!event.resultsPublishedAt) return null
  const rows = await db.eventRegistration.findMany({
    where: { eventId: event.id, status: 'REGISTERED', prizeId: { in: event.prizes.map(({ id }) => id) } },
    select: { id: true, userId: true, prizeId: true, guestFullName: true, guestCohort: true, user: { select: { fullName: true, cohort: true } } },
  })
  const userIds = rows.flatMap(({ userId }) => userId ?? [])
  const [standings, named, profiled, guests] = await Promise.all([
    contestStandings(event.id),
    consentedSubjects('PUBLIC_NAME', userIds),
    consentedSubjects('PUBLIC_PROFILE', userIds),
    db.consentRecord.findMany({
      where: { subjectType: 'EVENT_REGISTRATION', purpose: 'PUBLIC_NAME', revokedAt: null, subjectId: { in: rows.filter(({ userId }) => !userId).map(({ id }) => id) } },
      select: { subjectId: true },
    }),
  ])
  const guestNamed = new Set(guests.map(({ subjectId }) => subjectId))
  const place = new Map(standings.map((row, index) => [row.id, { index, points: row.points }]))
  return event.prizes.map(({ id, name }) => ({
    name,
    winners: rows
      .filter((row) => row.prizeId === id && place.has(row.id))
      .sort((a, b) => place.get(a.id)!.index - place.get(b.id)!.index)
      .map((row) => {
        const agreed = row.userId ? named.has(row.userId) : guestNamed.has(row.id)
        return {
          fullName: agreed ? (row.user?.fullName ?? row.guestFullName) : null,
          cohort: agreed ? (row.userId ? (profiled.has(row.userId) ? row.user!.cohort : null) : row.guestCohort) : null,
          points: place.get(row.id)!.points,
        }
      }),
  }))
}

/** Lần thi trước của cùng cuộc thi: trùng tên, chỉ khác số lần ở cuối ("APC Contest 1", "APC Contest 2"). */
async function previousContest(title: string, before: Date) {
  const name = title.trim().replace(/\s+\d{1,3}$/, '')
  const event = await db.event.findFirst({
    where: { AND: [hostedWhere, { title: { startsWith: name, mode: 'insensitive' }, startAt: { lt: before }, endAt: { lt: new Date() } }] },
    orderBy: { startAt: 'desc' },
    select: publicSelect,
  })
  if (!event) return null
  const [winners, scoredCount] = await Promise.all([publicWinners(event), db.eventRegistration.count({ where: { eventId: event.id, status: 'REGISTERED', scores: { some: {} } } })])
  return {
    slug: event.slug,
    title: event.title,
    startAt: event.startAt,
    coverImageUrl: event.coverImageUrl,
    hasQualifier: event.qualifierStartAt !== null,
    contestantCount: scoredCount || event._count.registrations,
    topPrize: winners?.[0]?.winners[0] ? { name: winners[0].name, fullName: winners[0].winners[0].fullName } : null,
  }
}

async function toPublicContest(row: Row) {
  const [winners, previous] = await Promise.all([publicWinners(row), previousContest(row.title, row.startAt)])
  const { postponedAt, resultsPublishedAt: _publishedAt, rulesFile, prizes, _count, posts, ...rest } = row
  return {
    ...rest,
    recapSlug: posts[0]?.slug ?? null,
    isPostponed: postponedAt !== null,
    registeredCount: _count.registrations,
    rulesFileId: publicRulesId(rulesFile),
    prizes: prizes.map(({ name, quantity }) => ({ name, quantity })),
    /** null khi chưa báo kết quả */
    results: winners,
    previous,
  }
}

/** Cuộc thi đang hoặc sắp diễn ra gần nhất; không có thì cuộc thi vừa qua; chưa có cuộc nào thì null. */
export async function getCurrentContest() {
  const row =
    (await db.event.findFirst({ where: { ...hostedWhere, endAt: { gte: new Date() } }, orderBy: { startAt: 'asc' }, select: publicSelect })) ??
    (await db.event.findFirst({ where: hostedWhere, orderBy: { startAt: 'desc' }, select: publicSelect }))
  return { contest: row && (await toPublicContest(row)) }
}

export async function getPublicContest(slug: string) {
  const row = await db.event.findFirst({ where: { slug, ...contestWhere }, select: publicSelect })
  if (!row) throw notFound('Tụi mình không tìm thấy cuộc thi này.')
  return toPublicContest(row)
}
