// Form tạo và sửa sự kiện: đổi qua lại giữa ô nhập và dữ liệu của API, kiểm trước khi gửi. Các phép kiểm khớp
// eventCreateSchema của API; API vẫn kiểm lại và trả 422.

import { formatDayMonth, fromVnDatetimeInput, toVnDatetimeInput } from '../../../lib/format'
import { daysUntil } from '../../../lib/vnTime'
import { type AdminEvent, CONTEST_TYPE, type EventAudience, type EventQuestion } from './types'

/** Giá trị thô của các ô: ngày "2026-12-25", giờ "19:00", ngày giờ "2026-12-25T19:00" theo giờ Việt Nam; trống là "". */
export type EventFormValues = {
  audience: EventAudience
  title: string
  eventType: string
  date: string
  from: string
  to: string
  /** chỉ khi buổi kéo sang ngày khác */
  endDate: string
  format: 'onsite' | 'online' | 'both'
  location: string
  onlineUrl: string
  /** trống là không giới hạn; buổi nội bộ mà trống thì khỏi giữ chỗ */
  capacity: string
  description: string

  qualifierDate: string
  qualifierFrom: string
  qualifierTo: string

  coverImageUrl: string
  departmentId: string
  contactPoint: string
  speaker: string
  speakerNote: string
  /** giờ có mặt trong ngày diễn ra */
  arriveAt: string
  bringNote: string
  /** mỗi dòng một ý */
  agenda: string
  groupUrl: string
  mapUrl: string
  registrationOpensAt: string
  /** trống là nhận tới giờ bắt đầu; cuộc thi thì tới giờ sơ loại */
  registrationClosesAt: string
  questions: EventQuestion[]
  surveyEnabled: boolean
  guestCertificate: boolean
  seriesName: string
  partnerName: string
  partnerContribution: string
  partnerUrl: string
  partnerLogoUrl: string

  /** buổi đang sửa, đúng như lúc mở form; tạo mới thì null */
  saved: AdminEvent | null
}

export const emptyEventForm = (preset: Partial<EventFormValues> = {}): EventFormValues => ({
  audience: 'PUBLIC',
  title: '',
  eventType: 'Workshop',
  date: '',
  from: '',
  to: '',
  endDate: '',
  format: 'onsite',
  location: '',
  onlineUrl: '',
  capacity: '',
  description: '',
  qualifierDate: '',
  qualifierFrom: '',
  qualifierTo: '',
  coverImageUrl: '',
  departmentId: '',
  contactPoint: '',
  speaker: '',
  speakerNote: '',
  arriveAt: '',
  bringNote: '',
  agenda: '',
  groupUrl: '',
  mapUrl: '',
  registrationOpensAt: '',
  registrationClosesAt: '',
  questions: [],
  surveyEnabled: true,
  guestCertificate: false,
  seriesName: '',
  partnerName: '',
  partnerContribution: '',
  partnerUrl: '',
  partnerLogoUrl: '',
  saved: null,
  ...preset,
})

const dayOf = (value: string | null) => toVnDatetimeInput(value).slice(0, 10)
const timeOf = (value: string | null) => toVnDatetimeInput(value).slice(11)

export function toEventForm(event: AdminEvent): EventFormValues {
  const seatsUntil = event.qualifierStartAt ?? event.startAt
  return {
    audience: event.audience,
    title: event.title,
    eventType: event.eventType,
    date: dayOf(event.startAt),
    from: timeOf(event.startAt),
    to: timeOf(event.endAt),
    endDate: dayOf(event.endAt) === dayOf(event.startAt) ? '' : dayOf(event.endAt),
    format: event.onlineUrl ? (event.location ? 'both' : 'online') : 'onsite',
    location: event.location ?? '',
    onlineUrl: event.onlineUrl ?? '',
    capacity: event.capacity === null ? '' : String(event.capacity),
    description: event.description,
    qualifierDate: dayOf(event.qualifierStartAt),
    qualifierFrom: timeOf(event.qualifierStartAt),
    qualifierTo: timeOf(event.qualifierEndAt),
    coverImageUrl: event.coverImageUrl ?? '',
    departmentId: event.departmentId ?? '',
    contactPoint: event.contactPoint ?? '',
    speaker: event.speaker ?? '',
    speakerNote: event.speakerNote ?? '',
    arriveAt: timeOf(event.arriveAt),
    bringNote: event.bringNote ?? '',
    agenda: event.agenda.join('\n'),
    groupUrl: event.groupUrl ?? '',
    mapUrl: event.mapUrl ?? '',
    registrationOpensAt: toVnDatetimeInput(event.registrationOpensAt),
    registrationClosesAt: event.registrationClosesAt === seatsUntil ? '' : toVnDatetimeInput(event.registrationClosesAt),
    questions: event.questions,
    surveyEnabled: event.surveyEnabled,
    guestCertificate: event.guestCertificate,
    seriesName: event.seriesName ?? '',
    partnerName: event.partner?.name ?? '',
    partnerContribution: event.partner?.contribution ?? '',
    partnerUrl: event.partner?.url ?? '',
    partnerLogoUrl: event.partner?.logoUrl ?? '',
    saved: event,
  }
}

