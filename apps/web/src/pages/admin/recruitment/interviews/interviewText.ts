import { formatDayMonth, formatTime, formatWeekday, toVnDatetimeInput, vnParts } from '../../../../lib/format'
import { daysUntil } from '../../../../lib/vnTime'
import type { ApplicationInterview, InterviewItem, InterviewRecommendation, InterviewSheet } from '../../../recruitment/types'
import type { MovableApplication } from '../ScheduleDialog'
import { capitalize, departmentLabel, fullTimeLabel, givenName, inWords, shortName } from '../board'

export const MINUTE = 60_000
/** Không gợi ý ca bắt đầu từ giờ này trở đi. */
const LAST_HOUR = 21

const sameDay = (a: string | Date, b: string | Date) => toVnDatetimeInput(a).slice(0, 10) === toVnDatetimeInput(b).slice(0, 10)
const unique = (values: string[]) => [...new Set(values)]

/** "Minh Anh, An Khang" */
export const interviewerNames = (sheets: InterviewSheet[]) => sheets.map(({ interviewer }) => shortName(interviewer.fullName)).join(', ')

/** "Minh Anh và An Khang" */
export function joinNames(fullNames: string[]) {
  const names = fullNames.map(shortName)
  return names.length > 1 ? `${names.slice(0, -1).join(', ')} và ${names.at(-1)}` : (names[0] ?? '')
}

type Place = Pick<ApplicationInterview, 'mode' | 'location' | 'onlineUrl'>
export const placeLabel = ({ mode, location }: Place) => (mode === 'ONLINE' ? 'online' : (location ?? 'chưa ghi chỗ gặp'))

/** Xếp ca theo ngày, giữ thứ tự đang có. */
export function groupByDay<T extends { startAt: string }>(items: T[]): T[][] {
  const days = new Map<string, T[]>()
  for (const item of items) {
    const key = toVnDatetimeInput(item.startAt).slice(0, 10)
    days.set(key, [...(days.get(key) ?? []), item])
  }
  return [...days.values()]
}

/** Dòng cạnh tên ngày: cả ngày cùng một chỗ gặp thì nói một lần, khác nhau thì null và từng ca tự ghi. */
export function dayNote(items: InterviewItem[], done = false): { icon: string; text: string } | null {
  const places = unique(items.map(placeLabel))
  const place = places.length === 1 ? places[0]! : null
  const online = place === 'online'
  const icon = online ? 'videocam' : 'location_on'
  if (done) return place ? { icon, text: `Đã xong, ${place}` } : { icon: 'check_circle', text: 'Đã xong' }
  if (!place) return null
  const minutes = unique(items.map(({ startAt, endAt }) => String((Date.parse(endAt) - Date.parse(startAt)) / MINUTE)))
  return { icon, text: online ? `Online${minutes.length === 1 ? `, mỗi ca ${minutes[0]} phút` : ''}` : `Gặp tại ${place}` }
}

/** Gom các ca trùng nhau vào một nhóm, đặt ở chỗ của ca sớm nhất; ca không trùng là nhóm một ca. */
export function clashGroups(items: InterviewItem[]): InterviewItem[][] {
  const used = new Set<string>()
  return items.flatMap((first) => {
    if (used.has(first.id)) return []
    const group = [first]
    used.add(first.id)
    for (const { clash } of group) {
      for (const item of items) {
        if (!clash?.with.includes(item.id) || used.has(item.id)) continue
        used.add(item.id)
        group.push(item)
      }
    }
    return [group.sort((a, b) => a.startAt.localeCompare(b.startAt))]
  })
}

