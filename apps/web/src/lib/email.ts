import { formatTime, vnParts } from './format'

/** Mục tự điền trong lời nhắn: `{Tên}`, `{Giờ hẹn}`… */
export const TOKEN = /(\{[^{}]*\})/

/**
 * Điền lời nhắn ngay trên web (xem trước, tin Zalo có mật khẩu tạm). Mục thiếu dữ liệu giữ nguyên `{tên mục}` và được
 * kể trong `missing`: nơi gọi phải kiểm trước khi cho chép hay gửi.
 */
export function fillTemplate(template: string, values: Record<string, string | null | undefined>) {
  const missing = new Set<string>()
  const text = template.replace(/\{([^{}]*)\}/g, (token, name: string) => {
    const value = Object.hasOwn(values, name) ? values[name] : undefined
    if (!value) missing.add(name)
    return value || token
  })
  return { text, missing: [...missing] }
}

const REASONS: [RegExp, string][] = [
  [/SMTP_FROM/, 'Chưa kết nối hộp thư gửi'],
  [/Bản ghi gốc không còn/, 'Nội dung gốc không còn hoặc đã hết hiệu lực'],
  [/Không có mẫu email/, 'Loại thư này không còn được dùng'],
  [/EAUTH|\b535\b/, 'Hộp thư gửi bị từ chối đăng nhập'],
  [/ECONNREFUSED|ECONNECTION|ETIMEDOUT|ESOCKET|EDNS|EAI_AGAIN|\b421\b/, 'Chưa kết nối được máy chủ thư'],
  [/5\.2\.2|\b[45]52\b|mailbox full|quota/i, 'Hộp thư đã đầy'],
  [/5\.1\.1|\b550\b|user unknown|no such user/i, 'Không tìm thấy hộp thư này'],
]

/** Lỗi gửi thư nói bằng câu người quản trị hiểu được; nguyên văn vẫn xem ở trang chi tiết. */
export function errorReason(lastError: string | null) {
  if (!lastError) return 'Chưa gửi được thư này'
  if (lastError.startsWith('Thiếu dữ liệu')) return lastError
  return REASONS.find(([pattern]) => pattern.test(lastError))?.[1] ?? 'Máy chủ thư chưa nhận thư này'
}

const dayNumber = (value: string | Date) => {
  const { year, month, day } = vnParts(value)
  return Date.UTC(year, month - 1, day) / 86_400_000
}

/** "14:18 hôm nay", "21:40 hôm qua", "09:05 12/11" theo giờ Việt Nam. */
export function shortMoment(value: string, now = new Date()) {
  const age = dayNumber(now) - dayNumber(value)
  const { day, month } = vnParts(value)
  const date = age === 0 ? 'hôm nay' : age === 1 ? 'hôm qua' : `${String(day).padStart(2, '0')}/${String(month).padStart(2, '0')}`
  return `${formatTime(value)} ${date}`
}

/** Câu về thời điểm của một lượt gửi. */
export function deliveryTime(item: { status: string; createdAt: string; updatedAt: string; nextAttemptAt: string }, now = new Date()) {
  if (item.status === 'SENDING') return 'Đang gửi'
  if (item.status === 'SENT') return shortMoment(item.updatedAt, now)
  if (item.status === 'FAILED') return shortMoment(item.createdAt, now)
  const minutes = Math.max(1, Math.ceil((new Date(item.nextAttemptAt).getTime() - now.getTime()) / 60_000))
  return minutes < 60 ? `Sẽ gửi trong ${minutes} phút` : `Sẽ gửi lại lúc ${shortMoment(item.nextAttemptAt, now)}`
}