export const isContest = (values: Pick<EventFormValues, 'eventType'>) => values.eventType === CONTEST_TYPE
/** Hackathon hay kéo qua đêm; loại khác mà đã có ngày kết thúc riêng thì ô vẫn phải hiện, vì ngày đó vẫn được gửi. */
export const showsEndDate = (values: Pick<EventFormValues, 'eventType' | 'endDate'>) => values.eventType === 'Hackathon' || values.endDate !== ''
/** Buổi nội bộ không ghi số chỗ: ai cũng tới được, khỏi giữ chỗ. */
export const needsNoSeat = (event: { audience: EventAudience; capacity: string | number | null }) => event.audience !== 'PUBLIC' && (event.capacity === null || event.capacity === '')

/** Chuỗi trong ô số chỗ quy về giá trị của API; trống là null. */
export const capacityValue = (value: string) => (value.trim() ? Number(value) : null)

/** Ô ngày giờ ra dạng ISO; trống, hoặc gõ lố thành năm có năm chữ số, thì là "". */
export const isoOf = (value: string) => (/^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(value) ? fromVnDatetimeInput(value) : '')
const join = (date: string, time: string) => isoOf(`${date}T${time}`)

/** Các mốc giờ dạng ISO; chưa đủ ngày và giờ thì là "". */
export function eventTimes(values: EventFormValues) {
  const contest = isContest(values)
  return {
    startAt: join(values.date, values.from),
    endAt: join(values.endDate || values.date, values.to),
    qualifierStartAt: contest ? join(values.qualifierDate, values.qualifierFrom) : '',
    qualifierEndAt: contest ? join(values.qualifierDate, values.qualifierTo) : '',
    arriveAt: join(values.date, values.arriveAt),
  }
}

const DAY_MS = 86_400_000
const dayNumber = (date: string) => Date.parse(date) / DAY_MS

/** Giờ có mặt và hạn nhận của `initial` khi buổi dời sang giờ bắt đầu trong `values`. Cùng luật với `moveDeadlines` của API. */
function movedDeadlines(initial: EventFormValues, values: EventFormValues) {
  const from = eventTimes(initial).startAt
  const { startAt, endAt } = eventTimes(values)
  const { arriveAt, registrationClosesAt } = initial
  if (!from || !startAt || from === startAt) return { arriveAt, registrationClosesAt }

  const arrive = arriveAt && toVnDatetimeInput(new Date(Date.parse(eventTimes(initial).arriveAt) + Date.parse(startAt) - Date.parse(from)).toISOString())
  if (!registrationClosesAt) return { arriveAt: sameDayTime(arrive, values), registrationClosesAt }
  // Hạn nhận dời theo số ngày, giữ giờ trong ngày; có vòng sơ loại thì hạn đi theo sơ loại nên đứng yên.
  const days = isContest(values) && values.qualifierDate ? 0 : Math.max(0, dayNumber(values.date) - dayNumber(initial.date))
  const closesAt = Date.parse(isoOf(registrationClosesAt))
  const latest = Date.parse(closesAt > Date.parse(from) && endAt > startAt ? endAt : startAt)
  return { arriveAt: sameDayTime(arrive, values), registrationClosesAt: toVnDatetimeInput(new Date(Math.min(closesAt + days * DAY_MS, latest)).toISOString()) }
}

/** Ô có mặt chỉ ghi giờ trong ngày diễn ra: dời lùi qua nửa đêm thì lấy luôn giờ bắt đầu. */
const sameDayTime = (at: string, { date, from }: EventFormValues) => (at && (at.slice(0, 10) === date ? at.slice(11) : from))

