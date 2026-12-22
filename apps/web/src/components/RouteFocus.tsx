import { useEffect, useRef } from 'react'
import { useLocation } from 'react-router-dom'

/**
 * Sang trang khác thì đưa tiêu điểm tới tiêu đề trang, để trình đọc màn hình đọc trang mới và phím Tab đi tiếp từ đó.
 * Mở, đóng modal thì không đụng vào: modal tự giữ và tự trả tiêu điểm. Đặt một lần, sau RootLayout.
 */
export function RouteFocus() {
  const { pathname, hash } = useLocation()
  const last = useRef({ pathname, modal: false })
  useEffect(() => {
    const previous = last.current
    const modal = document.querySelector('dialog[open]') !== null
    last.current = { pathname, modal }
    if (previous.pathname === pathname || previous.modal || modal || hash) return
    const main = document.querySelector('main')
    // Trang tự đưa con trỏ vào ô nhập của mình thì để yên.
    if (main?.contains(document.activeElement)) return
    const target = main?.querySelector('h1') ?? main
    if (!target) return
    target.tabIndex = -1
    target.style.outline = 'none'
    target.focus({ preventScroll: true })
  }, [pathname, hash])
  return null
}
