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
  teamSize: number | null
  surveyEnabled: boolean
  guestCertificate: boolean
  seriesName: string
  partnerName: string
  partnerContribution: string
  partnerUrl: string
  partnerLogoUrl: string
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
  teamSize: null,
  surveyEnabled: true,
  guestCertificate: false,
  seriesName: '',
  partnerName: '',
  partnerContribution: '',
  partnerUrl: '',
  partnerLogoUrl: '',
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
    teamSize: event.teamSize,
    surveyEnabled: event.surveyEnabled,
    guestCertificate: event.guestCertificate,
    seriesName: event.seriesName ?? '',
    partnerName: event.partner?.name ?? '',
    partnerContribution: event.partner?.contribution ?? '',
    partnerUrl: event.partner?.url ?? '',
    partnerLogoUrl: event.partner?.logoUrl ?? '',
  }
}

export const isContest = (values: Pick<EventFormValues, 'eventType'>) => values.eventType === CONTEST_TYPE
/** Buổi nội bộ không ghi số chỗ: ai cũng tới được, khỏi giữ chỗ. */
export const needsNoSeat = (event: { audience: EventAudience; capacity: string | number | null }) => event.audience !== 'PUBLIC' && (event.capacity === null || event.capacity === '')

/** Chuỗi trong ô số chỗ quy về giá trị của API; trống là null. */
export const capacityValue = (value: string) => (value.trim() ? Number(value) : null)

const join = (date: string, time: string) => (date && time ? fromVnDatetimeInput(`${date}T${time}`) : '')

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

const orNull = (value: string) => value.trim() || null

/** Dữ liệu gửi lên POST và PATCH. `lockAudience`: quản lý ban sửa buổi thì không gửi đối tượng, vì chỉ Ban Chủ nhiệm đổi được. */
export function toEventPayload(values: EventFormValues, { lockAudience = false } = {}) {
  const times = eventTimes(values)
  const closesAt = values.registrationClosesAt ? fromVnDatetimeInput(values.registrationClosesAt) : times.qualifierStartAt || times.startAt
  return {
    ...(lockAudience ? {} : { audience: values.audience }),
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
    // Mở cho sinh viên thì khách ngoài CLB giữ chỗ được.
    allowGuestRegistration: values.audience === 'PUBLIC',
    registrationOpensAt: values.registrationOpensAt ? fromVnDatetimeInput(values.registrationOpensAt) : null,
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
    teamSize: isContest(values) ? values.teamSize : null,
    surveyEnabled: values.surveyEnabled,
    guestCertificate: values.guestCertificate,
    seriesName: orNull(values.seriesName),
    partner: values.partnerName.trim()
      ? { name: values.partnerName.trim(), contribution: orNull(values.partnerContribution), url: orNull(values.partnerUrl), logoUrl: values.partnerLogoUrl || null }
      : null,
  }
}

/** Tên ô trùng tên trường của API để lỗi 422 rơi đúng ô. */
export type EventFormErrors = Partial<
  Record<'title' | 'description' | 'startAt' | 'endAt' | 'qualifierStartAt' | 'qualifierEndAt' | 'onlineUrl' | 'capacity' | 'departmentId' | 'registrationClosesAt' | 'arriveAt', string>
>

type ValidateOptions = {
  /** quản lý ban luôn phải gắn buổi với ban mình */
  requireDepartment?: boolean
  /** đang sửa buổi có ngần này bạn giữ chỗ */
  registeredCount?: number
}

