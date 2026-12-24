import { useEffect, useRef, useState } from 'react'

import { hideToast, useCurrentToast } from '../hooks/useToast'
import { Icon } from './Icon'

/** Chỗ hiện lời báo của `useToast`, đặt một lần ở RootLayout. */
export function Toaster() {
  const toast = useCurrentToast()
  const box = useRef<HTMLDivElement>(null)
  const button = useRef<HTMLButtonElement>(null)
  /** chỗ con trỏ đứng trước khi sang nút phụ, để quay về */
  const origin = useRef<HTMLElement | null>(null)
  // Đang trỏ chuột hoặc đứng ở nút phụ thì chưa ẩn, để kịp đọc và bấm.
  const [held, setHeld] = useState(false)

  // Mở lại mỗi lần có lời mới để nằm trên hộp thoại đang mở.
  useEffect(() => {
    if (!toast) return
    const element = box.current
    element?.showPopover?.()
    return () => element?.hidePopover?.()
  }, [toast])

  useEffect(() => {
    if (!toast || held) return
    // Câu càng dài càng cần thêm giờ đọc: "Đã lưu hồ sơ của bạn" khoảng 3 giây.
    const timer = setTimeout(hideToast, Math.max(toast.action ? 10_000 : 0, 2000 + toast.text.length * 60))
    return () => clearTimeout(timer)
  }, [toast, held])

  // Lời báo nằm cuối trang, Tab tới đó thì đã ẩn mất: phím Tab đầu tiên sau khi có lời báo đi thẳng tới nút phụ.
  useEffect(() => {
    if (!toast?.action) return
    function onKeyDown(event: KeyboardEvent) {
      if (event.key !== 'Tab' || event.shiftKey || document.querySelector('dialog[open]')) return
      document.removeEventListener('keydown', onKeyDown)
      origin.current = document.activeElement as HTMLElement | null
      event.preventDefault()
      button.current?.focus()
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [toast])

  return (
    <>
      <p role="status" className="sr-only">
        {toast && (
          <span key={toast.id}>
            {toast.text}
            {toast.action && `. Bấm Tab để tới nút ${toast.action.label}.`}
          </span>
        )}
      </p>
      {toast && (
        <div
          ref={box}
          popover="manual"
          className="toast"
          onPointerEnter={() => setHeld(true)}
          onPointerLeave={() => setHeld(false)}
          onFocus={() => setHeld(true)}
          onBlur={() => setHeld(false)}
        >
          <div>
            <Icon name="check_circle" className="text-[24px] text-apc-gold-soft" />
            <b aria-hidden>{toast.text}</b>
            {toast.action && (
              <button
                ref={button}
                type="button"
                onKeyDown={(event) => {
                  if (event.key !== 'Tab' || !origin.current?.isConnected) return
                  // Tab: về chỗ cũ rồi để trình duyệt đi tiếp từ đó. Shift Tab: dừng ở chỗ cũ.
                  if (event.shiftKey) event.preventDefault()
                  origin.current.focus()
                }}
                onClick={() => {
                  setHeld(false)
                  hideToast()
                  if (origin.current?.isConnected) origin.current.focus()
                  origin.current = null
                  toast.action?.onClick()
                }}
              >
                {toast.action.label}
              </button>
            )}
            <button
              type="button"
              aria-label="Đóng lời báo"
              onClick={() => {
                setHeld(false)
                hideToast()
              }}
              className="grid w-11 shrink-0 place-items-center !p-0"
            >
              <Icon name="close" className="text-[22px]" />
            </button>
          </div>
        </div>
      )}
    </>
  )
}