/** Đổi ngày giờ của buổi: giờ có mặt và hạn nhận dời theo, trừ ô người dùng đã tự sửa. `initial` là lúc mới mở form. */
export function changeTimes(initial: EventFormValues, current: EventFormValues, patch: Partial<Pick<EventFormValues, 'date' | 'from' | 'to' | 'endDate'>>): EventFormValues {
  const next = { ...current, ...patch }
  const before = movedDeadlines(initial, current)
  const after = movedDeadlines(initial, next)
  return {
    ...next,
    ...(current.arriveAt === before.arriveAt && { arriveAt: after.arriveAt }),
    ...(current.registrationClosesAt === before.registrationClosesAt && { registrationClosesAt: after.registrationClosesAt }),
  }
}

export const isPast = (startAt: string) => new Date(startAt) < new Date()

const orNull = (value: string) => value.trim() || null

function fullPayload(values: EventFormValues) {
  const { saved } = values
  const times = eventTimes(values)
  const closesAt = isoOf(values.registrationClosesAt) || times.qualifierStartAt || times.startAt
  return {
    audience: values.audience,
    title: values.title.trim(),
    eventType: values.eventType,
    description: values.description.trim(),
    startAt: times.startAt,
    endAt: times.endAt,
    qualifierStartAt: times.qualifierStartAt || null,
    qualifierEndAt: times.qualifierEndAt || null,
    location: values.format === 'online' ? null : orNull(values.location),
    onlineUrl: values.format === 'onsite' ? null : orNull(values.onlineUrl),
    capacity: capacityValue(values.capacity),
    // Tạo mới, hoặc chuyển sang mở cho sinh viên, thì khách ngoài CLB giữ chỗ được. Buổi đang mở sẵn thì giữ như đã lưu.
    allowGuestRegistration: values.audience === 'PUBLIC' && (saved?.audience !== 'PUBLIC' || saved.allowGuestRegistration),
    registrationOpensAt: isoOf(values.registrationOpensAt) || null,
    registrationClosesAt: needsNoSeat(values) ? null : closesAt,
    coverImageUrl: values.coverImageUrl || null,
    departmentId: values.departmentId || null,
    contactPoint: orNull(values.contactPoint),
    speaker: orNull(values.speaker),
    speakerNote: orNull(values.speakerNote),
    arriveAt: times.arriveAt || null,
    bringNote: orNull(values.bringNote),
    agenda: values.agenda.split('\n').map((line) => line.trim()).filter(Boolean),
    groupUrl: orNull(values.groupUrl),
    mapUrl: orNull(values.mapUrl),
    questions: values.questions,
    surveyEnabled: values.surveyEnabled,
    guestCertificate: values.guestCertificate,
    seriesName: orNull(values.seriesName),
    partner: values.partnerName.trim()
      ? { name: values.partnerName.trim(), contribution: orNull(values.partnerContribution), url: orNull(values.partnerUrl), logoUrl: values.partnerLogoUrl || null }
      : null,
  }
}

export type EventPayload = ReturnType<typeof fullPayload>
/** API tự dời các mốc này khi chỉ nhận giờ mới, nên đổi giờ thì gửi kèm đúng những gì form đang hiện. */
const DEADLINES: readonly string[] = ['arriveAt', 'registrationOpensAt', 'registrationClosesAt', 'qualifierStartAt', 'qualifierEndAt']

/**
 * Dữ liệu gửi lên API: tạo mới thì đủ mọi ô, sửa buổi có sẵn thì chỉ những ô đã đổi.
 * `lockAudience`: quản lý ban sửa buổi thì không gửi đối tượng, vì chỉ Ban Chủ nhiệm đổi được.
 */
export function toEventPayload(values: EventFormValues, { lockAudience = false } = {}): Partial<EventPayload> {
  const { audience, ...rest } = fullPayload(values)
  const payload = lockAudience ? rest : { audience, ...rest }
  if (!values.saved) return payload
  const before: Record<string, unknown> = fullPayload(toEventForm(values.saved))
  const same = (key: string, value: unknown) => JSON.stringify(value) === JSON.stringify(before[key])
  const retimed = !same('startAt', payload.startAt) || !same('endAt', payload.endAt)
  return Object.fromEntries(Object.entries(payload).filter(([key, value]) => !same(key, value) || (retimed && DEADLINES.includes(key))))
}

