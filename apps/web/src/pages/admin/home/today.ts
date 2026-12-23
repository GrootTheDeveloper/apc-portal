// Kiểu của GET /admin/today và cách viết từng loại việc thành một dòng. Hàm thuần để test được.
import { formatTime } from '../../../lib/format'
import { adminPageReady } from '../../../lib/menu'
import { daysUntil } from '../../../lib/vnTime'
import { capitalize, dayLabel, dayMonth, weekday, weekdayDate } from '../../../lib/when'
import { type ManagedRole, ROLE_LABEL } from '../accounts/accountTypes'
import { lowerFirst } from '../events/eventText'
import { givenName, shortName } from '../recruitment/board'

export type TodayEvent = {
  id: string
  title: string
  eventType: string
  startAt: string
  endAt: string
  location: string | null
  isOnline: boolean
  capacity: number | null
  registeredCount: number
  needsSeat: boolean
  lead: { id: string; fullName: string } | null
}
export type TodayPerson = { id: string; fullName: string; avatarUrl: string | null; cohort: string | null; joinedAt: string | null; isManager: boolean; isPaused: boolean; isNew: boolean; neverSignedIn: boolean }
/** `own` sai là sự kiện của ban khác, ban mình góp người; `part` là phần việc của người đó. */
export type TodayUpcoming = { id: string; title: string; startAt: string; location: string | null; isOnline: boolean; own: boolean; part: string | null }

type FirstEvent = { id: string; title: string; startAt: string }
export type TodayTask = { count: number; dueAt: string | null } & (
  | { kind: 'FINALIZE'; first: FirstEvent }
  | { kind: 'APPLICATIONS'; roundId: string; year: number; wholeRound: boolean }
  | { kind: 'RESULTS'; roundId: string; year: number; reschedules: number; undecided: number; untold: number; joined: number }
  | { kind: 'INTERVIEWS'; slots: { startAt: string; name: string }[] }
  | { kind: 'DATA_REQUESTS'; firstId: string }
  | { kind: 'APPEALS'; first: { id: string; title: string }; names: string[] }
  | { kind: 'PROPOSALS'; first: FirstEvent & { returned: boolean } }
  | { kind: 'POSTS'; first: { id: string; title: string }; names: string[] }
  | { kind: 'EVENT_DRAFTS'; first: FirstEvent & { requested: boolean } }
  | { kind: 'MAIL'; failedMails: number; assets: string[] }
  | { kind: 'ROLES'; first: { userId: string; name: string; role: ManagedRole } }
  | { kind: 'REVIEWS'; total: number }
  | { kind: 'ACHIEVEMENTS'; names: string[] }
  | { kind: 'NEVER_SIGNED_IN'; first: { id: string; name: string; phoneNumber: string | null }; names: string[] }
  | { kind: 'FOLLOW_UPS' | 'DECISIONS' | 'LOCKED'; names: string[] }
)

export type Today = {
  live: TodayEvent[]
  next: TodayEvent | null
  tasks: TodayTask[]
  /** chỉ có khi người xem là trưởng ban */
  department: { names: string[]; people: { total: number; items: TodayPerson[] }; upcoming: TodayUpcoming[] } | null
  /** các nguồn việc đang lỗi */
  failed: string[]
}

/** Một dòng việc đã viết thành chữ. `phoneNote` thay cho `note` và `due` trên điện thoại. */
export type TaskLine = {
  kind: TodayTask['kind']
  icon: string
  count: number
  title: string
  note: string
  phoneNote?: string
  due?: { text: string; urgent: boolean }
  /** thay câu `note` bằng các link, mỗi link một chỗ xử lý */
  links?: { text: string; to: string | null }[]
  progress?: { done: number; total: number }
  action?: { label: string; phoneLabel?: string; icon?: string; to: string }
  zalo?: { phone: string; text: string }
}

/** "Mai Chi", "Mai Chi và Khánh Vân", "Mai Chi, Khánh Vân và 2 bạn nữa" */
export function namesText(names: string[]) {
  const [first = '', second, ...rest] = names.map(shortName)
  if (!second) return first
  return rest.length === 0 ? `${first} và ${second}` : `${first}, ${second} và ${rest.length} bạn nữa`
}