/** "Trùng giờ: hai bạn cùng hẹn 18:30" */
export function clashTitle(group: InterviewItem[]) {
  const people = unique(group.flatMap(({ clash }) => clash?.people ?? []))
  const head = people.length > 0 ? 'Trùng giờ' : 'Trùng phòng'
  if (group.length === 1) return `${head}: ${people.length > 0 ? joinNames(people) : capitalize(placeLabel(group[0]!))} đã có ca khác lúc này`
  const times = unique(group.map(({ startAt }) => formatTime(startAt)))
  return times.length === 1 ? `${head}: ${inWords(group.length)} bạn cùng hẹn ${times[0]}` : `${head}: các ca ${times.join(', ')} đang chồng lên nhau`
}

/** Ca nên dời trong nhóm trùng: ưu tiên bạn chưa được nhắn, rồi tới ca sau cùng. Sang ngày khác mới rảnh thì không gợi ý. */
export function clashMove(group: InterviewItem[]) {
  const item = group.findLast(({ invitedAt }) => !invitedAt) ?? group.at(-1)
  return item?.clash && sameDay(item.clash.freeAt, item.startAt) ? { item, startAt: item.clash.freeAt } : null
}

/** Ca trống kế tiếp trong ngày, nối theo nhịp các ca đang có. Ngày đang có ca trùng thì dời ca trước đã. */
export function freeSlot(items: InterviewItem[], now = new Date()) {
  if (items.some(({ clash }) => clash)) return null
  for (const like of items) {
    const start = Date.parse(like.endAt)
    const end = start + start - Date.parse(like.startAt)
    const taken = items.some((item) => Date.parse(item.startAt) < end && start < Date.parse(item.endAt))
    if (!taken && start > now.getTime() && sameDay(like.endAt, like.startAt) && vnParts(like.endAt).hour < LAST_HOUR) return { startAt: like.endAt, like }
  }
  return null
}

/** Nhãn đã nhắn hay chưa của một ca sắp tới. */
export function inviteState({ rescheduleRequest, invitedAt, previousStartAt }: Pick<ApplicationInterview, 'rescheduleRequest' | 'invitedAt' | 'previousStartAt'>) {
  if (rescheduleRequest) return { label: 'Xin đổi giờ', badge: '!bg-apc-gold !text-ink' }
  if (invitedAt) return { label: 'Đã nhắn', badge: 'admin-badge-blue' }
  if (previousStartAt) return { label: 'Cần nhắn lại', badge: 'admin-badge-gold' }
  return { label: 'Chưa nhắn', badge: '!text-ink' }
}

/** "Đổi từ 19:00, cần nhắn lại"; khác ngày thì ghi cả ngày cũ. */
export const movedFrom = (previousStartAt: string, startAt: string) =>
  `Đổi từ ${sameDay(previousStartAt, startAt) ? formatTime(previousStartAt) : fullTimeLabel(previousStartAt)}, cần nhắn lại`

/** Giá trị các mục tự điền trong lời mời, để xem trước ngay lúc soạn. Lúc gửi máy chủ tự điền lại. */
export function inviteValues(application: Pick<MovableApplication, 'applicantName' | 'desiredDepartment' | 'replyDueAt'>, startAt: string | null, place: Place, interviewers: string[]) {
  return {
    Tên: givenName(application.applicantName),
    'Giờ hẹn': startAt && fullTimeLabel(startAt),
    'Địa điểm hoặc link': place.mode === 'ONLINE' ? place.onlineUrl && `online: ${place.onlineUrl}` : place.location,
    'Người phỏng vấn': joinNames(interviewers),
    Ban: application.desiredDepartment && `Ban ${departmentLabel(application.desiredDepartment)}`,
    'Hạn trả lời': application.replyDueAt && formatWeekday(application.replyDueAt).replace(/^Thứ/, 'thứ'),
  }
}

export const RECOMMENDATIONS: readonly { value: InterviewRecommendation; label: string; icon: string; badge: string }[] = [
  { value: 'YES', label: 'Nên nhận', icon: 'thumb_up', badge: '!bg-apc-blue !text-paper' },
  { value: 'UNSURE', label: 'Phân vân', icon: 'contrast', badge: 'admin-badge-gold' },
  { value: 'NO', label: 'Không', icon: 'thumb_down', badge: 'admin-badge-red' },
]

