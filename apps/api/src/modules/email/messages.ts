import { db } from '../../db/client.js'
import { formatVnDay, formatVnTime } from '../../lib/vnTime.js'
import { type EmailAction, type EmailImage, emailLayout, type EmailLine, WEB_BASE_URL } from './layout.js'

// Lời nhắn dùng chung cho email và tin Zalo (NTF-06). Lời gốc nằm ở đây; bản Ban Chủ nhiệm đã sửa nằm ở bảng
// message_templates. Mã đơn, mã đăng ký và link do mã nguồn tự nối, không nằm trong lời sửa được.

type Message = {
  group: 'RECRUITMENT' | 'EVENT' | 'CONTEST'
  label: string
  sentWhen: string
  channel: 'EMAIL' | 'ZALO'
  subject: string
  body: string
  /** mục tự điền dùng được trong mẫu, kèm giá trị để xem trước và gửi thử */
  samples: Record<string, string>
  /** mục bắt buộc phải còn trong nội dung */
  required?: string[]
  /** phần web tự nối sau lời nhắn: câu mẫu (mỗi dòng một đoạn), nhãn và kiểu nút, hình */
  note?: string
  button?: string
  buttonKind?: 'outline' | 'zalo'
  image?: EmailImage
}

const SIGN = '\n\nThân mến,\nBan Chủ nhiệm APC'

/** Câu dặn đi sau mã đơn, mã giữ chỗ. */
export const PROFILE_CODE_NOTE = 'Bạn lưu lại mã này để xem đơn cùng email của mình nhé.'
export const SEAT_CODE_NOTE = 'Bạn dùng mã này cùng email để xem lại hoặc hủy giữ chỗ nhé.'

const EVENT_SAMPLES = { 'Tên buổi': 'Workshop Git', 'Thời gian': '18:00 thứ Sáu 08/01', 'Địa điểm': 'Phòng 502' }

