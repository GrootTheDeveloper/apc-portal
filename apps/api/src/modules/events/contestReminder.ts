import { db } from '../../db/client.js'
import { enqueueEmails } from '../email/service.js'
import { CONTEST_TYPE } from './certificates.js'

const DAY_MS = 86_400_000

/**
 * Một lượt của `startJob('contest-reminder', ...)`: trong 24 giờ trước giờ thi, mỗi thí sinh nhận một thư nhắc giờ, phòng và đồ
 * cần mang theo. Dời ngày thi sau khi đã nhắc thì nhắc lại theo ngày mới. Test truyền `now` và `only` để không chạm dữ liệu khác.
 */
export async function remindContestants(now = new Date(), only?: string[]) {
  const seats = await db.eventRegistration.findMany({
    where: {
      status: 'REGISTERED',
      busyAt: null,
      event: {
        eventType: CONTEST_TYPE, status: 'PUBLISHED', postponedAt: null,
        startAt: { gt: now, lte: new Date(now.getTime() + DAY_MS) },
        ...(only ? { id: { in: only } } : {}),
      },
    },
    select: { id: true, guestEmail: true, user: { select: { email: true } }, event: { select: { departmentId: true } } },
  })
  if (seats.length === 0) return 0
  const sent = await db.notificationDelivery.findMany({
    where: { type: 'CONTEST_REMINDER', refType: 'EVENT_REGISTRATION', refId: { in: seats.map(({ id }) => id) }, createdAt: { gt: new Date(now.getTime() - DAY_MS) } },
    select: { refId: true },
  })
  const reminded = new Set(sent.map(({ refId }) => refId))
  const mails = seats.flatMap(({ id, guestEmail, user, event }) => {
    const to = user?.email ?? guestEmail
    return to && !reminded.has(id) ? [{ to, type: 'CONTEST_REMINDER' as const, refType: 'EVENT_REGISTRATION', refId: id, departmentId: event.departmentId ?? undefined }] : []
  })
  await enqueueEmails(db, mails)
  return mails.length
}
