import { db } from '../../db/client.js'
import type { ApplicationStatus, Prisma } from '../../db/generated/client.js'
import { calendarUrl } from '../../lib/calendar.js'
import { formatCode } from '../../lib/ids.js'
import { givenName, shortName } from '../../lib/names.js'
import { formatVnDateTime, formatVnDay, formatVnTime, vnDay } from '../../lib/vnTime.js'
import { getClubContact } from '../about/service.js'
import { ROLE_LABEL } from '../accounts/privileged.js'
import { issueLinkToken } from '../auth/passwordLinkToken.js'
import { CONTEST_TYPE } from '../events/certificates.js'
import { type EmailAction, emailLayout, escapeHtml, type RenderedEmail, WEB_BASE_URL } from './layout.js'
import { compose, MESSAGE_KEYS, messageOf, PROFILE_CODE_NOTE, SEAT_CODE_NOTE, tryCompose, tryFill, vnMoment } from './messages.js'

export type { RenderedEmail } from './layout.js'

/** Tên ban trong câu, luôn có chữ "Ban". */
export const departmentLabel = (name: string | undefined) => name && (/^ban\s/i.test(name) ? name : `Ban ${name}`)

/** Tên do khách tự gõ, gửi tới email cũng tự gõ: bỏ dạng link để không ai mượn thư của CLB phát link lạ. */
const withoutLinks = (name: string) => name.replaceAll('://', ' ').replace(/\.(?=\S)/g, '. ')
const callName = (fullName: string) => givenName(withoutLinks(fullName))

/** `recipient` chỉ có khi thư đang được gửi đi thật, không có khi dựng lại lời để xem. */
type Template = (refId: string, recipient?: string) => Promise<RenderedEmail | null>