const andMore = (text: string, count: number, unit: string) => (count > 1 ? `${text} và ${count - 1} ${unit} nữa` : text)

function dueLabel(dueAt: string, now: Date) {
  const days = daysUntil(dueAt, now)
  if (days <= 0) return { text: days < 0 ? 'Quá hạn' : 'Hôm nay', urgent: true }
  return { text: days === 1 ? 'Ngày mai' : `Còn ${days} ngày`, urgent: false }
}

/** "Thứ Tư từ 18:00 có 3 bạn và thứ Năm lúc 18:00 có Hà Vy" */
function interviewDays(slots: { startAt: string; name: string }[]) {
  const days = new Map<string, typeof slots>()
  for (const slot of slots) days.set(dayMonth(slot.startAt), [...(days.get(dayMonth(slot.startAt)) ?? []), slot])
  const texts = [...days.values()].map((items) => {
    const first = items[0]!
    return items.length > 1 ? `${weekday(first.startAt)} từ ${formatTime(first.startAt)} có ${items.length} bạn` : `${weekday(first.startAt)} lúc ${formatTime(first.startAt)} có ${shortName(first.name)}`
  })
  const dates = [...days.keys()]
  return {
    dates: dates.length > 2 ? `từ ${dates[0]} tới ${dates.at(-1)}` : `ngày ${dates.join(' và ')}`,
    detail: capitalize(texts.length > 2 ? `${texts[0]}, ${texts[1]} và ${texts.length - 2} ngày nữa` : texts.join(' và ')),
  }
}

type Reader = {
  /** tên ban khi người xem là trưởng ban; trống là xem cả CLB */
  departments?: string[]
  now?: Date
  /** trưởng ban được tự đăng bài lên web */
  canPublish?: boolean
  /** trang đích đã làm xong chưa */
  ready?: (to: string) => boolean
}