export const MESSAGES = {
  APPLICATION_SUBMITTED: {
    group: 'RECRUITMENT', label: 'Đã nhận đơn', sentWhen: 'Tự gửi sau khi nộp đơn', channel: 'EMAIL',
    subject: '[APC] Tụi mình đã nhận được đơn của bạn',
    body: `Thân chào bạn {Tên},\nTụi mình đã nhận được đơn của bạn. Khi có tin mới, tụi mình sẽ báo cho bạn ngay.`,
    samples: { 'Tên': 'Hân', 'Đợt tuyển': 'Tuyển thành viên học kỳ 2' },
    note: `Mã đơn của bạn: 7K2F 9MXD 3HQ8\n${PROFILE_CODE_NOTE}`, button: 'Xem đơn của mình', image: 'nang_thu',
  },
  APPLICATION_INTERVIEW: {
    group: 'RECRUITMENT', label: 'Hẹn phỏng vấn', sentWhen: 'Gửi khi bạn bấm Hẹn', channel: 'EMAIL',
    subject: '[APC] Mời bạn phỏng vấn',
    body: `Thân chào bạn {Tên},\nBạn đã qua vòng đơn rồi! Tụi mình hẹn bạn lúc {Giờ hẹn}, {Địa điểm hoặc link}, khoảng 15 tới 30 phút cùng {Người phỏng vấn}.\nNếu bạn bận vào giờ này, bạn có thể xin đổi giờ trong đơn nhé.${SIGN}`,
    samples: {
      'Tên': 'Hân', 'Giờ hẹn': '18:00 thứ Tư 23/12', 'Địa điểm hoặc link': 'online: meet.example.com/apc-pv',
      'Người phỏng vấn': 'Minh Anh và An Khang', 'Ban': 'Ban Truyền thông', 'Hạn trả lời': 'thứ Hai 04/01',
    },
    note: 'Mã đơn của bạn: 7K2F 9MXD 3HQ8', button: 'Mở đơn', image: 'song_ok',
  },
  APPLICATION_ACCEPTED: {
    group: 'RECRUITMENT', label: 'Nhận', sentWhen: 'Gửi khi bạn báo ở mục Báo kết quả', channel: 'EMAIL',
    subject: '[APC] Chúc mừng {Tên}, bạn đã đậu vào APC!',
    body: `Thân chào bạn {Tên},\nChúc mừng bạn đã đậu vào APC. Buổi đầu tiên diễn ra lúc {Buổi đầu tiên}.\nBạn trả lời trước {Hạn trả lời} để tụi mình giữ chỗ cho bạn ở {Ban} nhé. Sau khi bạn trả lời, tụi mình sẽ nhắn riêng mật khẩu Portal qua Zalo.${SIGN}`,
    samples: { 'Tên': 'Hân', 'Ban': 'Ban Truyền thông', 'Buổi đầu tiên': '19:00 thứ Sáu 08/01', 'Hạn trả lời': 'thứ Hai 04/01', 'Đợt tuyển': 'Tuyển thành viên học kỳ 2' },
    note: 'Mã đơn của bạn: 7K2F 9MXD 3HQ8', button: 'Trả lời', image: 'lua_the',
  },
  APPLICATION_WAITLISTED: {
    group: 'RECRUITMENT', label: 'Dự bị', sentWhen: 'Gửi khi bạn báo ở mục Báo kết quả', channel: 'EMAIL',
    subject: '[APC] Kết quả đơn vào APC',
    body: `Thân chào bạn {Tên},\nCảm ơn bạn đã dành thời gian cho APC. Đợt này bạn đang ở danh sách dự bị. Khi có chỗ, tụi mình sẽ nhắn bạn ngay nhé.${SIGN}`,
    samples: { 'Tên': 'Nhi', 'Đợt tuyển': 'Tuyển thành viên học kỳ 2' },
    note: 'Mã đơn của bạn: 7K2F 9MXD 3HQ8', button: 'Xem đơn của mình', image: 'song_omvai',
  },
  APPLICATION_REJECTED: {
    group: 'RECRUITMENT', label: 'Không nhận', sentWhen: 'Gửi khi bạn báo ở mục Báo kết quả', channel: 'EMAIL',
    subject: '[APC] Kết quả đơn vào APC',
    body: `Thân chào bạn {Tên},\nCảm ơn bạn đã dành thời gian cho APC. Lần này tụi mình chưa thể nhận bạn, nhưng đợt sau bạn cứ thoải mái nộp đơn lại, còn các sự kiện của CLB thì lúc nào cũng mở đón bạn.${SIGN}`,
    samples: { 'Tên': 'Nhi', 'Đợt tuyển': 'Tuyển thành viên học kỳ 2' },
    button: 'Xem sự kiện mở cho mọi người', buttonKind: 'outline', image: 'song_omvai',
  },
  TEMPORARY_PASSWORD: {
    group: 'RECRUITMENT', label: 'Mật khẩu tạm', sentWhen: 'Chỉ nhắn Zalo, không gửi email', channel: 'ZALO',
    subject: '[APC] Mật khẩu tạm',
    body: 'Chào bạn {Tên}, tài khoản APC Portal của bạn đã sẵn sàng.\nBạn vào {Trang đăng nhập}, đăng nhập bằng email {Email đăng nhập} và mật khẩu tạm {Mật khẩu}.\nMật khẩu dùng được trong 72 giờ, vào rồi bạn đặt mật khẩu riêng nhé.',
    samples: { 'Tên': 'Hân', 'Trang đăng nhập': `${WEB_BASE_URL}/login`, 'Email đăng nhập': 'han.le@st.umt.edu.vn', 'Mật khẩu': 'abcd-efgh-jkmn-pqrs-tuvw' },
    required: ['Email đăng nhập', 'Mật khẩu'],
  },
  REGISTRATION_CONFIRMED: {
    group: 'EVENT', label: 'Xác nhận giữ chỗ', sentWhen: 'Tự gửi khi giữ chỗ', channel: 'EMAIL',
    subject: '[APC] Bạn đã giữ chỗ: {Tên buổi}',
    body: 'Thân chào bạn {Tên},\nTụi mình đã giữ chỗ cho bạn ở {Tên buổi}.\nThời gian: {Thời gian}\nĐịa điểm: {Địa điểm}\n\nHẹn gặp bạn nhé.',
    samples: { 'Tên': 'Hân', ...EVENT_SAMPLES, 'Thời gian': '18:00 đến 20:00 thứ Sáu 08/01' },
    note: `Mã giữ chỗ của bạn: 7K2F 9MXD 3HQ8\n${SEAT_CODE_NOTE}`, button: 'Xem vé', image: 'nang_ve',
  },
  EVENT_RESCHEDULED: {
    group: 'EVENT', label: 'Đổi giờ hoặc phòng', sentWhen: 'Gửi khi bạn lưu giờ mới', channel: 'EMAIL',
    subject: '[APC] {Tin ngắn}',
    body: 'Thân chào bạn {Tên},\n{Thay đổi}. Nếu không đi được, bạn hủy giữ chỗ giúp tụi mình nhé.\n\nThời gian: {Thời gian}\nĐịa điểm: {Địa điểm}',
    samples: {
      'Tên': 'Hân', 'Tin ngắn': 'Đổi giờ: Workshop Git sang 19:00', 'Thay đổi': 'Buổi này sẽ bắt đầu trễ hơn 30 phút, vẫn ở Phòng 502',
      ...EVENT_SAMPLES, 'Thời gian': '19:00 đến 21:00 thứ Sáu 08/01',
    },
    button: 'Xem vé', image: 'nang_gio',
  },
  EVENT_CANCELLED: {
    group: 'EVENT', label: 'Hủy buổi', sentWhen: 'Gửi khi bạn bấm Hủy buổi', channel: 'EMAIL',
    subject: '[APC] Thông báo hủy {Tên buổi}',
    body: 'Chào bạn,\nTụi mình đành hủy {Tên buổi} dự kiến lúc {Thời gian}, rất xin lỗi bạn.\nLý do: {Lý do}\n\nBạn không cần làm gì thêm với chỗ đã giữ. Khi có ngày mới, tụi mình sẽ cập nhật lên lịch ngay.',
    samples: { ...EVENT_SAMPLES, 'Lý do': 'diễn giả có việc bận đột xuất' },
    button: 'Xem buổi khác', buttonKind: 'outline', image: 'song_vay',
  },
  CONTEST_REMINDER: {
    group: 'CONTEST', label: 'Trước ngày thi', sentWhen: 'Tự gửi trước một ngày: giờ có mặt, phòng, đồ cần mang theo', channel: 'EMAIL',
    subject: '[APC] Giờ và phòng thi {Tên cuộc thi}',
    body: 'Chào bạn {Tên},\nTụi mình hẹn gặp bạn ở {Vòng thi} {Ngày thi}.\n\n{Cần nhớ}',
    samples: {
      'Tên': 'Hân', 'Tên cuộc thi': 'APC Contest 2', 'Vòng thi': 'vòng chung kết', 'Ngày thi': 'thứ Bảy 17/04',
      'Cần nhớ': '• Có mặt từ 12:30, thi từ 13:00\n• Phòng 501, tòa nhà Sáng tạo\n• Mang theo: thẻ sinh viên, giấy nháp, bút',
    },
    required: ['Cần nhớ'],
    button: 'Vào nhóm Zalo cuộc thi', buttonKind: 'zalo', image: 'vat_cuocthi',
  },
} satisfies Record<string, Message>

