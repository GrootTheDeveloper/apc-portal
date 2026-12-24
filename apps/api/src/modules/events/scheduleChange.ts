import { db } from '../../db/client.js'
import { formatVnTime, vnDay } from '../../lib/vnTime.js'
import { AUDIT_ACTIONS } from '../audit/service.js'
import { vnMoment } from '../email/messages.js'

/** Lịch đổi những gì. `link`: phòng giữ nguyên, chỉ link họp online đổi. `qualifier`: giờ sơ loại của cuộc thi. */
export type ScheduleChange = { startAt: boolean; endAt: boolean; place: boolean; link: boolean; qualifier: boolean }

type Metadata = { startAt?: string; previousStartAt?: string; endAt?: string; previousEndAt?: string; placeChanged?: boolean; linkChanged?: boolean; qualifierChanged?: boolean }

/**
 * Lịch đã đổi những gì kể từ `since`, gộp mọi lần đổi; đọc lại từ nhật ký của chính các lần đó. Không có `since` thì chỉ xét lần
 * gần nhất. `previousStartAt` là giờ trước lần đổi đầu tiên được xét.
 */
export async function scheduleChange(eventId: string, since?: Date): Promise<(ScheduleChange & { previousStartAt: Date | null }) | null> {
  const rows = await db.auditLog.findMany({
    where: { targetType: 'EVENT', targetId: eventId, action: AUDIT_ACTIONS.EVENT_RESCHEDULE, result: 'SUCCESS', ...(since ? { createdAt: { gt: since } } : {}) },
    orderBy: { createdAt: 'desc' },
    ...(since ? {} : { take: 1 }),
    select: { metadata: true },
  })
  const changes = rows.map(({ metadata }) => (metadata ?? {}) as Metadata)
  const [last, first] = [changes[0], changes.at(-1)]
  if (!last || !first) return null
  const any = (key: 'placeChanged' | 'linkChanged' | 'qualifierChanged') => changes.some((change) => change[key] === true)
  return {
    startAt: last.startAt !== first.previousStartAt,
    endAt: last.endAt !== first.previousEndAt,
    place: any('placeChanged'),
    link: any('linkChanged'),
    qualifier: any('qualifierChanged'),
    previousStartAt: first.previousStartAt ? new Date(first.previousStartAt) : null,
  }
}

/** Buổi từng hoãn rồi mở lại đúng giờ cũ, từ đó chưa đổi giờ lần nào. */
export async function reopenedAsBefore(eventId: string) {
  const postponed = await db.auditLog.findFirst({
    where: { targetType: 'EVENT', targetId: eventId, action: AUDIT_ACTIONS.EVENT_POSTPONE, result: 'SUCCESS' },
    orderBy: { createdAt: 'desc' },
    select: { createdAt: true },
  })
  return postponed !== null && (await scheduleChange(eventId, postponed.createdAt))?.startAt === false
}

type Schedule = {
  title: string; startAt: Date; endAt: Date; location: string | null; onlineUrl: string | null
  qualifierStartAt: Date | null; qualifierEndAt: Date | null
}

/** "18:00 đến 20:00 thứ Sáu 08/01"; qua ngày khác thì ghi đủ cả hai ngày. */
export const timeRange = (startAt: Date, endAt: Date) => (vnDay(startAt) === vnDay(endAt) ? `${formatVnTime(startAt)} đến ${vnMoment(endAt)}` : `${vnMoment(startAt)} đến ${vnMoment(endAt)}`)

/** "30 phút", "1 giờ", "1 giờ 30 phút". */
function duration(ms: number) {
  const minutes = Math.round(Math.abs(ms) / 60_000)
  return [Math.floor(minutes / 60) && `${Math.floor(minutes / 60)} giờ`, minutes % 60 && `${minutes % 60} phút`].filter(Boolean).join(' ')
}

/** Lời kể lần đổi lịch: `headline` cho tiêu đề thư, `news` là câu đầu của thư (chưa có dấu chấm). */
export function changeWords(event: Schedule, change: ScheduleChange & { previousStartAt: Date | null }) {
  const { title, startAt, endAt, onlineUrl, qualifierStartAt, qualifierEndAt } = event
  const { previousStartAt } = change
  // Cuộc thi có hai vòng thì giờ của buổi là giờ chung kết.
  const who = qualifierStartAt ? 'Vòng chung kết' : 'Buổi này'
  const start = vnMoment(startAt)
  const room = event.location?.trim()
  const newPlace = room ? `chuyển sang ${room}` : onlineUrl ? 'họp online ở link mới' : 'sẽ báo chỗ mới sau'
  const place = change.place ? ` và ${newPlace}` : room ? `, vẫn ở ${room}` : onlineUrl ? ', vẫn họp online' : ''
  const qualifier = !change.qualifier ? '' : qualifierStartAt && qualifierEndAt ? `Vòng sơ loại diễn ra ${timeRange(qualifierStartAt, qualifierEndAt)}` : 'Cuộc thi không còn vòng sơ loại'
  const link = !change.link ? '' : onlineUrl ? 'Buổi này có link họp online mới' : 'Buổi này không họp online nữa'
  const told = (headline: string, news: string) => ({ headline, news: [news, qualifier, link].filter(Boolean).join('. ') })

  if (change.startAt && previousStartAt && vnDay(previousStartAt) === vnDay(startAt)) {
    const shift = startAt.getTime() - previousStartAt.getTime()
    return told(`Đổi giờ: ${title} sang ${formatVnTime(startAt)}`, `${who} sẽ bắt đầu ${shift > 0 ? 'trễ' : 'sớm'} hơn ${duration(shift)}${place}`)
  }
  if (change.startAt) return told(`Đổi ngày: ${title} sang ${start}`, `${who} sẽ dời sang ${start}${place}`)
  if (change.endAt) {
    const end = vnDay(endAt) === vnDay(startAt) ? formatVnTime(endAt) : vnMoment(endAt)
    return told(`Đổi giờ kết thúc: ${title} tới ${end}`, `${who} vẫn bắt đầu lúc ${start}, kết thúc lúc ${end}${place}`)
  }
  if (change.place) return told(room ? `Đổi địa điểm: ${title} sang ${room}` : `Đổi địa điểm: ${title}`, `${who} vẫn bắt đầu lúc ${start}, ${newPlace}`)
  if (qualifier) return { headline: `Đổi giờ sơ loại: ${title}`, news: [qualifier, link].filter(Boolean).join('. ') }
  if (link) return told(onlineUrl ? `Link họp mới: ${title}` : `${title} không họp online nữa`, `${who} vẫn bắt đầu lúc ${start}${place}`)
  return { headline: `${title} vẫn diễn ra`, news: `${who} vẫn diễn ra như lịch cũ, lúc ${start}${room ? ` ở ${room}` : ''}` }
}