/** Nhãn số phiếu của một ca đã xong. */
export function sheetCount(sheets: InterviewSheet[]) {
  const missing = sheets.filter(({ submittedAt }) => !submittedAt).length
  return missing > 0 ? { label: `Thiếu ${missing} phiếu`, badge: 'admin-badge-gold' } : { label: `${sheets.length} phiếu`, badge: '!bg-paper !text-ink' }
}

/** Câu tóm tắt dưới các phiếu. */
export function sheetsSummary(sheets: InterviewSheet[], viewerId: string | undefined) {
  if (sheets.length === 0) return 'Ca này chưa có ai ghi phiếu.'
  if (sheets.some(({ interviewerId, submittedAt }) => interviewerId === viewerId && !submittedAt)) return 'Bạn chưa ghi phiếu. Sau khi lưu phiếu của mình, bạn sẽ xem được phiếu của người khác.'
  const waiting = sheets.filter(({ submittedAt }) => !submittedAt)
  if (waiting.length > 0) return `Còn thiếu phiếu của ${joinNames(waiting.map(({ interviewer }) => interviewer.fullName))}, bạn chờ thêm chút rồi hãy chốt nhé.`
  const votes = unique(sheets.map(({ recommendation }) => recommendation ?? ''))
  const count = capitalize(inWords(sheets.length))
  if (votes.length > 1) return `${count} phiếu đang đánh giá khác nhau, các bạn trao đổi thêm một chút rồi hãy chốt nhé.`
  if (sheets.length === 1) return ''
  return { YES: `${count} phiếu đều nên nhận.`, UNSURE: `${count} phiếu đều còn phân vân, các bạn trao đổi thêm một chút rồi hãy chốt nhé.`, NO: `${count} phiếu đều không nhận.` }[votes[0] as InterviewRecommendation] ?? ''
}

/** Ca của người đang xem: ca chưa xong, và ca hôm nay mà mình chưa ghi phiếu. Xếp theo ngày. */
export function myShifts(items: InterviewItem[], viewerId: string | undefined, now = new Date()) {
  return groupByDay(
    items.filter(({ status, startAt, endAt, assessments }) => {
      const mine = assessments.find(({ interviewerId }) => interviewerId === viewerId)
      return status === 'SCHEDULED' && mine && !mine.submittedAt && (new Date(endAt) > now || daysUntil(startAt, now) === 0)
    }),
  )
}

/** "Tối nay có 3 bạn", "Ngày mai có 1 bạn", "Thứ Năm 24/12 có 2 bạn" */
export function shiftsTitle(items: InterviewItem[], now = new Date()) {
  const days = daysUntil(items[0]!.startAt, now)
  const evening = items.every(({ startAt }) => vnParts(startAt).hour >= 18)
  const when = days === 0 ? (evening ? 'Tối nay' : 'Hôm nay') : days === 1 ? (evening ? 'Tối mai' : 'Ngày mai') : formatWeekday(items[0]!.startAt)
  return `${when} có ${items.length} bạn`
}

/** "Còn 10 phút", "Còn 3 giờ"; ca của ngày khác thì ghi ngày. */
export function countdown({ startAt, endAt }: Pick<ApplicationInterview, 'startAt' | 'endAt'>, now = new Date()) {
  const minutes = Math.ceil((Date.parse(startAt) - now.getTime()) / MINUTE)
  if (new Date(endAt) <= now) return 'Bạn chưa ghi phiếu'
  if (minutes <= 0) return 'Đang diễn ra'
  if (minutes < 60) return `Còn ${minutes} phút`
  const days = daysUntil(startAt, now)
  return days === 0 ? `Còn ${Math.floor(minutes / 60)} giờ` : days === 1 ? 'Ngày mai' : formatDayMonth(startAt)
}