/** Nhóm của hộp Thêm tùy chọn chứa từng ô, theo tên trường của API, để lỗi dẫn đúng chỗ. */
export type OptionGroup = 'cover' | 'people' | 'before' | 'seats' | 'after' | 'series' | 'partner'
const OPTION_GROUPS: Record<string, OptionGroup> = {
  coverImageUrl: 'cover',
  departmentId: 'people',
  contactPoint: 'people',
  speaker: 'people',
  speakerNote: 'people',
  arriveAt: 'before',
  bringNote: 'before',
  agenda: 'before',
  groupUrl: 'before',
  mapUrl: 'before',
  registrationOpensAt: 'seats',
  registrationClosesAt: 'seats',
  questions: 'seats',
  surveyEnabled: 'after',
  guestCertificate: 'after',
  seriesName: 'series',
  partner: 'partner',
}
export const OPTION_FIELDS = Object.keys(OPTION_GROUPS)
/** `field` là tên trường hoặc đường dẫn, vd `partner.url`. */
export const optionGroupOf = (field: string): OptionGroup | undefined => OPTION_GROUPS[field.split('.')[0]!]

/** Tên ô trùng tên trường của API để lỗi 422 rơi đúng ô. */
export type EventFormErrors = Partial<
  Record<'title' | 'description' | 'startAt' | 'endAt' | 'qualifierStartAt' | 'qualifierEndAt' | 'onlineUrl' | 'capacity' | 'departmentId' | 'registrationClosesAt' | 'arriveAt' | 'groupUrl' | 'mapUrl' | 'partner.name' | 'partner.url', string>
>

const isLink = (value: string) => /^https?:\/\/\S+$/.test(value.trim())

type ValidateOptions = {
  /** quản lý ban luôn phải gắn buổi với ban mình */
  requireDepartment?: boolean
  /** đang sửa buổi có ngần này bạn giữ chỗ */
  registeredCount?: number
  now?: Date
}

