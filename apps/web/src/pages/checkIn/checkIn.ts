import { ApiError } from '../../lib/api'
import { formatTime } from '../../lib/format'

export type CheckInEvent = { id: string; title: string; startAt: string; location: string | null; isOnline: boolean }

/** POST /portal/check-in/lookup. `free`: buổi không cần giữ chỗ. */
export type MemberLookup = { event: CheckInEvent; seat: 'free' | 'held' | 'none'; present: boolean; checkedInAt: string | null }
/** POST /portal/check-in. `first` là false khi đã có mặt từ trước. */
export type MemberResult = { first: boolean; checkedInAt: string; event: CheckInEvent; presentCount: number }

/** POST /public/check-ins. Mã chỉ có ở lượt vừa giữ chỗ, người chỉ gõ email thì không thấy. */
export type GuestResult =
  | { status: 'NEEDS_INFO' }
  | { status: 'PRESENT'; event: CheckInEvent; name: string; checkedInAt: string; registrationCode: string | null; guestCertificate: boolean }

/** Mã 6 số trong phần sau dấu # hoặc trong địa chỉ; "482 917" cũng nhận. Không phải mã thì null. */
export function readCode(text: string | undefined): string | null {
  const digits = (text ?? '').replace(/%20|[#\s]/g, '')
  return /^\d{6}$/.test(digits) ? digits : null
}

// Mã giữ trong tab để đi đăng nhập rồi quay lại không phải quét lần nữa, và không nằm lại trên thanh địa chỉ.
const KEY = 'apc-check-in'
/** trình duyệt chặn sessionStorage thì vẫn nhớ được tới khi tải lại trang */
let memory: string | null = null

export function keepCode(code: string | null) {
  memory = code
  try {
    if (code) sessionStorage.setItem(KEY, code)
    else sessionStorage.removeItem(KEY)
  } catch {
    // Chỉ còn bản trong bộ nhớ.
  }
}

export function keptCode(): string | null {
  try {
    return readCode(sessionStorage.getItem(KEY) ?? undefined) ?? memory
  } catch {
    return memory
  }
}

const EVENT_KEY = 'apc-check-in-event'

/** Nhớ buổi vừa tra được bằng mã này: chốt xong thì mã bị xóa, còn id buổi thì quét lại vẫn báo đúng là đã chốt. */
export function keepEvent(code: string, eventId: string) {
  try {
    sessionStorage.setItem(EVENT_KEY, `${code}:${eventId}`)
  } catch {
    // Không nhớ được thì lần quét sau chỉ báo mã chưa khớp.
  }
}

/** Phần gửi đi để tra buổi theo mã. */
export function lookupBody(code: string | null): { code: string | null; eventId?: string } {
  try {
    const [keptFor, eventId] = (sessionStorage.getItem(EVENT_KEY) ?? '').split(':')
    if (code && keptFor === code && eventId) return { code, eventId }
  } catch {
    // Tra bằng mã là đủ.
  }
  return { code }
}

/** "Phòng 502, bắt đầu lúc 19:00" */
export function placeLine({ location, isOnline, startAt }: CheckInEvent): string {
  const place = location ?? (isOnline ? 'Online' : null)
  return `${place ? `${place}, bắt đầu` : 'Bắt đầu'} lúc ${formatTime(startAt)}`
}

/** Cùng các cột mốc số buổi ở trang Hành trình. */
const MILESTONES = [1, 5, 10]

/** Mốc đang tới hoặc vừa chạm; qua mốc cuối thì null. */
export function milestone(count: number): { need: number; text: string } | null {
  const need = MILESTONES.find((value) => value >= count)
  if (!need) return null
  if (count < need) return { need, text: `Còn ${need - count} buổi nữa là tới mốc ${need} buổi` }
  return { need, text: need === 1 ? 'Bạn đã chạm mốc buổi đầu tiên' : `Bạn đã chạm mốc ${need} buổi` }
}

/** Lỗi thuộc về mã đang gõ (sai mã, sai dạng, thử quá nhiều): quay về ô nhập mã. */
export const isCodeError = (error: ApiError | undefined): boolean => !!error && [404, 422, 429].includes(error.status)

export const toApiError = (caught: unknown) => (caught instanceof ApiError ? caught : new ApiError(0, 'unknown', 'Tụi mình chưa làm được việc này. Bạn thử lại giúp nhé.'))
