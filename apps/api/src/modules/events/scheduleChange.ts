import { db } from '../../db/client.js'
import { formatVnDay, formatVnTime, vnDay } from '../../lib/vnTime.js'
import { AUDIT_ACTIONS } from '../audit/service.js'

export type ScheduleChange = { startAt: boolean; endAt: boolean; place: boolean }

/** Lần đổi lịch gần nhất đổi những gì, để tin nhắn nói đúng việc; đọc lại từ nhật ký của chính lần đó. */
export async function lastChange(eventId: string): Promise<ScheduleChange | null> {
  const row = await db.auditLog.findFirst({
    where: { targetType: 'EVENT', targetId: eventId, action: AUDIT_ACTIONS.EVENT_RESCHEDULE, result: 'SUCCESS' },
    orderBy: { createdAt: 'desc' },
    select: { metadata: true },
  })
  const change = row?.metadata as { startAt?: string; previousStartAt?: string; endAt?: string; previousEndAt?: string; placeChanged?: boolean } | null | undefined
  return change ? { startAt: change.startAt !== change.previousStartAt, endAt: change.endAt !== change.previousEndAt, place: change.placeChanged === true } : null
}

type Schedule = { title: string; startAt: Date; endAt: Date; previousStartAt: Date | null; qualifierStartAt: Date | null; location: string | null; onlineUrl: string | null }

/** "30 phút", "1 giờ", "1 giờ 30 phút". */
function duration(ms: number) {
  const minutes = Math.round(Math.abs(ms) / 60_000)
  return [Math.floor(minutes / 60) && `${Math.floor(minutes / 60)} giờ`, minutes % 60 && `${minutes % 60} phút`].filter(Boolean).join(' ')
}

/** Lời kể lần đổi lịch: `headline` cho tiêu đề thư, `news` là câu đầu của thư (chưa có dấu chấm). */
export function changeWords(event: Schedule, change: ScheduleChange) {
  const { title, startAt, endAt, previousStartAt } = event
  // Cuộc thi có hai vòng thì giờ của buổi là giờ chung kết.
  const who = event.qualifierStartAt ? 'Vòng chung kết' : 'Buổi này'
  const start = `${formatVnTime(startAt)} ${formatVnDay(startAt)}`
  const room = event.location?.trim()
  const same = room ? `, vẫn ở ${room}` : event.onlineUrl ? ', vẫn họp online' : ''
  const moved = room ? ` và chuyển sang ${room}` : event.onlineUrl ? ' và họp online ở link mới' : ' và sẽ báo chỗ mới sau'
  const place = change.place ? moved : same

  if (change.startAt && previousStartAt && vnDay(previousStartAt) === vnDay(startAt)) {
    const shift = startAt.getTime() - previousStartAt.getTime()
    return { headline: `Đổi giờ: ${title} sang ${formatVnTime(startAt)}`, news: `${who} sẽ bắt đầu ${shift > 0 ? 'trễ' : 'sớm'} hơn ${duration(shift)}${place}` }
  }
  if (change.startAt) return { headline: `Đổi ngày: ${title} sang ${start}`, news: `${who} sẽ dời sang ${start}${place}` }
  if (change.endAt) {
    const end = vnDay(endAt) === vnDay(startAt) ? formatVnTime(endAt) : `${formatVnTime(endAt)} ${formatVnDay(endAt)}`
    return { headline: `Đổi giờ kết thúc: ${title} tới ${end}`, news: `${who} vẫn bắt đầu lúc ${start}, kết thúc lúc ${end}${place}` }
  }
  if (change.place) {
    const at = room ? `chuyển sang ${room}` : event.onlineUrl ? 'họp online ở link mới' : 'đổi chỗ, tụi mình sẽ báo bạn sau'
    return { headline: room ? `Đổi địa điểm: ${title} sang ${room}` : `Đổi địa điểm: ${title}`, news: `${who} vẫn bắt đầu lúc ${start}, ${at}` }
  }
  return { headline: `${title} vẫn diễn ra`, news: `${who} vẫn diễn ra như lịch cũ, lúc ${start}${room ? ` ở ${room}` : ''}` }
}
