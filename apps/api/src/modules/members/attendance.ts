import type { Prisma } from '../../db/generated/client.js'
import { db } from '../../db/client.js'
import { schoolYearOf, schoolYearRange } from '../../lib/clubYear.js'

type Range = { from: Date; to: Date }

/**
 * Các lần có mặt, vắng được tính cho từng bạn, buổi mới trước. Chỉ tính buổi đã chốt điểm danh; bỏ vắng có phép, chưa điểm
 * danh và buổi vắng trong lúc tạm nghỉ.
 */
export async function countedAttendance(userIds: string[], { from, to }: Range) {
  const [registrations, changes] = await Promise.all([
    db.eventRegistration.findMany({
      where: {
        userId: { in: userIds },
        status: 'REGISTERED',
        attendanceStatus: { in: ['PRESENT', 'ABSENT'] },
        event: { attendanceFinalizedAt: { not: null }, status: { not: 'CANCELLED' }, startAt: { gte: from, lt: to } },
      },
      orderBy: [{ event: { startAt: 'desc' } }, { id: 'asc' }],
      select: { userId: true, attendanceStatus: true, event: { select: { startAt: true } } },
    }),
    db.memberStatusChange.findMany({
      where: { userId: { in: userIds }, appliedAt: { not: null }, effectiveAt: { lt: to } },
      orderBy: { effectiveAt: 'desc' },
      select: { userId: true, action: true, effectiveAt: true },
    }),
  ])
  const paused = (userId: string, at: Date) => {
    const latest = changes.find((change) => change.userId === userId && change.effectiveAt <= at)
    return latest?.action === 'PAUSE' || latest?.action === 'EXTEND'
  }
  return registrations
    .map(({ userId, attendanceStatus, event }) => ({ userId: userId!, present: attendanceStatus === 'PRESENT', startAt: event.startAt }))
    .filter((item) => item.present || !paused(item.userId, item.startAt))
}

/** Số buổi có mặt trên số buổi được tính của từng bạn; bạn chưa có buổi nào thì không có trong kết quả. */
export async function attendanceSummary(userIds: string[], range: Range) {
  const summary = new Map<string, { present: number; held: number }>()
  for (const { userId, present } of await countedAttendance(userIds, range)) {
    const item = summary.get(userId) ?? { present: 0, held: 0 }
    summary.set(userId, { present: item.present + (present ? 1 : 0), held: item.held + 1 })
  }
  return summary
}

const ABSENT_IN_A_ROW = 3

/** Ai cần hỏi thăm: đang có lượt hỏi thăm chưa xong, vắng 3 buổi gần nhất trong năm học kể từ lần hỏi thăm trước, hoặc tạm nghỉ đã tới ngày dự kiến quay lại. */
export async function followUpIds(scope: Prisma.UserWhereInput, now = new Date()): Promise<string[]> {
  const people = await db.user.findMany({
    where: { ...scope, memberStatus: { in: ['ACTIVE', 'PAUSED'] } },
    select: {
      id: true,
      memberStatus: true,
      followUps: { select: { closedAt: true } },
      statusChanges: { where: { appliedAt: { not: null } }, orderBy: { effectiveAt: 'desc' }, take: 1, select: { returnAt: true } },
    },
  })
  const members = people.filter((person) => person.memberStatus === 'ACTIVE')
  const back = people.filter(({ memberStatus, statusChanges: [last] }) => memberStatus === 'PAUSED' && last?.returnAt && last.returnAt <= now)
  const attendance = await countedAttendance(members.map(({ id }) => id), schoolYearRange(schoolYearOf(now)))
  const quiet = members.filter(({ id, followUps }) => {
    if (followUps.some(({ closedAt }) => closedAt === null)) return true
    const asked = Math.max(0, ...followUps.map(({ closedAt }) => closedAt!.getTime()))
    const recent = attendance.filter((item) => item.userId === id && item.startAt.getTime() > asked).slice(0, ABSENT_IN_A_ROW)
    return recent.length === ABSENT_IN_A_ROW && recent.every((item) => !item.present)
  })
  return [...quiet, ...back].map(({ id }) => id)
}
