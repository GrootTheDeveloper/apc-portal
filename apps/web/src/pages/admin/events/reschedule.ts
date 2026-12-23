// Hộp Đổi giờ hoặc địa điểm: ô để trống là giữ như cũ, và chỉ gửi lên API những mốc thật sự đổi.

import { fromVnDatetimeInput, toVnDatetimeInput } from '../../../lib/format'
import { type AdminEvent, CONTEST_TYPE } from './types'

/** Ngày "2026-12-25", giờ "19:00" theo giờ Việt Nam; trống là giữ như cũ. */
export const EMPTY_RESCHEDULE = { date: '', from: '', to: '', location: '', onlineUrl: '', qualifierDate: '', qualifierFrom: '', qualifierTo: '', closesOn: '' }
export type RescheduleForm = typeof EMPTY_RESCHEDULE

type Scheduled = Pick<AdminEvent, 'status' | 'eventType' | 'startAt' | 'endAt' | 'location' | 'onlineUrl' | 'postponedAt' | 'qualifierStartAt' | 'qualifierEndAt' | 'registrationClosesAt'>

const dayOf = (value: string | null) => toVnDatetimeInput(value).slice(0, 10)
const time = (value: string) => new Date(value).getTime()
const iso = (value: number) => new Date(value).toISOString()

/** Khoảng giờ sau khi đổi, dạng "2026-12-25T19:00". Đổi ngày thì giờ kết thúc đi theo, buổi qua đêm vẫn qua đêm. */
function newRange(startAt: string | null, endAt: string | null, date: string, from: string, to: string) {
  const [oldStart, oldEnd] = [toVnDatetimeInput(startAt), toVnDatetimeInput(endAt)]
  const day = date || oldStart.slice(0, 10)
  if (!/^\d{4}-\d\d-\d\d$/.test(day)) return { start: '', end: '' }
  const nights = startAt && endAt ? Date.parse(oldEnd.slice(0, 10)) - Date.parse(oldStart.slice(0, 10)) : 0
  const join = (on: string, at: string) => (at ? `${on}T${at}` : '')
  return { start: join(day, from || oldStart.slice(11)), end: join(iso(Date.parse(day) + nights).slice(0, 10), to || oldEnd.slice(11)) }
}

/** Hạn nhận và vòng sơ loại API tự dời khi đổi giờ mà không gửi kèm. Cùng luật với `moveDeadlines` của API. */
export function followers(event: Scheduled, startAt: string, endAt: string, now = new Date()) {
  const { qualifierStartAt, qualifierEndAt, registrationClosesAt } = event
  const later = Math.max(0, Date.parse(dayOf(startAt)) - Date.parse(dayOf(event.startAt)))
  // Dời chung kết không kéo sơ loại theo, trừ khi cả cuộc thi đang hoãn mà sơ loại chưa xong.
  const whole = event.postponedAt !== null && qualifierEndAt !== null && new Date(qualifierEndAt) > now
  const qualifier = whole ? { qualifierStartAt: iso(time(qualifierStartAt!) + later), qualifierEndAt: iso(time(qualifierEndAt) + later) } : { qualifierStartAt, qualifierEndAt }
  if (!registrationClosesAt) return { ...qualifier, registrationClosesAt }
  if (qualifierStartAt && time(registrationClosesAt) === time(qualifierStartAt)) return { ...qualifier, registrationClosesAt: qualifier.qualifierStartAt }
  const closes = time(registrationClosesAt)
  const moved = closes + (qualifierStartAt && !whole ? 0 : later)
  const latest = time(closes > time(event.startAt) ? endAt : startAt)
  return { ...qualifier, registrationClosesAt: iso(closes === time(event.startAt) ? latest : Math.min(moved, latest)) }
}

type Problems = Partial<Record<'startAt' | 'endAt' | 'qualifierStartAt' | 'qualifierEndAt' | 'registrationClosesAt', string>>