/** Viết một việc thành một dòng; null khi chưa có trang để xử lý việc đó. */
export function taskLine(task: TodayTask, { departments, now = new Date(), canPublish = false, ready = adminPageReady }: Reader = {}): TaskLine | null {
  const { kind, count } = task
  const due = task.dueAt ? dueLabel(task.dueAt, now) : undefined
  /** Trưởng ban thấy icon thay cho ô số nên con số nằm trong tiêu đề. */
  const title = (club: string, department: string) => (departments ? department : club)
  const base = { kind, count }
  switch (task.kind) {
    case 'FINALIZE': {
      const events = andMore(`${task.first.title} ngày ${dayMonth(task.first.startAt)}`, count, 'sự kiện')
      const withDue = `${events}, ${due!.text === 'Quá hạn' ? 'đã quá hạn' : 'chốt trong hôm nay'}`
      return {
        ...base,
        icon: 'fact_check',
        title: title('Buổi chưa chốt điểm danh', count > 1 ? `${count} buổi chưa chốt điểm danh` : 'Buổi chưa chốt điểm danh'),
        note: departments ? withDue : events,
        phoneNote: withDue,
        due: due!,
        action: { label: 'Chốt buổi', to: `/admin/events/${task.first.id}/attendance` },
      }
    }
    case 'APPLICATIONS': {
      const waited = -daysUntil(task.dueAt!, now)
      const to = `/admin/recruitment?${new URLSearchParams({ year: String(task.year), roundId: task.roundId })}`
      const urgent = { text: waited > 0 ? `Chờ ${waited} ngày` : 'Hôm nay', urgent: true }
      const since = waited > 0 ? `Đơn chờ lâu nhất nộp ${weekdayDate(task.dueAt!)}` : count === 1 ? 'Đơn nộp hôm nay' : `Cả ${count === 2 ? 'hai' : count} đơn nộp hôm nay`
      if (!departments) return { ...base, icon: 'description', title: 'Đơn mới chưa ai xem', note: since, phoneNote: urgent.text, due: urgent, action: { label: 'Xét đơn', to } }
      return {
        ...base,
        icon: 'description',
        title: task.wholeRound ? `Đọc ${count} đơn mới` : `Đọc ${count} đơn xin vào ban mình`,
        note: `Hiện có ${count} bạn đang xin vào ${task.wholeRound ? 'CLB' : departments.join(', ')} và chưa có ai đọc đơn.`,
        phoneNote: since,
        due: urgent,
        action: { label: `Đọc ${count} đơn`, phoneLabel: 'Đọc đơn', icon: 'description', to },
      }
    }
    case 'INTERVIEWS': {
      const { dates, detail } = interviewDays(task.slots)
      return { ...base, icon: 'event', title: `Lịch phỏng vấn ${dates}`, note: `${detail}. Bạn là người phỏng vấn.`, phoneNote: 'Bạn là người phỏng vấn', due: due!, action: { label: 'Mở lịch', phoneLabel: 'Mở', ...(departments && { icon: 'event' }), to: '/admin/recruitment?tab=interviews' } }
    }
    case 'RESULTS': {
      const to = (tab: string) => `/admin/recruitment?${new URLSearchParams({ year: String(task.year), roundId: task.roundId, tab })}`
      const links = [
        { count: task.reschedules, text: 'bạn xin đổi giờ phỏng vấn', to: to('interviews') },
        { count: task.joined, text: 'bạn chờ tạo tài khoản', to: to('results') },
        { count: task.undecided, text: 'bạn phỏng vấn xong chưa chốt', to: to('results') },
        { count: task.untold, text: 'bạn chưa được báo kết quả', to: to('results') },
      ].flatMap((step) => (step.count > 0 ? [{ text: `${step.count} ${step.text}`, to: step.to }] : []))
      return { ...base, icon: 'how_to_reg', title: 'Các bạn ứng tuyển đang chờ', note: links.map((link) => link.text).join(', '), links, ...(due && { due }), action: { label: 'Mở', to: links[0]!.to } }
    }
    case 'DATA_REQUESTS':
      return {
        ...base,
        icon: 'shield_person',
        title: 'Yêu cầu về dữ liệu cá nhân',
        note: due!.text === 'Quá hạn' ? 'Có yêu cầu đã quá hạn trả lời' : `Hạn gần nhất ${due!.text === 'Hôm nay' ? 'là hôm nay' : lowerFirst(due!.text)}`,
        phoneNote: due!.text,
        due: due!,
        action: { label: 'Xem', to: count === 1 ? `/admin/data-requests/${task.firstId}` : '/admin/data-requests' },
      }
    case 'APPEALS':
      return {
        ...base,
        icon: 'how_to_reg',
        title: 'Báo bị ghi vắng nhầm',
        note: `${namesText(task.names)} chờ bạn xem lại, buổi ${task.first.title}`,
        phoneNote: `${namesText(task.names)} chờ bạn xem lại`,
        action: { label: 'Xem', to: `/admin/events/${task.first.id}/attendance` },
      }
    case 'PROPOSALS': {
      const days = daysUntil(task.first.startAt, now)
      const left = days <= 0 ? 'diễn ra hôm nay' : days === 1 ? 'ngày mai là tới buổi' : `còn ${days} ngày nữa tới buổi`
      const club = task.first.returned && count === 1 ? 'Tờ trình bị trả lại' : 'Tờ trình chưa nộp'
      return {
        ...base,
        icon: 'draft',
        title: title(club, count > 1 ? `${count} tờ trình chưa nộp` : club),
        note: count > 1 ? andMore(task.first.title, count, 'sự kiện') : `${task.first.title}, ${left}`,
        phoneNote: due!.text,
        due: due!,
        action: { label: 'Mở', to: `/admin/events/${task.first.id}${ready('/admin/events/:id/prep') ? '/prep' : ''}` },
      }
    }
    case 'POSTS':
      return {
        ...base,
        icon: 'edit_note',
        title: title('Bài chờ duyệt', `${count} bài chờ bạn đọc lại`),
        note: departments && count === 1 ? `${namesText(task.names)} đã viết bài “${task.first.title}”${canPublish ? ', khi bạn đăng thì bài sẽ được đưa lên web' : ''}.` : `${namesText(task.names)} viết`,
        phoneNote: departments ? `Do ${namesText(task.names)} viết` : namesText(task.names),
        action: { label: title('Xem', canPublish ? 'Đọc và đăng' : 'Đọc bài'), ...(departments && canPublish && { phoneLabel: 'Đọc bài', icon: 'publish' }), to: count === 1 ? `/admin/content/posts/${task.first.id}` : '/admin/content/posts?view=review' },
      }
    case 'EVENT_DRAFTS':
      return {
        ...base,
        icon: 'event_note',
        title: title('Sự kiện nháp', `${count} sự kiện nháp`),
        note: `${task.first.title} ${task.first.requested ? 'đang chờ bạn duyệt' : 'chưa được đưa lên web'}${count > 1 ? `, cùng ${count - 1} bản nháp khác` : ''}`,
        action: { label: 'Xem', to: count === 1 ? `/admin/events/${task.first.id}` : '/admin/events?view=draft' },
      }
    case 'FOLLOW_UPS':
      return { ...base, icon: 'waving_hand', title: title('Các bạn cần hỏi thăm', `${count} bạn cần hỏi thăm`), note: namesText(task.names), action: { label: 'Xem', to: '/admin/members?view=followup' } }
    case 'MAIL': {
      const domain = task.assets.some((name) => /^tên miền/i.test(name))
      const assets = '/admin/shared-assets'
      const links = [
        ...(task.failedMails > 0 ? [{ text: `${task.failedMails} thư chưa tới nơi`, to: '/admin/email-deliveries?group=failed' }] : []),
        ...(due ? [{ text: `${domain && task.assets.length === 1 ? 'tên miền' : andMore(lowerFirst(task.assets[0]!), task.assets.length, 'món')} ${lowerFirst(due.text)}`, to: ready(assets) ? assets : null }] : []),
      ]
      const to = links.find((link) => link.to)?.to
      return {
        ...base,
        icon: 'mail',
        title: [...(task.failedMails > 0 ? ['Thư'] : []), ...(due ? [domain ? 'tên miền' : 'đồ dùng chung'] : [])].join(' và ').replace(/^./, (first) => first.toUpperCase()),
        note: links.map((link) => link.text).join(', '),
        links,
        ...(due && { due }),
        ...(to && { action: { label: 'Xem', to } }),
      }
    }
    case 'ROLES':
      return {
        ...base,
        icon: 'manage_accounts',
        title: 'Vai sắp hết hạn',
        note: `${shortName(task.first.name)}: ${ROLE_LABEL[task.first.role]}${count > 1 ? `, cùng ${count - 1} vai khác` : ''}`,
        phoneNote: `${shortName(task.first.name)}, ${lowerFirst(due!.text)}`,
        due: due!,
        action: { label: 'Xem', to: count === 1 ? `/admin/accounts/${task.first.userId}/roles` : '/admin/access-control' },
      }
    case 'DECISIONS':
      return { ...base, icon: 'admin_panel_settings', title: 'Phân quyền chờ bạn duyệt', note: `Cho ${namesText(task.names)}`, action: { label: 'Xem', to: '/admin/access-control' } }
    case 'LOCKED':
      return { ...base, icon: 'lock', title: 'Tài khoản đang bị khóa', note: namesText(task.names), action: { label: 'Xem', to: '/admin/accounts?status=help' } }
    case 'REVIEWS': {
      if (!ready('/admin/reviews')) return null
      const done = task.total - count
      return { ...base, icon: 'workspace_premium', title: `Còn ${count} bạn cần đánh giá học kỳ`, note: `đã xong ${done} trên ${task.total}`, phoneNote: `Đã xong ${done} trên ${task.total}`, progress: { done, total: task.total }, action: { label: 'Đánh giá tiếp', phoneLabel: 'Đánh giá', to: '/admin/reviews' } }
    }
    case 'ACHIEVEMENTS':
      return {
        ...base,
        icon: 'workspace_premium',
        title: title('Giải chờ xác nhận', `${count} giải chờ xác nhận`),
        note: `Của ${namesText(task.names)}`,
        action: { label: 'Xem', to: '/admin/members/achievements' },
      }
    case 'NEVER_SIGNED_IN': {
      const { id, name, phoneNumber } = task.first
      const icon = 'waving_hand'
      if (count > 1) return { ...base, icon, title: `${count} bạn chưa đăng nhập Portal lần nào`, note: `${namesText(task.names)}. Bạn nhắn hỏi xem các bạn đã nhận được mật khẩu tạm chưa nhé.`, phoneNote: namesText(task.names), action: { label: 'Xem', to: '/admin/members' } }
      return {
        ...base,
        icon,
        title: `${shortName(name)} chưa đăng nhập Portal lần nào`,
        note: 'Bạn nhắn hỏi xem bạn ấy đã nhận được mật khẩu tạm chưa nhé.',
        phoneNote: 'Nhắn hỏi bạn ấy nhé',
        ...(phoneNumber
          ? { zalo: { phone: phoneNumber, text: `Chào ${givenName(name)}, bạn đã nhận được mật khẩu tạm để vào APC Portal chưa? Nếu chưa vào được thì bạn nhắn mình nhé.` } }
          : { action: { label: 'Mở hồ sơ', to: `/admin/members/${id}` } }),
      }
    }
  }
}

