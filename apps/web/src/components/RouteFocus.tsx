import { useEffect, useRef } from 'react'
import { useLocation } from 'react-router-dom'

function focus(target: HTMLElement) {
  target.tabIndex = -1
  target.style.outline = 'none'
  target.focus({ preventScroll: true })
}

/**
 * Sang trang khác thì đưa tiêu điểm tới tiêu đề trang, để trình đọc màn hình đọc trang mới và phím Tab đi tiếp từ đó.
 * Tiêu đề còn chờ dữ liệu thì đợi, trừ khi người dùng đã tự chuyển tiêu điểm đi nơi khác.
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
    const title = main?.querySelector('h1')
    if (title) return focus(title)
    if (main) focus(main)

    const waiting = document.activeElement
    const observer = new MutationObserver(() => {
      const now = document.activeElement
      if (now !== waiting && now !== document.body) return observer.disconnect()
      const heading = document.querySelector<HTMLElement>('main h1')
      if (!heading) return
      observer.disconnect()
      focus(heading)
    })
    observer.observe(document.body, { childList: true, subtree: true })
    return () => observer.disconnect()
  }, [pathname, hash])
  return null
}
