import { db } from '../../db/client.js'
import { ROLE_LABEL } from '../accounts/privileged.js'
import { formatVnDateTime } from '../../lib/vnTime.js'
import { compose, escapeHtml, MESSAGE_KEYS, messageOf, tryCompose, vnDay, vnMoment, WEB_BASE_URL } from './messages.js'

/** `zalo`: lời nhắn chép sang Zalo khi thư không tới, chỉ mẫu sửa được mới có. */
export type RenderedEmail = { subject: string; text: string; html: string; zalo?: string }
type Template = (refId: string) => Promise<RenderedEmail | null>

/** URL do quản trị nhập chỉ nhận http/https (FLOW-18); không đạt thì coi như trực tuyến thuần. */
const safeHttpUrl = (value: string | null) => (value && /^https?:\/\//.test(value) ? value : null)

const REGISTRATION_LOOKUP_URL = `${WEB_BASE_URL}/events/registration-lookup`
const PORTAL_EVENT_URL_BASE = `${WEB_BASE_URL}/portal/events`
const APPLICATION_LOOKUP_URL = `${WEB_BASE_URL}/recruitment/application-lookup`
/**
 * Tham chiếu đăng ký của khách đọc theo refId của email; mã đăng ký chỉ lấy ở đây,
 * không truyền qua hàng đợi (FLOW-26, OPS-11). Email tạm của E3 chỉ dành cho khách;
 * thành viên (E5) nối mẫu riêng bên dưới. O2 thay bằng khung email chung sau khi merge.
 */
async function guestRegistrationEmailData(refId: string) {
  const registration = await db.eventRegistration.findUnique({
    where: { id: refId },
    select: {
      registrationCode: true,
      guestFullName: true,
      event: {
        select: { title: true, status: true, startAt: true, endAt: true, location: true, onlineUrl: true },
      },
    },
  })
  // Email tạm của E3 chỉ dành cho khách; dòng thành viên (E5) guestFullName rỗng → trả null.
  if (!registration || registration.guestFullName === null) return null
  return { ...registration, guestFullName: registration.guestFullName }
}

/**
 * Dữ liệu email của thành viên (E5): đọc theo refId, chỉ dùng cho dòng có userId — dòng khách trả null.
 * Thành viên không cần mã đăng ký (không tra cứu bằng mã như khách): quản lý đăng ký ngay trong portal,
 * nên email chỉ dẫn tới trang sự kiện thay vì trang tra cứu.
 */
async function memberRegistrationEmailData(refId: string) {
  const registration = await db.eventRegistration.findUnique({
    where: { id: refId },
    select: {
      user: { select: { fullName: true } },
      event: {
        select: { id: true, title: true, status: true, startAt: true, endAt: true, location: true, onlineUrl: true },
      },
    },
  })
  if (!registration || registration.user === null) return null
  return { fullName: registration.user.fullName, event: registration.event }
}

export const APPLICATION_STATUS_LABELS: Record<string, string> = {
  NEW: 'Mới nộp',
  REVIEWING: 'Đang xét duyệt',
  INTERVIEW: 'Mời phỏng vấn',
  WAITLISTED: 'Trong danh sách dự bị',
  ACCEPTED: 'Đã chấp nhận',
  REJECTED: 'Không chấp nhận',
  WITHDRAWN: 'Đã rút đơn',
}

const givenName = (fullName: string) => fullName.trim().split(/\s+/).at(-1) ?? fullName

type EventInfo = { title: string; startAt: Date; endAt: Date; location: string | null; onlineUrl: string | null }

function registrationValues(fullName: string, event: EventInfo) {
  const onlineUrl = safeHttpUrl(event.onlineUrl)
  return {
    'Tên': givenName(fullName),
    'Tên buổi': event.title,
    'Thời gian': `${formatVnDateTime(event.startAt)} đến ${formatVnDateTime(event.endAt)}`,
    'Địa điểm': event.location ?? (onlineUrl ? `${onlineUrl} (trực tuyến)` : 'Trực tuyến'),
  }
}

/** "Nguyễn Minh Anh" và "Trần An Khang" → "Minh Anh và An Khang". */
const joinNames = (names: string[]) => {
  const short = names.map((name) => name.trim().split(/\s+/).slice(-2).join(' '))
  return short.length > 1 ? `${short.slice(0, -1).join(', ')} và ${short.at(-1)}` : (short[0] ?? '')
}

const applicationSelect = {
  applicantName: true,
  status: true,
  replyDueAt: true,
  desiredDepartment: { select: { name: true } },
  decidedDepartment: { select: { name: true } },
  recruitmentRound: { select: { title: true, replyDueAt: true, firstMeetingAt: true } },
  interviews: {
    where: { status: 'SCHEDULED' },
    orderBy: { startAt: 'desc' },
    take: 1,
    select: { id: true },
  },
} as const

const RESULT_MESSAGES = {
  ACCEPTED: 'APPLICATION_ACCEPTED',
  WAITLISTED: 'APPLICATION_WAITLISTED',
  REJECTED: 'APPLICATION_REJECTED',
} as const

async function applicationResult(applicationId: string, render: typeof compose | typeof tryCompose) {
  const app = await db.membershipApplication.findUnique({ where: { id: applicationId }, select: applicationSelect })
  if (!app || !(app.status in RESULT_MESSAGES)) return null
  const key = RESULT_MESSAGES[app.status as keyof typeof RESULT_MESSAGES]
  const { firstMeetingAt, replyDueAt: roundDueAt, title } = app.recruitmentRound
  const replyDueAt = app.replyDueAt ?? roundDueAt
  return render(
    key,
    {
      'Tên': givenName(app.applicantName),
      'Đợt tuyển': title,
      'Ban': (app.decidedDepartment ?? app.desiredDepartment)?.name,
      'Buổi đầu tiên': firstMeetingAt && vnMoment(firstMeetingAt),
      'Hạn trả lời': replyDueAt && vnDay(replyDueAt),
    },
    { button: { url: key === 'APPLICATION_REJECTED' ? `${WEB_BASE_URL}/events` : APPLICATION_LOOKUP_URL } },
  )
}

async function interviewInvite(interviewId: string, render: typeof compose | typeof tryCompose) {
  const interview = await db.interview.findUnique({
    where: { id: interviewId },
    select: {
      startAt: true,
      mode: true,
      location: true,
      onlineUrl: true,
      status: true,
      assessments: { select: { interviewer: { select: { fullName: true } } }, orderBy: { interviewer: { fullName: 'asc' } } },
      application: { select: { applicantName: true, replyDueAt: true, desiredDepartment: { select: { name: true } } } },
    },
  })
  if (!interview || interview.status !== 'SCHEDULED') return null
  const onlineUrl = interview.mode === 'ONLINE' ? safeHttpUrl(interview.onlineUrl) : null
  const { application } = interview
  return render(
    'APPLICATION_INTERVIEW',
    {
      'Tên': givenName(application.applicantName),
      'Giờ hẹn': vnMoment(interview.startAt),
      'Địa điểm hoặc link': interview.mode === 'ONLINE' ? onlineUrl && `online: ${onlineUrl}` : interview.location,
      'Người phỏng vấn': joinNames(interview.assessments.map((row) => row.interviewer.fullName)),
      'Ban': application.desiredDepartment?.name,
      'Hạn trả lời': application.replyDueAt && vnDay(application.replyDueAt),
    },
    { button: onlineUrl ? { url: onlineUrl } : { label: 'Xem đơn của mình', url: APPLICATION_LOOKUP_URL } },
  )
}

/** Mọi dữ liệu người dùng nhập đều qua escapeHtml trước khi chèn vào HTML. */
export const EMAIL_TEMPLATES = {
  /** Xác nhận đăng ký sự kiện của khách; refId là id EventRegistration. */
  EVENT_REGISTRATION_CONFIRMED: async (refId) => {
    const data = await guestRegistrationEmailData(refId)
    if (!data) return null
    const { guestFullName, registrationCode, event } = data
    return compose('REGISTRATION_CONFIRMED', registrationValues(guestFullName, event), {
      lines: [`Mã đăng ký của bạn: ${registrationCode}`, 'Bạn dùng mã này cùng email để xem lại hoặc hủy giữ chỗ nhé.'],
      button: { url: REGISTRATION_LOOKUP_URL },
    })
  },

  /** Xác nhận hủy đăng ký sự kiện của khách; refId là id EventRegistration. */
  EVENT_REGISTRATION_CANCELLED: async (refId) => {
    const data = await guestRegistrationEmailData(refId)
    if (!data) return null
    const { guestFullName: name, event } = data
    const title = event.title
    const time = formatVnDateTime(event.startAt)
    const subject = `Đã hủy đăng ký sự kiện: ${title}`
    const text = [
      `Xin chào ${name},`,
      `Bạn đã hủy đăng ký sự kiện "${title}" (diễn ra lúc ${time}).`,
      event.status === 'PUBLISHED' ? `Muốn tham gia lại, hãy đăng ký lại trên trang sự kiện trước khi hết hạn.` : 'Vui lòng theo dõi thông báo của CLB APC.',
      'Email gửi tự động, vui lòng không trả lời.',
    ].join('\n')
    const html = [
      `<p>Xin chào ${escapeHtml(name)},</p>`,
      `<p>Bạn đã hủy đăng ký sự kiện <strong>${escapeHtml(title)}</strong> (diễn ra lúc ${escapeHtml(time)}).</p>`,
      event.status === 'PUBLISHED'
        ? '<p>Muốn tham gia lại, hãy đăng ký lại trên trang sự kiện trước khi hết hạn.</p>'
        : '<p>Vui lòng theo dõi thông báo của CLB APC.</p>',
      '<p><small>Email gửi tự động, vui lòng không trả lời.</small></p>',
    ].join('\n')
    return { subject, text, html }
  },

  /** Xác nhận đăng ký sự kiện của thành viên; không kèm mã đăng ký vì thành viên quản lý ngay trong Portal. */
  EVENT_REGISTRATION_CONFIRMED_MEMBER: async (refId) => {
    const data = await memberRegistrationEmailData(refId)
    if (!data) return null
    const { fullName, event } = data
    return compose('REGISTRATION_CONFIRMED', registrationValues(fullName, event), {
      button: { url: `${PORTAL_EVENT_URL_BASE}/${event.id}` },
    })
  },

  /** [E5 tạm trước khi O2 merge] Xác nhận hủy đăng ký sự kiện của thành viên (AC-09); refId là id EventRegistration. */
  EVENT_REGISTRATION_CANCELLED_MEMBER: async (refId) => {
    const data = await memberRegistrationEmailData(refId)
    if (!data) return null
    const { fullName, event } = data
    const title = event.title
    const time = formatVnDateTime(event.startAt)
    const portalUrl = `${PORTAL_EVENT_URL_BASE}/${event.id}`
    const subject = `Đã hủy đăng ký sự kiện: ${title}`
    const text = [
      `Xin chào ${fullName},`,
      `Bạn đã hủy đăng ký sự kiện "${title}" (diễn ra lúc ${time}).`,
      event.status === 'PUBLISHED'
        ? `Muốn tham gia lại, hãy đăng ký lại trong portal trước khi hết hạn: ${portalUrl}`
        : 'Vui lòng theo dõi thông báo của CLB APC.',
      'Email gửi tự động, vui lòng không trả lời.',
    ].join('\n')
    const html = [
      `<p>Xin chào ${escapeHtml(fullName)},</p>`,
      `<p>Bạn đã hủy đăng ký sự kiện <strong>${escapeHtml(title)}</strong> (diễn ra lúc ${escapeHtml(time)}).</p>`,
      event.status === 'PUBLISHED'
        ? `<p>Muốn tham gia lại, hãy <a href="${escapeHtml(portalUrl)}">đăng ký lại trong portal</a> trước khi hết hạn.</p>`
        : '<p>Vui lòng theo dõi thông báo của CLB APC.</p>',
      '<p><small>Email gửi tự động, vui lòng không trả lời.</small></p>',
    ].join('\n')
    return { subject, text, html }
  },

  /** Email thử cấu hình gửi (POST /admin/email/test); refId là id tài khoản người bấm. */
  TEST: async (userId) => {
    const user = await db.user.findUnique({ where: { id: userId }, select: { fullName: true } })
    if (!user) return null
    const body = 'Đây là email thử từ APC Portal. Nhận được email này nghĩa là cấu hình gửi email đang hoạt động.'
    return {
      subject: 'APC Portal: email thử',
      text: `Xin chào ${user.fullName},\n\n${body}`,
      html: `<p>Xin chào ${escapeHtml(user.fullName)},</p><p>${body}</p>`,
    }
  },

  /** Gửi thử một lời nhắn với dữ liệu mẫu; refId là khóa mẫu. Mẫu chỉ dành cho Zalo không bao giờ thành email. */
  TEMPLATE_TEST: async (refId) => {
    const key = MESSAGE_KEYS.find((item) => item === refId)
    if (!key || messageOf(key).channel !== 'EMAIL') return null
    const { samples, note, button } = messageOf(key)
    return compose(key, samples, { lines: note ? [note] : [], ...(button ? { button: { url: WEB_BASE_URL } } : {}) })
  },

  /**
   * [E4 tạm trước khi O2 merge] Email báo hủy sự kiện cho người còn đăng ký (NTF-01, EVT-09);
   * refId là id sự kiện. Mỗi người nhận một dòng NotificationDelivery riêng, cùng refId.
   */
  EVENT_CANCELLED: async (eventId) => {
    const event = await db.event.findUnique({
      where: { id: eventId },
      select: { title: true, startAt: true, location: true, onlineUrl: true, cancelReason: true },
    })
    if (!event) return null
    // Giờ Việt Nam (BR-14): dùng nguồn định dạng chung formatVnDateTime (lib/vnTime), như các mẫu của E3.
    const when = formatVnDateTime(event.startAt)
    const onlineUrl = safeHttpUrl(event.onlineUrl)
    const place = event.location ?? (onlineUrl ? `${onlineUrl} (trực tuyến)` : 'sẽ được thông báo sau')
    const reason = event.cancelReason ?? ''
    // Buổi chỉ rút khỏi web khách thì không có lý do hủy: khi đó gửi câu chung bên dưới.
    const custom = await tryCompose(
      'EVENT_CANCELLED',
      { 'Tên buổi': event.title, 'Thời gian': when, 'Địa điểm': place, 'Lý do': reason },
      { button: { url: `${WEB_BASE_URL}/events` } },
    )
    if (custom) return custom
    const body = [
      `Sự kiện "${event.title}" đã bị hủy.`,
      `Thời gian dự kiến: ${when}.`,
      reason ? `Lý do: ${reason}` : null,
      `Đăng ký của bạn không cần thao tác gì thêm; dữ liệu đăng ký vẫn được lưu lại.`,
    ]
      .filter((line) => line !== null)
      .join('\n')
    const html = [
      `<p>Sự kiện <strong>${escapeHtml(event.title)}</strong> đã bị hủy.</p>`,
      `<p>Thời gian dự kiến: ${escapeHtml(when)}. Địa điểm: ${escapeHtml(place)}.</p>`,
      reason ? `<p>Lý do: ${escapeHtml(reason)}</p>` : null,
      `<p>Đăng ký của bạn không cần thao tác gì thêm; dữ liệu đăng ký vẫn được lưu lại.</p>`,
    ]
      .filter((line) => line !== null)
      .join('')
    return {
      subject: `APC Portal: sự kiện "${event.title}" đã bị hủy`,
      text: body,
      html,
    }
  },

  /** Email xác nhận nộp đơn tuyển thành viên (R3, NTF-01) */
  APPLICATION_SUBMITTED: async (applicationId) => {
    const app = await db.membershipApplication.findUnique({
      where: { id: applicationId },
      select: { applicantName: true, profileCode: true, recruitmentRound: { select: { title: true } } },
    })
    if (!app) return null
    return compose(
      'APPLICATION_SUBMITTED',
      { 'Tên': givenName(app.applicantName), 'Đợt tuyển': app.recruitmentRound.title },
      {
        lines: [`Mã đơn của bạn: ${app.profileCode}`, 'Bạn lưu lại mã này để xem đơn cùng email của mình nhé.'],
        button: { url: APPLICATION_LOOKUP_URL },
      },
    )
  },

  /** Lịch phỏng vấn; refId là id Interview. */
  APPLICATION_INTERVIEW: (interviewId) => interviewInvite(interviewId, compose),

  /** Kết quả đã báo (Nhận, Dự bị, Không nhận); refId là id đơn. */
  APPLICATION_RESULT: (applicationId) => applicationResult(applicationId, compose),

  /**
   * Đơn đổi trạng thái; refId là id đơn. Đủ dữ liệu thì dùng lời nhắn tương ứng, chưa đủ (chưa xếp lịch, đợt chưa
   * có hạn trả lời) thì gửi câu báo trạng thái chung, không bao giờ để chỗ trống.
   */
  APPLICATION_STATUS: async (applicationId) => {
    const app = await db.membershipApplication.findUnique({
      where: { id: applicationId },
      include: { recruitmentRound: true, interviews: applicationSelect.interviews },
    })
    if (!app) return null
    const interview = app.status === 'INTERVIEW' ? app.interviews[0] : undefined
    const custom = interview
      ? await interviewInvite(interview.id, tryCompose)
      : await applicationResult(applicationId, tryCompose)
    if (custom) return custom

    const applicantName = escapeHtml(app.applicantName)
    const roundTitle = escapeHtml(app.recruitmentRound.title)
    const statusText = APPLICATION_STATUS_LABELS[app.status] ?? app.status
    const lookupUrl = APPLICATION_LOOKUP_URL

    return {
      subject: `[APC] Cập nhật trạng thái hồ sơ tuyển thành viên: ${app.recruitmentRound.title}`,
      text: `Xin chào ${app.applicantName},\n\nHồ sơ ứng tuyển của bạn cho đợt "${app.recruitmentRound.title}" đã được chuyển sang trạng thái: ${statusText}.\n\nBạn có thể kiểm tra chi tiết tại: ${lookupUrl}\n\nTrân trọng,\nCâu lạc bộ Lập trình ứng dụng (APC)`,
      html: `<p>Xin chào <strong>${applicantName}</strong>,</p>
<p>Hồ sơ ứng tuyển của bạn cho đợt tuyển <strong>${roundTitle}</strong> đã được chuyển sang trạng thái: <strong>${escapeHtml(statusText)}</strong>.</p>
<p>Bạn có thể kiểm tra chi tiết tại: <a href="${escapeHtml(lookupUrl)}">${escapeHtml(lookupUrl)}</a></p>
<p>Trân trọng,<br>Câu lạc bộ Lập trình ứng dụng (APC)</p>`,
    }
  },
  /** Cảnh báo vai trò đặc quyền sắp hết hạn (O6, RP-03, NTF-01); refId là id UserRole. Không kèm link đăng nhập. */
  ROLE_EXPIRING: async (refId) => {
    const row = await db.userRole.findUnique({
      where: { id: refId },
      select: { role: true, expiresAt: true, user: { select: { fullName: true } } },
    })
    if (!row?.expiresAt) return null
    const role = ROLE_LABEL[row.role]
    const name = row.user.fullName
    const date = formatVnDateTime(row.expiresAt)
    const action = 'Vui lòng bàn giao cho người kế nhiệm hoặc gia hạn vai trò theo quy trình của Ban Chủ nhiệm trước ngày này.'
    return {
      subject: `[APC] Vai trò ${role} sắp hết hạn: ${name}`,
      text: [`Vai trò ${role} của ${name} sẽ hết hạn lúc ${date}.`, action, 'Email gửi tự động, vui lòng không trả lời.'].join('\n'),
      html: [
        `<p>Vai trò <strong>${escapeHtml(role)}</strong> của <strong>${escapeHtml(name)}</strong> sẽ hết hạn lúc <strong>${escapeHtml(date)}</strong>.</p>`,
        `<p>${action}</p>`,
        '<p><small>Email gửi tự động, vui lòng không trả lời.</small></p>',
      ].join('\n'),
    }
  },
} satisfies Record<string, Template>

export type EmailType = keyof typeof EMAIL_TEMPLATES

export const EMAIL_TYPES = Object.keys(EMAIL_TEMPLATES) as [EmailType, ...EmailType[]]

export function templateFor(type: string): Template | undefined {
  return Object.hasOwn(EMAIL_TEMPLATES, type) ? EMAIL_TEMPLATES[type as EmailType] : undefined
}
