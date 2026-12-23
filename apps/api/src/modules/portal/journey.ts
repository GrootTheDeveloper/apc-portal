import { db } from '../../db/client.js'
import { schoolYearOf } from '../../lib/clubYear.js'
import type { PraiseContent } from '../certificates/service.js'
import { needsNoSeat } from '../events/service.js'

/** HELD: đã giữ chỗ, chưa diễn ra xong. WAITING: đã qua mà chưa ai ghi kết quả. */
type JourneyState = 'HELD' | 'WAITING' | 'PRESENT' | 'EXCUSED' | 'ABSENT'

/** Mọi buổi một thành viên đã giữ chỗ hoặc đã tới, mới nhất trước. Số liệu và cột mốc web tự tính từ danh sách này. */
export async function getJourney(userId: string, now = new Date()) {
  const [user, rows, praised] = await Promise.all([
    db.user.findUniqueOrThrow({ where: { id: userId }, select: { joinedAt: true } }),
    db.eventRegistration.findMany({
      where: { userId, status: 'REGISTERED', event: { OR: [{ status: { in: ['PUBLISHED', 'ENDED'] } }, { status: 'ARCHIVED', cancelReason: null }] } },
      orderBy: [{ event: { startAt: 'desc' } }, { id: 'asc' }],
      select: {
        attendanceStatus: true,
        busyReason: true,
        appealAt: true,
        certificates: { where: { revokedAt: null }, orderBy: { issuedAt: 'desc' }, take: 1, select: { id: true } },
        event: {
          select: {
            id: true, title: true, startAt: true, endAt: true, location: true, onlineUrl: true, postponedAt: true, audience: true, capacity: true,
            attendanceFinalizedAt: true, yearProgram: { select: { year: true } },
          },
        },
      },
    }),
    db.certificate.findMany({ where: { userId, kind: 'PRAISE', revokedAt: null }, orderBy: { issuedAt: 'desc' }, select: { id: true, content: true, issuedAt: true } }),
  ])
  const items = rows.flatMap(({ event, attendanceStatus, busyReason, appealAt, certificates }) => {
    const finalized = event.attendanceFinalizedAt !== null
    const over = !event.postponedAt && event.endAt <= now
    // Buổi khỏi giữ chỗ không ghi vắng ai, nên chưa được ghi gì thì không kể; dòng mở ra chỉ để báo bận cũng vậy.
    if (attendanceStatus === 'NOT_MARKED' && (over || busyReason) && needsNoSeat(event)) return []
    const state: JourneyState = attendanceStatus !== 'NOT_MARKED' ? attendanceStatus : finalized ? 'ABSENT' : over ? 'WAITING' : 'HELD'
    return {
      eventId: event.id,
      title: event.title,
      startAt: event.startAt,
      location: event.location,
      isOnline: event.onlineUrl !== null,
      year: event.yearProgram?.year ?? schoolYearOf(event.startAt),
      state,
      finalized,
      /** đã nhắn "có đến nhưng bị ghi vắng" */
      appealed: appealAt !== null,
      certificateId: certificates[0]?.id ?? null,
    }
  })
  const praises = praised.map(({ id, content, issuedAt }) => {
    const { year, term } = content as PraiseContent
    return { certificateId: id, year, term, issuedAt }
  })
  return { joinedAt: user.joinedAt, items, praises }
}