/** Đọc các ô thành dữ liệu gửi đi, lỗi theo tên trường của API, và các mốc sẽ tự dời theo để báo trước cho người sửa. */
export function readReschedule(event: Scheduled, form: RescheduleForm, now = new Date()) {
  const problems: Problems = {}
  const { start, end } = newRange(event.startAt, event.endAt, form.date, form.from, form.to)
  const [startMoved, endMoved] = [start !== toVnDatetimeInput(event.startAt), end !== toVnDatetimeInput(event.endAt)]
  const filled = Object.values(form).some((value) => value.trim())
  // Buổi đang hoãn mà lưu ở hộp này là có lịch rồi, nên hết hoãn.
  const reopen = event.postponedAt !== null && filled

  if (!start) problems.startAt = 'Bạn chọn lại ngày giúp tụi mình nhé.'
  else if (end <= start) problems.endAt = `Giờ kết thúc cần sau giờ bắt đầu ${start.slice(11)}.`
  else if (event.status === 'PUBLISHED' && (startMoved || endMoved || reopen) && end < toVnDatetimeInput(now)) {
    problems.startAt = end.slice(0, 10) < dayOf(now.toISOString()) ? 'Ngày này đã qua rồi. Bạn chọn ngày sắp tới giúp tụi mình nhé.' : 'Giờ này đã qua rồi. Bạn chọn giờ sắp tới giúp tụi mình nhé.'
  }
  if (Object.keys(problems).length > 0) return { problems, body: null, follow: null }

  const startAt = startMoved ? fromVnDatetimeInput(start) : event.startAt
  const endAt = endMoved ? fromVnDatetimeInput(end) : event.endAt
  const follow = startMoved || endMoved ? followers(event, startAt, endAt, now) : null
  const body: Record<string, string | boolean> = { ...(startMoved && { startAt }), ...(endMoved && { endAt }) }
  for (const key of ['location', 'onlineUrl'] as const) {
    const value = form[key].trim()
    if (value && value !== event[key]) body[key] = value
  }

  if (event.eventType === CONTEST_TYPE) {
    const qualifier = newRange(event.qualifierStartAt, event.qualifierEndAt, form.qualifierDate, form.qualifierFrom, form.qualifierTo)
    if (form.qualifierDate || form.qualifierFrom || form.qualifierTo) {
      if (!qualifier.start) problems.qualifierStartAt = 'Vòng sơ loại cần đủ ngày và giờ bắt đầu.'
      else if (!qualifier.end) problems.qualifierEndAt = 'Vòng sơ loại cần giờ kết thúc.'
      else if (qualifier.end <= qualifier.start) problems.qualifierEndAt = `Giờ kết thúc cần sau giờ bắt đầu ${qualifier.start.slice(11)}.`
      else {
        if (qualifier.start !== toVnDatetimeInput(event.qualifierStartAt)) body.qualifierStartAt = fromVnDatetimeInput(qualifier.start)
        if (qualifier.end !== toVnDatetimeInput(event.qualifierEndAt)) body.qualifierEndAt = fromVnDatetimeInput(qualifier.end)
      }
    }
    const qualifierEndAt = body.qualifierEndAt ?? (body.qualifierStartAt ? event.qualifierEndAt : (follow?.qualifierEndAt ?? event.qualifierEndAt))
    if (!problems.qualifierEndAt && qualifierEndAt && String(qualifierEndAt) > startAt) problems.qualifierEndAt = 'Vòng sơ loại cần xong trước khi chung kết bắt đầu.'

    // Nhận tới hết ngày đã chọn.
    if (form.closesOn && form.closesOn !== dayOf(event.registrationClosesAt)) {
      const closesAt = `${form.closesOn}T23:59`
      if (closesAt > end) problems.registrationClosesAt = 'Hạn nhận cần trước khi buổi kết thúc.'
      else body.registrationClosesAt = fromVnDatetimeInput(closesAt)
    } else if (!form.closesOn && body.qualifierStartAt && event.registrationClosesAt && event.registrationClosesAt === event.qualifierStartAt) {
      // Chưa đặt hạn riêng thì vẫn là nhận tới giờ sơ loại.
      body.registrationClosesAt = body.qualifierStartAt
    }
  }
  if (reopen) body.reopen = true
  return { problems, body: Object.keys(problems).length > 0 ? null : body, follow }
}