export function validateEventForm(values: EventFormValues, { requireDepartment = false, registeredCount = 0, now = new Date() }: ValidateOptions = {}): EventFormErrors {
  const errors: EventFormErrors = {}
  const { startAt, endAt, qualifierStartAt, qualifierEndAt, arriveAt } = eventTimes(values)

  if (!values.title.trim()) errors.title = 'Bạn đặt tên cho buổi này nhé.'
  if (!values.description.trim()) errors.description = 'Bạn viết vài câu giới thiệu để mọi người biết buổi này có gì nhé.'
  if (!startAt) errors.startAt = values.date ? 'Bạn chọn giờ bắt đầu nhé.' : 'Bạn chọn ngày và giờ bắt đầu nhé.'
  if (!values.to) errors.endAt = 'Bạn chọn giờ kết thúc nhé.'
  else if (startAt && endAt <= startAt) errors.endAt = values.endDate ? 'Ngày giờ kết thúc cần sau lúc bắt đầu.' : `Giờ kết thúc cần sau giờ bắt đầu ${values.from}.`
  else if (startAt && values.saved?.status === 'PUBLISHED' && new Date(endAt) < now && hasNewTimes(values)) {
    // Buổi đang công bố không dời về lúc đã qua được; báo ở đúng ô cần sửa.
    if (daysUntil(endAt, now) < 0) errors.startAt = 'Ngày này đã qua rồi. Bạn chọn ngày sắp tới giúp tụi mình nhé.'
    else errors.endAt = 'Giờ này đã qua rồi. Bạn chọn giờ sắp tới giúp tụi mình nhé.'
  }

  if (isContest(values) && (values.qualifierDate || values.qualifierFrom || values.qualifierTo)) {
    if (!qualifierStartAt) errors.qualifierStartAt = 'Vòng sơ loại cần đủ ngày và giờ bắt đầu.'
    else if (!qualifierEndAt) errors.qualifierEndAt = 'Vòng sơ loại cần giờ kết thúc.'
    else if (qualifierEndAt <= qualifierStartAt) errors.qualifierEndAt = `Giờ kết thúc cần sau giờ bắt đầu ${values.qualifierFrom}.`
    else if (startAt && qualifierEndAt > startAt) errors.qualifierEndAt = 'Vòng sơ loại cần xong trước khi chung kết bắt đầu.'
  }

  if (values.format !== 'onsite') {
    // Thiếu link thì API không biết buổi này online, trang sự kiện sẽ báo là chưa có địa điểm.
    if (!values.onlineUrl.trim()) errors.onlineUrl = 'Bạn dán link họp nhé. Nếu chưa có link, bạn chọn Gặp trực tiếp rồi ghi địa điểm là “Online”.'
    else if (!isLink(values.onlineUrl)) errors.onlineUrl = 'Link họp cần bắt đầu bằng http:// hoặc https://.'
  }
  if (arriveAt && startAt && arriveAt > startAt) errors.arriveAt = `Giờ có mặt cần trước giờ bắt đầu ${values.from}.`

  if (values.groupUrl.trim() && !isLink(values.groupUrl)) errors.groupUrl = 'Link nhóm cần bắt đầu bằng http:// hoặc https://.'
  if (values.mapUrl.trim() && !isLink(values.mapUrl)) errors.mapUrl = 'Link bản đồ cần bắt đầu bằng http:// hoặc https://.'
  if (values.partnerUrl.trim() && !isLink(values.partnerUrl)) errors['partner.url'] = 'Link của đơn vị cần bắt đầu bằng http:// hoặc https://.'
  if (!values.partnerName.trim() && [values.partnerContribution, values.partnerUrl, values.partnerLogoUrl].some((value) => value.trim())) errors['partner.name'] = 'Bạn điền tên đơn vị giúp tụi mình nhé.'

  // Buổi khỏi giữ chỗ thì không có hạn nhận.
  if (values.registrationClosesAt && !needsNoSeat(values)) {
    const closesAt = isoOf(values.registrationClosesAt)
    if (!closesAt) errors.registrationClosesAt = 'Bạn chọn lại hạn nhận giúp tụi mình nhé.'
    else if (closesAt <= isoOf(values.registrationOpensAt)) errors.registrationClosesAt = 'Hạn nhận cần sau lúc bắt đầu nhận.'
    else if (endAt && closesAt > endAt) errors.registrationClosesAt = 'Hạn nhận cần trước khi buổi kết thúc.'
  }

  if (values.capacity.trim()) {
    const capacity = Number(values.capacity)
    if (!Number.isInteger(capacity) || capacity < 1) errors.capacity = 'Bạn điền số chỗ là một số từ 1 trở lên nhé.'
    else if (capacity < registeredCount) errors.capacity = `Đã có ${registeredCount} bạn giữ chỗ, nên bạn điền ít nhất ${registeredCount} chỗ nhé.`
  }

  if (!values.departmentId && (requireDepartment || values.audience === 'DEPARTMENT')) errors.departmentId = 'Bạn chọn ban phụ trách buổi này nhé.'
  return errors
}

const hasNewTimes = (values: EventFormValues) => 'startAt' in toEventPayload(values) || 'endAt' in toEventPayload(values)

const changesAny = (values: EventFormValues, keys: readonly (keyof EventPayload)[]) => {
  const payload = toEventPayload(values)
  return keys.some((key) => key in payload)
}
/** Đổi giờ hoặc chỗ: lưu xong là API gửi email cho mọi bạn đang giữ chỗ. */
export const changesSchedule = (values: EventFormValues) => changesAny(values, ['startAt', 'endAt', 'location', 'onlineUrl', 'qualifierStartAt', 'qualifierEndAt'])
/** Đổi lịch, số chỗ hoặc đối tượng của buổi đã có người giữ chỗ thì phải hỏi lại; sửa rồi trả về như cũ không tính. */
export const affectsRegisteredUsers = (values: EventFormValues) => changesSchedule(values) || changesAny(values, ['capacity', 'audience'])

/** Trường cần hồ sơ trước buổi 30 ngày, 45 ngày nếu có đơn vị ngoài trường. Buổi nội bộ và buổi chưa có ngày thì không có hạn. */
export function paperDeadline(event: { audience: EventAudience; startAt: string; hasPartner: boolean }, now = new Date()) {
  if (event.audience !== 'PUBLIC' || !event.startAt) return null
  const due = new Date(new Date(event.startAt).getTime() - (event.hasPartner ? 45 : 30) * DAY_MS)
  return { day: formatDayMonth(due), overdue: daysUntil(due, now) < 0 }
}