export type MessageKey = keyof typeof MESSAGES
export const MESSAGE_KEYS = Object.keys(MESSAGES) as [MessageKey, ...MessageKey[]]
export const messageOf = (key: MessageKey): Message => MESSAGES[key]

const TOKEN = /\{([^{}]*)\}/g

/** Thiếu dữ liệu cho mục tự điền: thư không được gửi với chỗ trống. */
export class MissingDataError extends Error {
  constructor(names: string[]) {
    super(`Thiếu dữ liệu cho mục ${names.join(', ')}`)
  }
}

export type Values = Record<string, string | null | undefined>

export function fill(text: string, values: Values) {
  const missing = new Set<string>()
  const filled = text.replace(TOKEN, (_, name: string) => {
    const value = Object.hasOwn(values, name) ? values[name]?.trim() : undefined
    if (!value) missing.add(name)
    return value ?? ''
  })
  if (missing.size) throw new MissingDataError([...missing])
  return filled
}

/** Như `fill`, nhưng còn mục chưa có dữ liệu thì trả null. */
export function tryFill(text: string, values: Values) {
  try {
    return fill(text, values)
  } catch (error) {
    if (error instanceof MissingDataError) return null
    throw error
  }
}

/** Lỗi của lời nhắn đang sửa, null là lưu được. */
export function templateProblem(key: MessageKey, field: 'subject' | 'body', value: string): string | null {
  const { samples, required = [] } = messageOf(key)
  const unknown = [...value.matchAll(TOKEN)].map((match) => match[1]!).filter((name) => !Object.hasOwn(samples, name))
  if (unknown.length) return `Mẫu này không có mục {${unknown[0]}}. Bạn chọn mục ở hàng "Chèn mục tự điền" nhé.`
  if (/[{}]/.test(value.replace(TOKEN, ''))) return 'Có dấu ngoặc nhọn chưa khép, bạn kiểm tra lại giúp tụi mình nhé.'
  if (field === 'subject') return value.startsWith('[APC]') ? null : 'Tiêu đề cần bắt đầu bằng [APC].'
  const lost = required.find((name) => !value.includes(`{${name}}`))
  return lost ? `Mẫu này cần giữ mục {${lost}}.` : null
}