/** URL do quản trị nhập chỉ nhận http/https (FLOW-18); không đạt thì coi như trực tuyến thuần. */
const safeHttpUrl = (value: string | null) => (value && /^https?:\/\//.test(value) ? value : null)

// Trang Xem lại đơn, vé. Link không kèm mã hay email (OPS-11), người nhận gõ mã có trong thư.
export const LOOKUP_URL = `${WEB_BASE_URL}/lookup`
const EVENTS_URL = `${WEB_BASE_URL}/events`
const PORTAL_EVENT_URL_BASE = `${WEB_BASE_URL}/portal/events`
/**
 * Tham chiếu đăng ký của khách đọc theo refId của email; mã đăng ký chỉ lấy ở đây,
 * không truyền qua hàng đợi (FLOW-26, OPS-11). Lượt của thành viên trả null, có mẫu riêng bên dưới.
 */
async function guestRegistrationEmailData(refId: string) {
  const registration = await db.eventRegistration.findUnique({
    where: { id: refId },
    select: {
      registrationCode: true,
      guestFullName: true,
      event: {
        select: { title: true, status: true, startAt: true, endAt: true, location: true, onlineUrl: true, eventType: true, qualifierStartAt: true },
      },
    },
  })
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

type EventInfo = { title: string; startAt: Date; endAt: Date; location: string | null; onlineUrl: string | null }

function eventPlace({ location, onlineUrl }: Pick<EventInfo, 'location' | 'onlineUrl'>) {
  const url = safeHttpUrl(onlineUrl)
  return location?.trim() || (url ? `${url} (trực tuyến)` : 'tụi mình sẽ báo bạn sau')
}

/** "18:00 đến 20:00 thứ Sáu 08/01"; buổi qua ngày khác thì ghi đủ cả hai ngày. */
const eventTime = (startAt: Date, endAt: Date) =>
  vnDay(startAt) === vnDay(endAt) ? `${formatVnTime(startAt)} đến ${vnMoment(endAt)}` : `${vnMoment(startAt)} đến ${vnMoment(endAt)}`

function registrationValues(fullName: string, event: EventInfo) {
  return {
    'Tên': callName(fullName),
    'Tên buổi': event.title,
    'Thời gian': eventTime(event.startAt, event.endAt),
    'Địa điểm': eventPlace(event),
  }
}

/** "Nguyễn Minh Anh" và "Trần An Khang" → "Minh Anh và An Khang". */
const joinNames = (names: string[]) => {
  const short = names.map(shortName)
  return short.length > 1 ? `${short.slice(0, -1).join(', ')} và ${short.at(-1)}` : (short[0] ?? '')
}

const applicationSelect = {
  applicantName: true,
  profileCode: true,
  status: true,
  decision: true,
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

/** Dòng mã đơn, chia nhóm bốn cho dễ gõ lại. */
const codeLine = (code: string) => ['Mã đơn của bạn: ', { bold: formatCode(code) }]

async function fanpageLink(): Promise<EmailAction[]> {
  const contact = await getClubContact()
  return contact ? [{ label: 'Nhắn fanpage', url: contact.fanpage, kind: 'link' }] : []
}

/** Trạng thái của đơn sau khi báo từng kết quả. */
export const DECISION_STATUS = { ACCEPT: 'ACCEPTED', WAITLIST: 'WAITLISTED', REJECT: 'REJECTED' } as const

/** `decided`: soạn theo kết quả đã chốt, dù chưa báo; chỉ dùng cho người của Ban Chủ nhiệm xem, không dùng để gửi thư. */
async function applicationResult(applicationId: string, render: typeof compose | typeof tryCompose, decided = false) {
  const app = await db.membershipApplication.findUnique({ where: { id: applicationId }, select: applicationSelect })
  const status = decided ? app?.decision && DECISION_STATUS[app.decision] : app?.status
  if (!app || !status || !(status in RESULT_MESSAGES)) return null
  const key = RESULT_MESSAGES[status as keyof typeof RESULT_MESSAGES]
  const { firstMeetingAt, replyDueAt: roundDueAt, title } = app.recruitmentRound
  const replyDueAt = app.replyDueAt ?? roundDueAt
  return render(
    key,
    {
      'Tên': callName(app.applicantName),
      'Đợt tuyển': title,
      'Ban': departmentLabel((app.decidedDepartment ?? app.desiredDepartment)?.name),
      'Buổi đầu tiên': firstMeetingAt && vnMoment(firstMeetingAt),
      'Hạn trả lời': replyDueAt && formatVnDay(replyDueAt),
    },
    key === 'APPLICATION_REJECTED'
      ? { button: { url: EVENTS_URL, kind: 'outline' } }
      : { lines: [codeLine(app.profileCode)], button: { url: LOOKUP_URL }, links: key === 'APPLICATION_ACCEPTED' ? await fanpageLink() : [] },
  )
}

/** Lời báo kết quả đã chốt để chép sang Zalo, chung lời với thư. */
export const decidedResultText = async (applicationId: string) => (await applicationResult(applicationId, compose, true))?.zalo ?? null

const interviewInviteSelect = {
  id: true,
  startAt: true,
  endAt: true,
  mode: true,
  location: true,
  onlineUrl: true,
  status: true,
  inviteText: true,
  assessments: { select: { interviewer: { select: { fullName: true } } }, orderBy: { interviewer: { fullName: 'asc' } } },
  application: { select: {
    applicantName: true, profileCode: true, status: true, replyDueAt: true, desiredDepartment: { select: { name: true } },
    recruitmentRound: { select: { replyDueAt: true } },
  } },
} satisfies Prisma.InterviewSelect

const interviewUrl = ({ mode, onlineUrl }: { mode: string; onlineUrl: string | null }) => (mode === 'ONLINE' ? safeHttpUrl(onlineUrl) : null)

function interviewValues(interview: Prisma.InterviewGetPayload<{ select: typeof interviewInviteSelect }>) {
  const { application } = interview
  const replyDueAt = application.replyDueAt ?? application.recruitmentRound.replyDueAt
  const onlineUrl = interviewUrl(interview)
  return {
    'Tên': callName(application.applicantName),
    'Giờ hẹn': vnMoment(interview.startAt),
    'Địa điểm hoặc link': interview.mode === 'ONLINE' ? onlineUrl && `online: ${onlineUrl}` : interview.location,
    'Người phỏng vấn': joinNames(interview.assessments.map((row) => row.interviewer.fullName)),
    'Ban': departmentLabel(application.desiredDepartment?.name),
    'Hạn trả lời': replyDueAt && formatVnDay(replyDueAt),
  }
}

async function interviewInvite(interviewId: string, render: typeof compose | typeof tryCompose) {
  const interview = await db.interview.findUnique({ where: { id: interviewId }, select: interviewInviteSelect })
  // Đơn đã rút, đã có kết quả hoặc giờ hẹn đã qua thì lời mời không còn đúng.
  if (!interview || interview.status !== 'SCHEDULED' || interview.application.status !== 'INTERVIEW' || interview.startAt < new Date()) return null
  const place = interviewUrl(interview) ?? interview.location
  return render('APPLICATION_INTERVIEW', interviewValues(interview), {
    body: interview.inviteText,
    lines: [codeLine(interview.application.profileCode)],
    button: { url: LOOKUP_URL },
    links: [{ label: 'Thêm vào lịch', url: calendarUrl({ title: 'Phỏng vấn vào APC', startAt: interview.startAt, endAt: interview.endAt, place }), kind: 'link' }],
  })
}

/** Lời mời phỏng vấn đang dùng: bản Ban Chủ nhiệm đã sửa, hoặc lời gốc (`updatedAt` trống). */
export async function interviewTemplate() {
  const saved = await db.messageTemplate.findUnique({ where: { key: 'APPLICATION_INTERVIEW' }, select: { subject: true, body: true, updatedAt: true } })
  const { subject, body } = saved ?? messageOf('APPLICATION_INTERVIEW')
  return { subject, body, updatedAt: saved?.updatedAt ?? null }
}

/** Tin hẹn để nhắn Zalo, theo id lịch hẹn, cùng lời với email. Lịch chưa đủ dữ liệu để điền thì không có trong kết quả. */
export async function interviewMessages(ids: string[]) {
  if (ids.length === 0) return new Map<string, string>()
  const [interviews, template] = await Promise.all([
    db.interview.findMany({ where: { id: { in: ids }, status: 'SCHEDULED' }, select: interviewInviteSelect }),
    interviewTemplate(),
  ])
  return new Map(
    interviews.flatMap((interview) => {
      const values = interviewValues(interview)
      const text = (interview.inviteText && tryFill(interview.inviteText, values)) || tryFill(template.body, values)
      return text ? [[interview.id, text] as const] : []
    }),
  )
}

/** Lời cho các trạng thái không có mẫu, hoặc mẫu còn thiếu dữ liệu (chưa xếp giờ, đợt chưa có hạn trả lời). */
async function plainStatus({ applicantName, profileCode, status }: { applicantName: string; profileCode: string; status: ApplicationStatus }) {
  const hello = `Thân chào bạn ${callName(applicantName)},\n`
  const open = { label: 'Xem đơn của mình', url: LOOKUP_URL }
  switch (status) {
    case 'INTERVIEW':
      return emailLayout({
        subject: '[APC] Mời bạn phỏng vấn',
        paragraphs: [`${hello}Bạn đã qua vòng đơn rồi! Tụi mình sẽ nhắn Zalo để hẹn giờ nói chuyện với bạn, khoảng 15 tới 30 phút thôi.`, codeLine(profileCode)],
        actions: [open],
        image: 'song_ok',
      })
    case 'ACCEPTED':
      return emailLayout({
        subject: `[APC] Chúc mừng ${callName(applicantName)}, bạn đã đậu vào APC!`,
        paragraphs: [`${hello}Chúc mừng bạn đã đậu vào APC. Bạn trả lời sớm để tụi mình giữ chỗ cho bạn nhé. Sau khi bạn trả lời, tụi mình sẽ nhắn riêng mật khẩu Portal qua Zalo.`, codeLine(profileCode)],
        actions: [{ label: 'Trả lời', url: LOOKUP_URL }, ...(await fanpageLink())],
        image: 'lua_the',
      })
    case 'WITHDRAWN':
      return emailLayout({
        subject: '[APC] Bạn đã rút đơn',
        paragraphs: [`${hello}Tụi mình đã dừng xét đơn vào APC của bạn. Nếu bạn không phải là người rút đơn, bạn trả lời thư này giúp tụi mình nhé.`],
        actions: [{ label: 'Xem sự kiện mở cho mọi người', url: EVENTS_URL, kind: 'outline' }],
        image: 'song_vay',
      })
    default:
      return emailLayout({
        subject: '[APC] Tụi mình đang đọc đơn của bạn',
        paragraphs: [`${hello}Tụi mình đang đọc đơn của bạn. Khi có tin mới, tụi mình sẽ báo cho bạn ngay.`, codeLine(profileCode)],
        actions: [open],
        image: 'nang_thu',
      })
  }
}

/** Mọi dữ liệu người dùng nhập đều qua escapeHtml trước khi chèn vào HTML. */
export const EMAIL_TEMPLATES = {
  /** Xác nhận đăng ký sự kiện của khách; refId là id EventRegistration. */
  EVENT_REGISTRATION_CONFIRMED: async (refId) => {
    const data = await guestRegistrationEmailData(refId)
    if (!data) return null
    const { guestFullName, registrationCode, event } = data
    return compose('REGISTRATION_CONFIRMED', registrationValues(guestFullName, event), {
      lines: [
        // Thời gian trong lời nhắn là của vòng chung kết.
        ...(event.eventType === CONTEST_TYPE && event.qualifierStartAt ? [`Vòng sơ loại online diễn ra trước, vào ${formatVnDateTime(event.qualifierStartAt)}.`] : []),
        ['Mã giữ chỗ của bạn: ', { bold: formatCode(registrationCode) }],
        SEAT_CODE_NOTE,
      ],
      button: { url: LOOKUP_URL },
    })
  },

  /** Giấy của cuộc thi đã sẵn sàng, gửi cho thí sinh không có tài khoản; refId là id EventRegistration. */
  CONTEST_CERTIFICATE: async (refId) => {
    const data = await guestRegistrationEmailData(refId)
    if (!data) return null
    return emailLayout({
      subject: `[APC] Giấy xác nhận ${data.event.title} của bạn đã có`,
      paragraphs: [
        `Thân chào bạn ${givenName(data.guestFullName)},\nCảm ơn bạn đã tham gia ${data.event.title}. Giấy xác nhận của bạn đã sẵn sàng, bạn mở đăng ký của mình rồi bấm Tải giấy nhé.`,
        ['Mã đăng ký của bạn: ', { bold: formatCode(data.registrationCode) }],
      ],
      actions: [{ label: 'Xem đăng ký của mình', url: LOOKUP_URL }],
      image: 'nang_ve',
    })
  },

  /** Xác nhận hủy đăng ký sự kiện của khách; refId là id EventRegistration. */
  EVENT_REGISTRATION_CANCELLED: async (refId) => {
    const data = await guestRegistrationEmailData(refId)
    if (!data) return null
    const { event } = data
    const name = withoutLinks(data.guestFullName)
    const title = event.title
    const time = formatVnDateTime(event.startAt)
    const subject = `[APC] Bạn đã hủy giữ chỗ: ${title}`
    const text = [
      `Thân chào bạn ${name},`,
      `Bạn đã hủy giữ chỗ ở buổi "${title}" (diễn ra lúc ${time}).`,
      event.status === 'PUBLISHED' ? `Nếu bạn muốn tham gia lại, bạn có thể giữ chỗ lần nữa trên trang Sự kiện trước khi hết hạn.` : 'Bạn theo dõi thông báo của CLB để biết tin mới nhé.',
    ].join('\n')
    const html = [
      `<p>Thân chào bạn ${escapeHtml(name)},</p>`,
      `<p>Bạn đã hủy giữ chỗ ở buổi <strong>${escapeHtml(title)}</strong> (diễn ra lúc ${escapeHtml(time)}).</p>`,
      event.status === 'PUBLISHED'
        ? '<p>Nếu bạn muốn tham gia lại, bạn có thể giữ chỗ lần nữa trên trang Sự kiện trước khi hết hạn.</p>'
        : '<p>Bạn theo dõi thông báo của CLB để biết tin mới nhé.</p>',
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

  /** Xác nhận hủy đăng ký sự kiện của thành viên (AC-09); refId là id EventRegistration. */
  EVENT_REGISTRATION_CANCELLED_MEMBER: async (refId) => {
    const data = await memberRegistrationEmailData(refId)
    if (!data) return null
    const { fullName, event } = data
    const title = event.title
    const time = formatVnDateTime(event.startAt)
    const portalUrl = `${PORTAL_EVENT_URL_BASE}/${event.id}`
    const subject = `[APC] Bạn đã hủy giữ chỗ: ${title}`
    const text = [
      `Thân chào bạn ${fullName},`,
      `Bạn đã hủy giữ chỗ ở buổi "${title}" (diễn ra lúc ${time}).`,
      event.status === 'PUBLISHED'
        ? `Nếu bạn muốn tham gia lại, bạn có thể giữ chỗ lần nữa trong Portal trước khi hết hạn: ${portalUrl}`
        : 'Bạn theo dõi thông báo của CLB để biết tin mới nhé.',
    ].join('\n')
    const html = [
      `<p>Thân chào bạn ${escapeHtml(fullName)},</p>`,
      `<p>Bạn đã hủy giữ chỗ ở buổi <strong>${escapeHtml(title)}</strong> (diễn ra lúc ${escapeHtml(time)}).</p>`,
      event.status === 'PUBLISHED'
        ? `<p>Nếu bạn muốn tham gia lại, bạn có thể <a href="${escapeHtml(portalUrl)}">giữ chỗ lần nữa trong Portal</a> trước khi hết hạn.</p>`
        : '<p>Bạn theo dõi thông báo của CLB để biết tin mới nhé.</p>',
    ].join('\n')
    return { subject, text, html }
  },

  /**
   * Link đặt lại mật khẩu; refId là id PasswordLink. Mã sinh ngay lúc gửi, database chỉ giữ băm: gửi lại thì thư sau có mã mới.
   * Mã và email nằm sau dấu `#` nên trình duyệt không gửi lên máy chủ, không vào nhật ký truy cập.
   */
  PASSWORD_LINK: async (linkId, recipient) => {
    const link = recipient ? await issueLinkToken(linkId, recipient) : null
    if (!recipient || !link) return null
    return emailLayout({
      subject: '[APC] Đặt lại mật khẩu Portal',
      paragraphs: [
        `Chào ${callName(link.fullName)},\nTụi mình vừa nhận được yêu cầu đặt lại mật khẩu cho tài khoản của bạn. Bạn bấm nút bên dưới để đặt mật khẩu mới nhé.`,
        ['Link dùng được một lần, tới ', { bold: formatVnTime(link.expiresAt) }, '.'],
        'Nếu bạn không yêu cầu, bạn cứ bỏ qua thư này. Mật khẩu của bạn vẫn như cũ.',
      ],
      actions: [{ label: 'Đặt mật khẩu mới', url: `${WEB_BASE_URL}/reset-password#token=${link.token}&email=${encodeURIComponent(recipient)}` }],
      image: 'nang_thu',
    })
  },

  /** Báo mật khẩu vừa được đặt lại bằng link; refId là id tài khoản. */
  PASSWORD_CHANGED: async (userId) => {
    const user = await db.user.findUnique({ where: { id: userId }, select: { fullName: true, passwordChangedAt: true } })
    if (!user?.passwordChangedAt) return null
    return emailLayout({
      subject: '[APC] Mật khẩu Portal của bạn vừa được đổi',
      paragraphs: [
        `Chào ${callName(user.fullName)},\nMật khẩu Portal của bạn vừa được đặt lại lúc ${formatVnDateTime(user.passwordChangedAt)}. Tụi mình cũng đã đăng xuất mọi thiết bị để đảm bảo an toàn.`,
        'Nếu không phải bạn đổi, bạn nhắn CLB ngay nhé để tụi mình khóa tài khoản giúp bạn.',
      ],
      actions: await fanpageLink(),
      image: 'song_ok',
    })
  },

  /** Email thử cấu hình gửi (POST /admin/email/test); refId là id tài khoản người bấm. */
  TEST: async (userId) => {
    const user = await db.user.findUnique({ where: { id: userId }, select: { fullName: true } })
    if (!user) return null
    const body = 'Đây là email thử từ APC Portal. Bạn nhận được email này nghĩa là phần gửi email đang chạy tốt.'
    return {
      subject: 'APC Portal: email thử',
      text: `Thân chào bạn ${user.fullName},\n\n${body}`,
      html: `<p>Thân chào bạn ${escapeHtml(user.fullName)},</p><p>${body}</p>`,
    }
  },

  /** Gửi thử một lời nhắn với dữ liệu mẫu; refId là khóa mẫu. Mẫu chỉ dành cho Zalo không bao giờ thành email. */
  TEMPLATE_TEST: async (refId) => {
    const key = MESSAGE_KEYS.find((item) => item === refId)
    if (!key || messageOf(key).channel !== 'EMAIL') return null
    const { samples, note, button } = messageOf(key)
    return compose(key, samples, { lines: note?.split('\n') ?? [], ...(button ? { button: { url: WEB_BASE_URL } } : {}) })
  },

  /**
   * Email báo hủy sự kiện cho người còn đăng ký (NTF-01, EVT-09);
   * refId là id sự kiện. Mỗi người nhận một dòng NotificationDelivery riêng, cùng refId.
   */
  EVENT_CANCELLED: async (eventId) => {
    const event = await db.event.findUnique({
      where: { id: eventId },
      select: { title: true, status: true, startAt: true, location: true, onlineUrl: true, cancelReason: true },
    })
    // Buổi đã được lấy lại thì không còn gì để báo hủy.
    if (!event || event.status === 'DRAFT') return null
    const when = vnMoment(event.startAt)
    // Không in link họp: buổi có thể vẫn diễn ra trong nội bộ.
    const place = event.location?.trim() || (event.onlineUrl ? 'Trực tuyến' : 'tụi mình sẽ báo bạn sau')
    const reason = event.cancelReason ?? ''
    // Buổi chỉ rút khỏi web khách thì không có lý do hủy: khi đó gửi câu chung bên dưới.
    const custom = await tryCompose(
      'EVENT_CANCELLED',
      { 'Tên buổi': event.title, 'Thời gian': when, 'Địa điểm': place, 'Lý do': reason },
      { button: { url: EVENTS_URL, kind: 'outline' } },
    )
    if (custom) return custom
    const body = [
      `Tụi mình đành hủy buổi "${event.title}", rất xin lỗi bạn.`,
      `Thời gian dự kiến: ${when}.`,
      reason ? `Lý do: ${reason}` : null,
      `Bạn không cần làm gì thêm với chỗ đã giữ, tụi mình vẫn lưu lại thông tin giữ chỗ của bạn.`,
    ]
      .filter((line) => line !== null)
      .join('\n')
    const html = [
      `<p>Tụi mình đành hủy buổi <strong>${escapeHtml(event.title)}</strong>, rất xin lỗi bạn.</p>`,
      `<p>Thời gian dự kiến: ${escapeHtml(when)}. Địa điểm: ${escapeHtml(place)}.</p>`,
      reason ? `<p>Lý do: ${escapeHtml(reason)}</p>` : null,
      `<p>Bạn không cần làm gì thêm với chỗ đã giữ, tụi mình vẫn lưu lại thông tin giữ chỗ của bạn.</p>`,
    ]
      .filter((line) => line !== null)
      .join('')
    return {
      subject: `[APC] Thông báo hủy ${event.title}`,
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
      { 'Tên': callName(app.applicantName), 'Đợt tuyển': app.recruitmentRound.title },
      {
        lines: [codeLine(app.profileCode), PROFILE_CODE_NOTE],
        button: { url: LOOKUP_URL },
      },
    )
  },

  /** Lịch phỏng vấn; refId là id Interview. */
  APPLICATION_INTERVIEW: (interviewId) => interviewInvite(interviewId, compose),

  /** Kết quả đã báo (Nhận, Dự bị, Không nhận); refId là id đơn. */
  APPLICATION_RESULT: (applicationId) => applicationResult(applicationId, compose),

  /**
   * Đơn đổi trạng thái; refId là id đơn. Đủ dữ liệu thì dùng lời nhắn tương ứng, chưa đủ (chưa xếp lịch, đợt chưa
   * có hạn trả lời) thì gửi câu không cần dữ liệu đó, không bao giờ để chỗ trống.
   */
  APPLICATION_STATUS: async (applicationId) => {
    const app = await db.membershipApplication.findUnique({
      where: { id: applicationId },
      select: applicationSelect,
    })
    if (!app) return null
    const interview = app.status === 'INTERVIEW' ? app.interviews[0] : undefined
    const custom = interview
      ? await interviewInvite(interview.id, tryCompose)
      : await applicationResult(applicationId, tryCompose)
    if (custom) return custom

    return plainStatus(app)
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
    const action = 'Trước ngày này, bạn giúp tụi mình bàn giao cho người kế nhiệm hoặc gia hạn vai theo quy trình của Ban Chủ nhiệm nhé.'
    return {
      subject: `[APC] Vai ${role} sắp hết hạn: ${name}`,
      text: [`Vai ${role} của ${name} sẽ hết hạn lúc ${date}.`, action].join('\n'),
      html: [
        `<p>Vai <strong>${escapeHtml(role)}</strong> của <strong>${escapeHtml(name)}</strong> sẽ hết hạn lúc <strong>${escapeHtml(date)}</strong>.</p>`,
        `<p>${action}</p>`,
      ].join('\n'),
    }
  },
} satisfies Record<string, Template>

export type EmailType = keyof typeof EMAIL_TEMPLATES

export const EMAIL_TYPES = Object.keys(EMAIL_TEMPLATES) as [EmailType, ...EmailType[]]

export function templateFor(type: string): Template | undefined {
  return Object.hasOwn(EMAIL_TEMPLATES, type) ? EMAIL_TEMPLATES[type as EmailType] : undefined
}