const place = ({ location, isOnline }: { location: string | null; isOnline: boolean }) => location ?? (isOnline ? 'Online' : 'chưa có địa điểm')

/** "Tối nay lúc 18:30, Phòng 502"; đang diễn ra thì "Đang diễn ra, Phòng 502". */
export function liveWhen(event: TodayEvent, now = new Date()) {
  const when = new Date(event.startAt) <= now ? 'Đang diễn ra' : `${capitalize(dayLabel(event.startAt, now))} lúc ${formatTime(event.startAt)}`
  return `${when}, ${place(event)}`
}

/** "Đã có 36 trên 40 bạn giữ chỗ. Minh Anh phụ trách buổi này." */
export function liveNote(event: TodayEvent, viewerId: string | undefined) {
  const seats = !event.needsSeat ? 'Buổi này không cần giữ chỗ.' : event.registeredCount === 0 ? 'Chưa có bạn nào giữ chỗ.' : `Đã có ${event.registeredCount}${event.capacity === null ? '' : ` trên ${event.capacity}`} bạn giữ chỗ.`
  const lead = event.lead && `${event.lead.id === viewerId ? 'Bạn' : shortName(event.lead.fullName)} phụ trách buổi này.`
  return [seats, lead].filter(Boolean).join(' ')
}