/**
 * `button` lấy nhãn và kiểu của mẫu khi không ghi riêng; `links` là các link phụ đứng cạnh.
 * `subject`: tiêu đề riêng; `before`: câu đứng trước lời của mẫu.
 * `body`: lời viết riêng cho bản ghi này, thay lời của mẫu; còn mục không điền được thì vẫn dùng lời của mẫu.
 */
export type Extras = { lines?: EmailLine[]; button?: Omit<EmailAction, 'label'> & { label?: string }; links?: EmailAction[]; body?: string | null; subject?: string; before?: string }

/** Điền lời đang dùng (bản đã sửa hoặc lời gốc) rồi nối phần của mã nguồn. Thiếu dữ liệu thì ném MissingDataError. */
export async function compose(key: MessageKey, values: Values, { lines = [], button, links = [], body: ownBody, subject: ownSubject, before = '' }: Extras = {}) {
  const message = messageOf(key)
  const saved = await db.messageTemplate.findUnique({ where: { key }, select: { subject: true, body: true } })
  const subject = ownSubject ?? fill((saved ?? message).subject, values).replace(/[\r\n]+/g, ' ')
  const body = before + ((ownBody && tryFill(ownBody, values)) || fill((saved ?? message).body, values))
  const paragraphs = body.split(/\n{2,}/)
  // Mã đơn đứng trên lời ký, không rơi xuống dưới tên người gửi.
  const end = paragraphs.length - (paragraphs.at(-1)?.startsWith('Thân mến') ? 1 : 0)
  const email = emailLayout({
    subject,
    paragraphs: [...paragraphs.slice(0, end), ...lines, ...paragraphs.slice(end)],
    actions: [...(button ? [{ kind: message.buttonKind ?? 'primary', ...button, label: button.label ?? message.button! } satisfies EmailAction] : []), ...links],
    ...(message.image ? { image: message.image } : {}),
  })
  // `zalo` là riêng lời nhắn, không kèm mã hay link, để chép sang khung chat.
  return { ...email, zalo: body }
}

/** Như `compose`, nhưng thiếu dữ liệu thì trả null để nơi gọi gửi câu thông báo chung. */
export async function tryCompose(...args: Parameters<typeof compose>) {
  try {
    return await compose(...args)
  } catch (error) {
    if (error instanceof MissingDataError) return null
    throw error
  }
}

/** "18:00 thứ Tư 23/12" theo giờ Việt Nam. */
export const vnMoment = (value: Date) => `${formatVnTime(value)} ${formatVnDay(value)}`
