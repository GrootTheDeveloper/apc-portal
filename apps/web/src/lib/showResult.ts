import type { NavigateFunction } from 'react-router-dom'

import { showToast } from '../hooks/useToast'

/** Gửi xong thì hiện kết quả ngay tại trang gửi. Bạn đã sang trang khác thì chỉ báo một câu, kèm nút mở kết quả. */
export function showResult(navigate: NavigateFunction, pathname: string, state: object, done: { text: string; label: string }) {
  const here = window.location.pathname === pathname
  const open = () => void navigate(pathname, { replace: here, state })
  if (here) open()
  else showToast(done.text, { label: done.label, onClick: open })
}
