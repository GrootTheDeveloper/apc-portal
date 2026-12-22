import { loadConfig } from '../../config.js'
import { db } from '../../db/client.js'

// Lời nhắn dùng chung cho email và tin Zalo (NTF-06). Lời gốc nằm ở đây; bản Ban Chủ nhiệm đã sửa nằm ở bảng
// message_templates. Mã đơn, mã đăng ký và link do mã nguồn tự nối, không nằm trong lời sửa được.

export const WEB_BASE_URL = loadConfig().WEB_URL.replace(/\/+$/, '')

export const escapeHtml = (value: string) => value.replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`)

type Message = {
  group: 'RECRUITMENT' | 'EVENT'
  label: string
  sentWhen: string
  channel: 'EMAIL' | 'ZALO'
  subject: string
  body: string
  /** mục tự điền dùng được trong mẫu, kèm giá trị để xem trước và gửi thử */
  samples: Record<string, string>
  /** mục bắt buộc phải còn trong nội dung */
  required?: string[]
  /** phần web tự nối sau lời nhắn: câu mẫu, nhãn nút, hình */
  note?: string
  button?: string
  image?: string
}

const SIGN = '\n\nThân mến,\nBan Chủ nhiệm APC'
const EVENT_SAMPLES = { 'Tên buổi': 'Workshop Git', 'Thời gian': '18:00 thứ Sáu 08/01', 'Địa điểm': 'Phòng 502' }

export const MESSAGES = {
  APPLICATION_SUBMITTED: {
    group: 'RECRUITMENT', label: 'Đã nhận đơn', sentWhen: 'Tự gửi sau khi nộp đơn', channel: 'EMAIL',
    subject: '[APC] Tụi mình đã nhận được đơn của bạn',
    body: `Thân chào bạn {Tên},\nTụi mình đã nhận được đơn của bạn cho đợt {Đợt tuyển}. Khi có tin mới, tụi mình sẽ báo cho bạn ngay.${SIGN}`,
    samples: { 'Tên': 'Hân', 'Đợt tuyển': 'Tuyển thành viên học kỳ 2' },
    note: 'Mã đơn của bạn: 7K2F9MXD3HQ8', button: 'Xem đơn của mình', image: 'nang_thu',
  },
  APPLICATION_INTERVIEW: {
    group: 'RECRUITMENT', label: 'Hẹn phỏng vấn', sentWhen: 'Gửi khi bạn bấm Hẹn', channel: 'EMAIL',
    subject: '[APC] Mời bạn phỏng vấn',
    body: `Thân chào bạn {Tên},\nCảm ơn bạn đã nộp đơn. Tụi mình rất vui báo bạn đã qua vòng đơn.\nTụi mình hẹn bạn vào {Giờ hẹn}, {Địa điểm hoặc link}, khoảng 15 đến 30 phút cùng {Người phỏng vấn}.\nNếu bạn bận vào giờ này, bạn nhắn fanpage để tụi mình đổi giờ nhé.${SIGN}`,
    samples: {
      'Tên': 'Hân', 'Giờ hẹn': '18:00 thứ Tư 23/12', 'Địa điểm hoặc link': 'online: meet.example.com/apc-pv',
      'Người phỏng vấn': 'Minh Anh và An Khang', 'Ban': 'Ban Truyền thông', 'Hạn trả lời': 'thứ Hai 04/01',
    },
    button: 'Mở link phỏng vấn', image: 'song_quen',
  },
  APPLICATION_ACCEPTED: {
    group: 'RECRUITMENT', label: 'Nhận', sentWhen: 'Gửi khi bạn báo kết quả', channel: 'EMAIL',
    subject: '[APC] Chúc mừng {Tên}, bạn đã đậu vào APC!',
    body: `Thân chào bạn {Tên},\nChúc mừng bạn đã đậu vào APC. Buổi đầu tiên diễn ra lúc {Buổi đầu tiên}.\nBạn trả lời trước {Hạn trả lời} để tụi mình giữ chỗ cho bạn ở {Ban} nhé. Sau khi bạn trả lời, tụi mình sẽ nhắn riêng mật khẩu Portal qua Zalo.${SIGN}`,
    samples: { 'Tên': 'Hân', 'Ban': 'Ban Truyền thông', 'Buổi đầu tiên': '19:00 thứ Sáu 08/01', 'Hạn trả lời': 'thứ Hai 04/01', 'Đợt tuyển': 'Tuyển thành viên học kỳ 2' },
    button: 'Trả lời', image: 'lua_the',
  },
  APPLICATION_WAITLISTED: {
    group: 'RECRUITMENT', label: 'Dự bị', sentWhen: 'Gửi khi bạn báo kết quả', channel: 'EMAIL',
    subject: '[APC] Kết quả đơn vào APC',
    body: `Thân chào bạn {Tên},\nCảm ơn bạn đã dành thời gian cho APC. Đợt này bạn đang ở danh sách dự bị. Khi có chỗ, tụi mình sẽ nhắn bạn ngay nhé.${SIGN}`,
    samples: { 'Tên': 'Nhi', 'Đợt tuyển': 'Tuyển thành viên học kỳ 2' },
    button: 'Xem đơn của mình', image: 'nhom_chung',
  },
  APPLICATION_REJECTED: {
    group: 'RECRUITMENT', label: 'Không nhận', sentWhen: 'Gửi khi bạn báo kết quả', channel: 'EMAIL',
    subject: '[APC] Kết quả đơn vào APC',
    body: `Thân chào bạn {Tên},\nCảm ơn bạn đã dành thời gian cho APC. Lần này tụi mình chưa thể nhận bạn, nhưng đợt sau bạn cứ thoải mái nộp đơn lại, còn các sự kiện của CLB thì lúc nào cũng mở đón bạn.${SIGN}`,
    samples: { 'Tên': 'Nhi', 'Đợt tuyển': 'Tuyển thành viên học kỳ 2' },
    button: 'Xem sự kiện mở cho mọi người', image: 'nhom_chung',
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
    samples: { 'Tên': 'Hân', ...EVENT_SAMPLES },
    note: 'Mã đăng ký của bạn: 7K2F9MXD3HQ8', button: 'Xem vé', image: 'nang_ve',
  },
  EVENT_CANCELLED: {
    group: 'EVENT', label: 'Hủy buổi', sentWhen: 'Gửi khi bạn bấm Hủy buổi', channel: 'EMAIL',
    subject: '[APC] Thông báo hủy {Tên buổi}',
    body: 'Chào bạn,\nTụi mình đành hủy {Tên buổi} dự kiến lúc {Thời gian}, rất xin lỗi bạn.\nLý do: {Lý do}\n\nChỗ bạn đã giữ không cần làm gì thêm nhé.',
    samples: { ...EVENT_SAMPLES, 'Lý do': 'diễn giả có việc bận đột xuất' },
    button: 'Xem buổi khác', image: 'song_vay',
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

export type Extras = { lines?: string[]; button?: { label?: string; url: string } }

/** Điền lời đang dùng (bản đã sửa hoặc lời gốc) rồi nối phần của mã nguồn. Thiếu dữ liệu thì ném MissingDataError. */
export async function compose(key: MessageKey, values: Values, { lines = [], button }: Extras = {}) {
  const message = messageOf(key)
  const saved = await db.messageTemplate.findUnique({ where: { key }, select: { subject: true, body: true } })
  const subject = fill((saved ?? message).subject, values).replace(/[\r\n]+/g, ' ')
  const body = fill((saved ?? message).body, values)
  const action = button && { label: button.label ?? message.button!, url: button.url }
  const text = [body, ...lines, action && `${action.label}: ${action.url}`].filter(Boolean).join('\n\n')
  const html = [
    '<div style="max-width:560px;font-family:Arial,sans-serif;font-size:16px;line-height:1.6;color:#081F3D">',
    message.image && `<p><img src="${escapeHtml(`${WEB_BASE_URL}/assets/mascot/${message.image}.webp`)}" alt="" width="96"></p>`,
    ...body.split(/\n{2,}/).map((paragraph) => `<p>${escapeHtml(paragraph).replaceAll('\n', '<br>')}</p>`),
    ...lines.map((line) => `<p><strong>${escapeHtml(line)}</strong></p>`),
    action &&
      `<p><a href="${escapeHtml(action.url)}" style="display:inline-block;padding:12px 20px;border-radius:8px;background:#C23B22;color:#ffffff;font-weight:bold;text-decoration:none">${escapeHtml(action.label)}</a></p>`,
    '</div>',
  ]
    .filter(Boolean)
    .join('\n')
  // `zalo` là riêng lời nhắn, không kèm mã hay link, để chép sang khung chat.
  return { subject, text, html, zalo: body }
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

const DAYS = ['Chủ nhật', 'thứ Hai', 'thứ Ba', 'thứ Tư', 'thứ Năm', 'thứ Sáu', 'thứ Bảy']

/** "thứ Tư 23/12" theo giờ Việt Nam. */
export function vnDay(value: Date) {
  const local = new Date(value.getTime() + 7 * 60 * 60 * 1000)
  const [, month, day] = local.toISOString().slice(0, 10).split('-')
  return `${DAYS[local.getUTCDay()]} ${day}/${month}`
}

/** "18:00 thứ Tư 23/12" theo giờ Việt Nam. */
export const vnMoment = (value: Date) => `${new Date(value.getTime() + 7 * 60 * 60 * 1000).toISOString().slice(11, 16)} ${vnDay(value)}`
