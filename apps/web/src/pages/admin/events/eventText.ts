// Chữ dùng chung của các màn quản trị sự kiện: ngày giờ, địa điểm, nhãn thời điểm và các tin soạn sẵn.
import { hasRole, type Me } from '../../../lib/auth'
import { formatDayMonth, formatTime, formatWeekday, isDateOnly } from '../../../lib/format'
import { daysUntil } from '../../../lib/vnTime'
import { type AdminEvent, type AdminEventRow, CONTEST_TYPE } from './types'

type Timed = { startAt: string }

/** "Thứ Sáu 25/12, 19:00"; hôm nay thì "Hôm nay 18:30". */
export const whenText = ({ startAt }: Timed, now = new Date()) =>
  daysUntil(startAt, now) === 0 ? `Hôm nay ${formatTime(startAt)}` : `${formatWeekday(startAt)}, ${formatTime(startAt)}`

/** "Thứ Sáu 25/12, 19:00 đến 21:00"; kết thúc ngày khác thì kèm ngày. */
export function rangeText({ startAt, endAt }: { startAt: string; endAt: string }) {
  if (isDateOnly({ startAt, endAt })) return [...new Set([formatWeekday(startAt), formatWeekday(endAt)])].join(' đến ')
  const end = formatWeekday(startAt) === formatWeekday(endAt) ? formatTime(endAt) : `${formatTime(endAt)} ${formatWeekday(endAt)}`
  return `${formatWeekday(startAt)}, ${formatTime(startAt)} đến ${end}`
}

type Placed = { location: string | null; onlineUrl?: string | null; isOnline?: boolean }
export function placeText({ location, onlineUrl, isOnline = !!onlineUrl }: Placed) {
  if (location) return isOnline ? `${location} và online` : location
  return isOnline ? 'Online' : 'chưa có địa điểm'
}

/** Một dòng dưới tên buổi. Cuộc thi thì kể hai vòng. */
export function sublineText(event: Placed & Timed & Pick<AdminEventRow, 'eventType' | 'qualifierStartAt'>, now = new Date()) {
  if (event.eventType !== CONTEST_TYPE || !event.qualifierStartAt) return `${whenText(event, now)}, ${placeText(event)}`
  return `Sơ loại ${formatDayMonth(event.qualifierStartAt)}, chung kết ${lowerFirst(formatWeekday(event.startAt))}, ${event.location ? `tại ${event.location}` : placeText(event)}`
}

type Shortcut = { label: string; icon: string; tab: string }

/** Lối tắt hợp lúc này nhất của một buổi. Buổi không cần giữ chỗ thì không có danh sách giữ chỗ để xem. */
export function shortcutOf(event: Pick<AdminEventRow, 'status' | 'startAt' | 'eventType' | 'postponedAt' | 'expectedCount' | 'attendanceFinalizedAt'>, now = new Date()): Shortcut | null {
  if (event.status === 'DRAFT') return null
  const seats = event.expectedCount === null
  if (seats && event.eventType === CONTEST_TYPE) return { label: 'Xem thí sinh', icon: 'group', tab: 'registrations' }
  if (event.attendanceFinalizedAt) return { label: 'Tổng kết', icon: 'summarize', tab: 'summary' }
  const days = daysUntil(event.startAt, now)
  if (!event.postponedAt && days <= 0) return { label: 'Điểm danh', icon: 'qr_code_2', tab: 'attendance' }
  if (!event.postponedAt && days <= 3) return { label: 'Chuẩn bị', icon: 'checklist', tab: 'prep' }
  return seats ? { label: 'Xem ai giữ chỗ', icon: 'group', tab: 'registrations' } : null
}

type Moment = Pick<AdminEventRow, 'status' | 'startAt' | 'endAt' | 'postponedAt' | 'publishRequestedAt' | 'eventType' | 'registrationOpensAt' | 'registrationClosesAt'> & Partial<Pick<AdminEvent, 'attendanceFinalizedAt'>>
export type Tone = 'red' | 'gold' | 'blue' | 'plain'