/** Sự kiện hôm nay là dòng đầu trong danh sách việc của trưởng ban. */
export function liveLine(event: TodayEvent, now = new Date()): { title: string; note: string; phoneNote: string } {
  const started = new Date(event.startAt) <= now
  return {
    title: started ? 'Điểm danh buổi đang diễn ra' : `Điểm danh ${dayLabel(event.startAt, now)} lúc ${formatTime(event.startAt)}`,
    note: [event.title, place(event), ...(event.needsSeat ? [`${event.registeredCount} bạn đã giữ chỗ`] : [])].join(', '),
    phoneNote: `${event.title}, ${place(event)}`,
  }
}

/** "Thứ Sáu lúc 19:00, Phòng 502"; xa hơn sáu ngày thì kèm ngày. */
export function nextWhen(event: TodayEvent, now = new Date()) {
  const day = daysUntil(event.startAt, now) > 6 ? weekdayDate(event.startAt) : weekday(event.startAt)
  return `${capitalize(day)} lúc ${formatTime(event.startAt)}, ${place(event)}`
}
export const placeOf = place

/** Câu dưới tiêu đề của trưởng ban: việc gấp nhất là lúc nào. */
export function mostUrgent(live: TodayEvent | undefined, lines: TaskLine[], now = new Date()) {
  if (live) return new Date(live.startAt) <= now ? 'buổi của ban đang diễn ra' : `việc gấp nhất là vào ${dayLabel(live.startAt, now)}`
  const due = lines[0]?.due
  if (!due) return 'chưa có việc nào gấp'
  return due.text === 'Quá hạn' ? 'có việc đã quá hạn' : due.urgent ? 'có việc nên làm trong hôm nay' : `việc gấp nhất ${lowerFirst(due.text)}`
}

/** "Khóa 5, gia nhập hôm qua" */
export function personNote(person: TodayPerson, viewerId: string | undefined, now = new Date()) {
  if (person.isManager) return person.id === viewerId ? 'Trưởng ban (bạn)' : 'Trưởng ban'
  const days = person.isNew && person.joinedAt ? -daysUntil(person.joinedAt, now) : null
  const joined = days === null ? null : `gia nhập ${days <= 0 ? 'hôm nay' : days === 1 ? 'hôm qua' : `${days} ngày trước`}`
  return capitalize([person.cohort, joined, person.isPaused ? 'đang tạm nghỉ' : null].filter(Boolean).join(', '))
}