export function validateEventForm(values: EventFormValues, { requireDepartment = false, registeredCount = 0 }: ValidateOptions = {}): EventFormErrors {
  const errors: EventFormErrors = {}
  const { startAt, endAt, qualifierStartAt, qualifierEndAt, arriveAt } = eventTimes(values)

  if (!values.title.trim()) errors.title = 'Bạn đặt tên cho buổi này nhé.'
  if (!values.description.trim()) errors.description = 'Bạn viết vài câu giới thiệu để mọi người biết buổi này có gì nhé.'
  if (!startAt) errors.startAt = values.date ? 'Bạn chọn giờ bắt đầu nhé.' : 'Bạn chọn ngày và giờ bắt đầu nhé.'
  if (!values.to) errors.endAt = 'Bạn chọn giờ kết thúc nhé.'
  else if (startAt && endAt <= startAt) errors.endAt = `Giờ kết thúc cần sau giờ bắt đầu ${values.from}.`

  if (isContest(values) && (values.qualifierDate || values.qualifierFrom || values.qualifierTo)) {
    if (!qualifierStartAt) errors.qualifierStartAt = 'Vòng sơ loại cần đủ ngày và giờ bắt đầu.'
    else if (!qualifierEndAt) errors.qualifierEndAt = 'Vòng sơ loại cần giờ kết thúc.'
    else if (qualifierEndAt <= qualifierStartAt) errors.qualifierEndAt = `Giờ kết thúc cần sau giờ bắt đầu ${values.qualifierFrom}.`
    else if (startAt && qualifierEndAt > startAt) errors.qualifierEndAt = 'Vòng sơ loại cần xong trước khi chung kết bắt đầu.'
  }

  if (values.format !== 'onsite' && values.onlineUrl.trim() && !/^https?:\/\/\S+$/.test(values.onlineUrl.trim())) errors.onlineUrl = 'Link họp cần bắt đầu bằng http:// hoặc https://.'
  if (arriveAt && startAt && arriveAt > startAt) errors.arriveAt = `Giờ có mặt cần trước giờ bắt đầu ${values.from}.`

  if (values.registrationClosesAt) {
    const closesAt = fromVnDatetimeInput(values.registrationClosesAt)
    if (values.registrationOpensAt && closesAt <= fromVnDatetimeInput(values.registrationOpensAt)) errors.registrationClosesAt = 'Hạn nhận cần sau lúc bắt đầu nhận.'
    else if (endAt && closesAt > endAt) errors.registrationClosesAt = 'Hạn nhận cần trước khi buổi kết thúc.'
  }

  if (values.capacity.trim()) {
    const capacity = Number(values.capacity)
    if (!Number.isInteger(capacity) || capacity < 1) errors.capacity = 'Số chỗ là số nguyên từ 1 trở lên.'
    else if (capacity < registeredCount) errors.capacity = `Đã có ${registeredCount} bạn giữ chỗ, nên số chỗ không nhỏ hơn số này được.`
  }

  if (!values.departmentId && (requireDepartment || values.audience === 'DEPARTMENT')) errors.departmentId = 'Bạn chọn ban phụ trách buổi này nhé.'
  return errors
}

/** Đổi giờ, số chỗ hoặc đối tượng của buổi đã có người giữ chỗ thì phải hỏi lại. So theo giá trị gửi đi, nên sửa rồi trả về như cũ không tính. */
export function affectsRegisteredUsers(event: Pick<AdminEvent, 'startAt' | 'endAt' | 'capacity' | 'audience'>, values: EventFormValues): boolean {
  const { startAt, endAt } = eventTimes(values)
  return startAt !== event.startAt || endAt !== event.endAt || capacityValue(values.capacity) !== event.capacity || values.audience !== event.audience
}

/** Trường cần hồ sơ trước buổi 30 ngày, 45 ngày nếu có đơn vị ngoài trường. Buổi nội bộ và buổi chưa có ngày thì không có hạn. */
export function paperDeadline(event: { audience: EventAudience; startAt: string; hasPartner: boolean }, now = new Date()) {
  if (event.audience !== 'PUBLIC' || !event.startAt) return null
  const due = new Date(new Date(event.startAt).getTime() - (event.hasPartner ? 45 : 30) * 86_400_000)
  return { day: formatDayMonth(due), overdue: daysUntil(due, now) < 0 }
}
