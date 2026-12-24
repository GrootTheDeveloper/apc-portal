import type { NavigateFunction } from 'react-router-dom'

import { showToast } from '../hooks/useToast'

const KEEP_MS = 30 * 60_000

/** Gửi xong thì hiện kết quả ngay tại trang gửi. Bạn đã sang trang khác thì chỉ báo một câu, kèm nút mở kết quả. */
export function showResult(navigate: NavigateFunction, pathname: string, result: Record<string, unknown> & { at?: number | undefined }, done: { text: string; label: string }) {
  const here = window.location.pathname === pathname
  const open = () => void navigate(pathname, { replace: here, state: { ...result, at: result.at ?? Date.now() } })
  if (here) open()
  else showToast(done.text, { label: done.label, onClick: open })
}

/** Đọc lại kết quả trong lịch sử của tab. Quá 30 phút thì thôi, để người ngồi sau ở máy dùng chung không mở được. */
export function resultOf<T extends object>(state: unknown, now = Date.now()): (T & { at: number }) | undefined {
  const at = (state as { at?: unknown } | null)?.at
  return typeof at === 'number' && now - at < KEEP_MS ? (state as T & { at: number }) : undefined
}