/** Nhãn thời điểm: "Hôm nay", "Còn 3 ngày", "Đang hoãn"... */
export function momentLabel(event: Moment, now = new Date()): { text: string; tone: Tone } {
  if (event.status === 'DRAFT') return event.publishRequestedAt ? { text: 'Chờ duyệt', tone: 'gold' } : { text: 'Bản nháp', tone: 'gold' }
  if (event.status === 'CANCELLED') return { text: 'Đã hủy', tone: 'red' }
  if (event.status === 'ARCHIVED') return { text: 'Đã lưu trữ', tone: 'plain' }
  if (event.postponedAt) return { text: 'Đang hoãn', tone: 'gold' }
  if (event.attendanceFinalizedAt) return { text: 'Đã chốt', tone: 'blue' }
  if (event.status === 'ENDED' || new Date(event.endAt) < now) return { text: 'Đã xong', tone: 'plain' }
  if (new Date(event.startAt) <= now) return { text: 'Đang diễn ra', tone: 'red' }
  const days = daysUntil(event.startAt, now)
  if (event.eventType === CONTEST_TYPE && days > 3 && isTaking(event, now)) return { text: 'Đang nhận đăng ký', tone: 'blue' }
  if (days === 0) return { text: 'Hôm nay', tone: 'red' }
  if (days === 1) return { text: 'Ngày mai', tone: 'gold' }
  return { text: `Còn ${days} ngày`, tone: days <= 3 ? 'gold' : 'blue' }
}

const isTaking = (event: Moment, now: Date) =>
  (!event.registrationOpensAt || new Date(event.registrationOpensAt) <= now) && (!event.registrationClosesAt || new Date(event.registrationClosesAt) >= now)

/** Tên ban lưu có khi kèm chữ "Ban", có khi không; không có ban là buổi của cả CLB. */
export const departmentText = (name: string | undefined) => (name ? `Ban ${name.replace(/^Ban /, '')}` : 'Cả CLB')

export const lowerFirst = (text: string) => (text.startsWith('Chủ Nhật') ? text.replace('Chủ Nhật', 'chủ nhật') : text.charAt(0).toLowerCase() + text.slice(1))

/** Hạ chữ đầu của lý do khi nối vào giữa câu, trừ tên riêng và chữ viết tắt. */
export const midSentence = (text: string) => (/^\p{Lu}\p{Ll}*\s+[\p{Ll}\d]/u.test(text) ? lowerFirst(text) : text)

const placeClause = (event: Placed) => (event.location ? ` tại ${event.location}` : event.onlineUrl || event.isOnline ? ' online' : '')

/** Tin mời gửi nhóm Zalo khi buổi vừa công bố. */
export const inviteText = (event: Pick<AdminEvent, 'title' | 'startAt' | 'location' | 'onlineUrl'>, link: string, needsSeat: boolean) =>
  `${formatWeekday(event.startAt)} lúc ${formatTime(event.startAt)}, tụi mình có ${event.title}${placeClause(event)} nha cả nhà. ${needsSeat ? 'Mọi người giữ chỗ tại đây' : 'Mọi người xem thêm tại đây'}: ${link}`

type Changed = Pick<AdminEvent, 'title' | 'status' | 'startAt' | 'endAt' | 'location' | 'onlineUrl' | 'postponedAt' | 'previousStartAt' | 'cancelReason' | 'qualifierStartAt'> & Partial<Pick<AdminEvent, 'lastChange'>>

/** Lần đổi lịch gần nhất đổi những gì. Buổi cũ chưa ghi lại chuyện này thì đoán theo giờ cũ. */
const changeOf = ({ lastChange, previousStartAt }: Changed) => lastChange ?? { startAt: previousStartAt !== null, endAt: false, place: previousStartAt === null, link: false, qualifier: false }

