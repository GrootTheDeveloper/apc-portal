import { db } from '../../db/client.js'
import { schoolYearOf, schoolYearRange } from '../../lib/clubYear.js'
import { SEAT_LABEL } from '../accounts/roles.js'
import { currentYear } from '../years/clubYears.js'
import { attendanceSummary } from './attendance.js'

/** Một mốc ở khối "Từ ngày đầu đến nay", mới nhất trước. Web tự viết thành câu. */
export type TimelineItem =
  | { kind: 'YEAR'; year: number; department: string | null; title: string | null; joinedAt: Date | null; attendance: { present: number; held: number } | null; led: number; projects: string[] }
  | { kind: 'JOINED'; at: Date; submittedAt: Date | null; interviewedAt: Date | null }
  | { kind: 'GUEST'; at: Date; events: string[]; count: number }

type Person = { id: string; email: string; joinedAt: Date | null; createdAt: Date; department: { name: string } | null; leftAt: Date | null; /** vai đang giữ, cho năm chưa khép */ title: string | null }

const GUEST_EVENTS_SHOWN = 2

/** Từng năm học, lúc vào CLB và lúc còn là khách của một bạn. Lần làm khách chỉ khớp theo đúng email đăng nhập. */
export async function memberTimeline(person: Person, now: Date): Promise<TimelineItem[]> {
  const application = await db.membershipApplication.findUnique({
    where: { convertedUserId: person.id },
    select: { submittedAt: true, interviews: { where: { status: 'SCHEDULED', startAt: { lt: now } }, orderBy: { startAt: 'desc' }, take: 1, select: { startAt: true } } },
  })
  const start = person.joinedAt ?? person.createdAt
  const end = person.leftAt && person.leftAt < now ? person.leftAt : now
  const years = Array.from({ length: Math.max(1, schoolYearOf(end) - schoolYearOf(start) + 1) }, (_, index) => schoolYearOf(end) - index)

  const [current, seats, led, projects, memberships, offices, guestSeats] = await Promise.all([
    currentYear(db, now),
    Promise.all(years.map(async (year) => (await attendanceSummary([person.id], schoolYearRange(year))).get(person.id) ?? null)),
    db.eventOrganizer.findMany({ where: { userId: person.id, isLead: true, event: { status: { in: ['PUBLISHED', 'ENDED'] }, startAt: { lte: now } } }, select: { event: { select: { startAt: true } } } }),
    db.projectMember.findMany({
      where: { userId: person.id, project: { status: { not: 'ARCHIVED' } } },
      orderBy: { project: { title: 'asc' } },
      select: { since: true, leftAt: true, createdAt: true, project: { select: { title: true } } },
    }),
    db.clubYearMember.findMany({ where: { userId: person.id }, select: { year: true, department: { select: { name: true } } } }),
    db.clubYearOfficer.findMany({ where: { userId: person.id }, select: { year: true, position: true } }),
    db.eventRegistration.findMany({
      where: { userId: null, guestEmail: person.email.toLowerCase(), status: 'REGISTERED', attendanceStatus: 'PRESENT', event: { startAt: { lt: start } } },
      orderBy: { event: { startAt: 'asc' } },
      select: { event: { select: { title: true, startAt: true } } },
    }),
  ])

  const officeOf = (year: number) => {
    const office = offices.find((row) => row.year === year)
    return office ? (office.position === 'DEPARTMENT_HEAD' ? 'Trưởng ban' : SEAT_LABEL[office.position]) : year >= current ? person.title : null
  }

  return [
    ...years.map((year, index): TimelineItem => {
      const { from, to } = schoolYearRange(year)
      return {
        kind: 'YEAR',
        year,
        // Năm đã lưu danh sách thì theo ban của năm đó, chưa có thì theo ban hiện tại.
        department: (memberships.find((row) => row.year === year)?.department ?? person.department)?.name ?? null,
        title: officeOf(year),
        joinedAt: start >= from && start < to ? start : null,
        attendance: seats[index] ?? null,
        led: led.filter(({ event }) => event.startAt >= from && event.startAt < to).length,
        projects: projects.filter((row) => (row.since ?? row.createdAt) < to && (!row.leftAt || row.leftAt >= from)).map((row) => row.project.title),
      }
    }),
    // Chưa ghi ngày vào CLB mà cũng không có đơn thì không đoán.
    ...(person.joinedAt || application ? [{ kind: 'JOINED' as const, at: start, submittedAt: application?.submittedAt ?? null, interviewedAt: application?.interviews[0]?.startAt ?? null }] : []),
    ...(guestSeats[0] ? [{ kind: 'GUEST' as const, at: guestSeats[0].event.startAt, events: guestSeats.slice(0, GUEST_EVENTS_SHOWN).map(({ event }) => event.title), count: guestSeats.length }] : []),
  ]
}
