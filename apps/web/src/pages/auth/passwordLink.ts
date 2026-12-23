import { api } from '../../lib/api'

/** Khớp khoảng cách giữa hai lần xin link của API. */
const RESEND_SECONDS = 60

/** Trang đặt mật khẩu chuyền sang trang Quên mật khẩu qua state của router: email, và lúc vừa gửi link. */
export type ForgotState = { email?: string; sentAt?: number }

export const requestLink = (email: string) => api('/auth/password-link', { body: { email } })

/** Link trong thư: `/reset-password#token=...&email=...`. Phần sau `#` không gửi lên máy chủ. */
export type LinkInfo = { token: string; email: string; /** link trong thư mời vào Portal lần đầu */ invite: boolean }

export function readLink(hash: string): LinkInfo {
  const values = new URLSearchParams(hash.replace(/^#/, ''))
  return { token: values.get('token') ?? '', email: values.get('email') ?? '', invite: values.has('invite') }
}

/** Còn bao nhiêu giây nữa mới gửi lại được; đồng hồ máy bị chỉnh lùi thì cũng không quá 60 giây. */
export const secondsToResend = (sentAt: number, now: number) => Math.min(RESEND_SECONDS, Math.max(0, Math.ceil(RESEND_SECONDS - (now - sentAt) / 1000)))

/** 48 → "0:48", 60 → "1:00". */
export const countdown = (seconds: number) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`