/** Tin báo thay đổi mới nhất của buổi: hủy, hoãn, đổi giờ, đổi chỗ, đổi link họp, đổi giờ sơ loại. Tin nào cũng nói giờ hiện tại. */
export function changeText(event: Changed) {
  if (event.status === 'CANCELLED') return cancelText(event.title, event.startAt, event.cancelReason ?? '')
  if (event.postponedAt) return postponeText(event.title, event.startAt)
  const change = changeOf(event)
  const day = lowerFirst(formatWeekday(event.startAt))
  const start = `${formatTime(event.startAt)} ${day}`
  // Cuộc thi có hai vòng thì giờ của buổi là giờ chung kết.
  const name = event.qualifierStartAt ? `Chung kết ${event.title}` : event.title
  const where = event.location ? ` ở ${placeText(event)}` : event.onlineUrl ? ' online' : ''
  const moved = ` chuyển sang ${event.location ? placeText(event) : event.onlineUrl ? 'online' : 'chỗ mới'}`
  const end = formatWeekday(event.endAt) === formatWeekday(event.startAt) ? formatTime(event.endAt) : `${formatTime(event.endAt)} ${lowerFirst(formatWeekday(event.endAt))}`
  const main = change.startAt
    ? `${name} đổi sang ${start}${change.place ? ` và${moved}` : where && `, vẫn diễn ra${where}`} nhé.`
    : change.endAt
      ? `${name} đổi giờ kết thúc sang ${end}${change.place ? ` và${moved}` : ''}, vẫn bắt đầu lúc ${start}${change.place ? '' : where} nhé.`
      : change.place
        ? `${name} ${day} lúc ${formatTime(event.startAt)}${moved} nhé.`
        : ''
  const { qualifierStartAt } = event
  const qualifier = change.qualifier && (qualifierStartAt ? `Sơ loại ${event.title} diễn ra lúc ${formatTime(qualifierStartAt)} ${lowerFirst(formatWeekday(qualifierStartAt))} nhé.` : `${event.title} không còn vòng sơ loại nhé.`)
  const linkNews = event.onlineUrl ? 'có link họp mới' : 'không họp online nữa'
  const link = change.link && (main ? `Buổi này cũng ${linkNews} nhé.` : `${name} ${day} lúc ${formatTime(event.startAt)} ${linkNews} nhé.`)
  return [main, qualifier, link].filter(Boolean).join(' ') || `${name} vẫn diễn ra như lịch cũ, lúc ${start}${where} nhé.`
}

export const postponeText = (title: string, startAt: string) =>
  `${title} ${lowerFirst(formatWeekday(startAt))} xin tạm hoãn nhé. Chỗ của bạn vẫn được giữ nguyên, khi có ngày mới tụi mình sẽ báo ngay.`

export const cancelText = (title: string, startAt: string, reason: string) =>
  `${title} ${lowerFirst(formatWeekday(startAt))} xin phép hủy${reason.trim() ? ` vì ${midSentence(reason.trim().replace(/\.$/, ''))}` : ''}. Hẹn gặp mọi người ở buổi khác nhé.`

/** Tiêu đề hộp báo cho người đã giữ chỗ. */
export function changeTitle(event: Changed) {
  if (event.status === 'CANCELLED') return 'Buổi đã hủy'
  if (event.postponedAt) return 'Buổi đang tạm hoãn'
  const change = changeOf(event)
  if (change.startAt) {
    const sameDay = event.previousStartAt && formatWeekday(event.previousStartAt) === formatWeekday(event.startAt)
    return `Đã đổi sang ${sameDay ? formatTime(event.startAt) : lowerFirst(formatWeekday(event.startAt))}`
  }
  if (change.endAt) return change.place ? 'Đã đổi giờ kết thúc và địa điểm' : 'Đã đổi giờ kết thúc'
  if (change.place) return 'Đã đổi địa điểm'
  if (change.qualifier) return 'Đã đổi giờ sơ loại'
  return change.link ? 'Đã đổi link họp' : 'Buổi vẫn diễn ra như lịch cũ'
}

/** Khách chưa được báo chuyện gì, nối sau "chưa được báo". */
export function changeNews(event: Changed) {
  if (event.status === 'CANCELLED') return 'là buổi này đã hủy'
  if (event.postponedAt) return 'là buổi này đang hoãn'
  const change = changeOf(event)
  const news = [change.startAt ? 'giờ' : change.endAt && 'giờ kết thúc', change.place && 'chỗ', change.qualifier && 'giờ sơ loại', change.link && 'link họp'].filter(Boolean)
  return news.length > 0 ? `${news.join(' và ')} mới` : 'là buổi này vẫn diễn ra như lịch cũ'
}

/** Ai được công bố, khôi phục buổi: buổi trong ban thì trưởng ban, còn lại chỉ Ban Chủ nhiệm. API kiểm lại. */
export const canDecide = (user: Me | null, event: Pick<AdminEvent, 'audience'>) => event.audience === 'DEPARTMENT' || hasRole(user, 'BOARD')

const RESTORE_MS = 30 * 86_400_000

/** Số ngày còn khôi phục được buổi đã hủy; hết hạn, hoặc không rõ ngày hủy, thì null. API kiểm lại. */
export function restoreDaysLeft(event: Pick<AdminEvent, 'status' | 'cancelledAt'>, now = new Date()) {
  if (event.status !== 'CANCELLED' || !event.cancelledAt) return null
  const until = new Date(new Date(event.cancelledAt).getTime() + RESTORE_MS)
  return until > now ? daysUntil(until, now) : null
}
