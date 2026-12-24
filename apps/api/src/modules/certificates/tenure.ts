import { type Prisma } from '../../db/generated/client.js'
import { schoolYearOf, schoolYearRange, termYearOf, termYearRange } from '../../lib/clubYear.js'
import { conflict } from '../../lib/errors.js'
import { departmentTitle, POSITION_LABEL } from '../faces/people.js'
import { currentYear } from '../years/clubYears.js'

/** Một giai đoạn giữ cùng một vai. `to` là null khi còn đang giữ. */
export type TenurePeriod = { from: string; to: string | null; role: string; events: number }
export type TenureContent = { joinedAt: string; leftAt: string | null; periods: TenurePeriod[] }

type Held = { from: Date; to: Date | null; role: string; rank: number }
type History = {
  joinedAt: Date
  leftAt: Date | null
  now: Date
  /** ban của một năm học; năm chưa ghi lại thì undefined */
  departmentOf: (year: number) => string | null | undefined
  held: Held[]
  /** giờ bắt đầu các buổi đã được ghi có mặt */
  attended: Date[]
}

const managerTitle = (department?: string | null) => (department ? `Trưởng ${departmentTitle(department).replace(/^Ban /i, 'ban ')}` : 'Trưởng ban')

/** Chia thời gian ở CLB thành từng giai đoạn cùng vai, cùng ban. */
export function tenurePeriods({ joinedAt, leftAt, now, departmentOf, held, attended }: History): TenurePeriod[] {
  const end = leftAt ?? now
  const cuts = new Set([joinedAt.getTime()])
  const cut = (value: Date | null) => value && value > joinedAt && value < end && cuts.add(value.getTime())
  for (let year = schoolYearOf(joinedAt) + 1; year <= schoolYearOf(end); year += 1) cut(schoolYearRange(year).from)
  for (const role of held) {
    cut(role.from)
    cut(role.to)
  }
  const starts = [...cuts].sort((a, b) => a - b)
  const periods: { from: number; to: number; role: string }[] = []
  for (const [index, from] of starts.entries()) {
    const to = starts[index + 1] ?? end.getTime()
    const top = held.filter((role) => role.from.getTime() <= from && (!role.to || role.to.getTime() > from)).sort((a, b) => b.rank - a.rank)[0]
    const department = departmentOf(schoolYearOf(new Date(from)))
    const role = top?.role ?? (department ? `Thành viên, ${departmentTitle(department)}` : 'Thành viên')
    const last = periods.at(-1)
    if (last?.role === role) last.to = to
    else periods.push({ from, to, role })
  }
  return periods.map(({ from, to, role }, index) => ({
    from: new Date(from).toISOString(),
    to: index === periods.length - 1 && !leftAt ? null : new Date(to).toISOString(),
    role,
    events: attended.filter((at) => (at.getTime() >= from || index === 0) && (at.getTime() < to || index === periods.length - 1)).length,
  }))
}

/** Dựng nội dung giấy từ những gì CLB đã ghi lại. Thiếu mốc nào thì nói rõ, không lấy ngày khác thế vào. */
export async function buildTenure(tx: Prisma.TransactionClient, userId: string): Promise<TenureContent> {
  const now = new Date()
  const user = await tx.user.findUniqueOrThrow({
    where: { id: userId },
    select: {
      joinedAt: true,
      memberStatus: true,
      department: { select: { name: true } },
      yearMemberships: { select: { year: true, department: { select: { name: true } } } },
      yearOffices: { select: { year: true, position: true, startsAt: true, endsAt: true, department: { select: { name: true } } } },
      roles: {
        where: { status: { not: 'PENDING' }, role: { in: ['BOARD', 'DEPARTMENT_MANAGER'] } },
        select: { role: true, position: true, startsAt: true, expiresAt: true, revokedAt: true, department: { select: { name: true } } },
      },
      statusChanges: {
        where: { action: { in: ['GRADUATE', 'LEAVE', 'EXPEL'] }, effectiveAt: { lte: now } },
        orderBy: { effectiveAt: 'desc' },
        take: 1,
        select: { effectiveAt: true },
      },
      eventRegistrations: {
        where: { status: 'REGISTERED', attendanceStatus: 'PRESENT', event: { attendanceFinalizedAt: { not: null }, status: { not: 'CANCELLED' } } },
        select: { event: { select: { startAt: true } } },
      },
    },
  })
  const { joinedAt } = user
  if (!joinedAt) throw conflict('Hồ sơ của bạn chưa ghi ngày vào CLB nên tụi mình chưa làm được giấy này. Bạn nhắn Ban Chủ nhiệm bổ sung giúp nhé.')
  const left = user.memberStatus === 'ALUMNI' || user.memberStatus === 'LEFT'
  const leftAt = left ? (user.statusChanges[0]?.effectiveAt ?? null) : null
  if (left && !leftAt) throw conflict('Hồ sơ của bạn chưa ghi ngày bạn chia tay CLB nên tụi mình chưa làm được giấy này. Bạn nhắn Ban Chủ nhiệm bổ sung giúp nhé.')

  const boardTitle = (position: keyof typeof POSITION_LABEL | null) => (position && POSITION_LABEL[position]) || 'Ban Chủ nhiệm'
  const ends = (...values: (Date | null)[]) => values.filter((value) => value !== null).sort((a, b) => a.getTime() - b.getTime())[0] ?? null
  const held: Held[] = [
    ...user.roles.map((row) => ({
      from: row.startsAt,
      to: ends(row.revokedAt, row.expiresAt),
      role: row.role === 'BOARD' ? boardTitle(row.position) : managerTitle(row.department?.name),
      rank: row.role === 'BOARD' ? 2 : 1,
    })),
    // Nhiệm kỳ này đã có phân quyền thật; danh sách cũ chỉ dùng cho các nhiệm kỳ trước.
    ...user.yearOffices
      .filter((row) => row.year < termYearOf(now))
      .map((row) => ({
        from: row.startsAt ?? termYearRange(row.year).from,
        to: row.endsAt ?? termYearRange(row.year).to,
        role: row.position === 'DEPARTMENT_HEAD' ? managerTitle(row.department?.name) : boardTitle(row.position),
        rank: row.position === 'DEPARTMENT_HEAD' ? 1 : 2,
      })),
  ]
  const byYear = new Map(user.yearMemberships.map((row) => [row.year, row.department?.name ?? null]))
  // Danh sách của một năm chỉ được ghi lại lúc sang năm; năm chưa khép thì theo ban đang có.
  const current = await currentYear(tx, now)
  return {
    joinedAt: joinedAt.toISOString(),
    leftAt: leftAt?.toISOString() ?? null,
    periods: tenurePeriods({
      joinedAt,
      leftAt,
      now,
      departmentOf: (year) => (year >= current ? user.department?.name : byYear.get(year)),
      held,
      attended: user.eventRegistrations.map((row) => row.event.startAt),
    }),
  }
}
