import { useEffect, useRef, useState } from 'react'

import { hideToast, useCurrentToast } from '../hooks/useToast'
import { Icon } from './Icon'

/** Chỗ hiện lời báo của `useToast`, đặt một lần ở RootLayout. */
export function Toaster() {
  const toast = useCurrentToast()
  const box = useRef<HTMLDivElement>(null)
  // Đang trỏ chuột hoặc đứng ở nút phụ thì chưa ẩn, để kịp đọc và bấm.
  const [held, setHeld] = useState(false)

  // Mở lại mỗi lần có lời mới để nằm trên hộp thoại đang mở.
  useEffect(() => {
    if (!toast) return
    const element = box.current
    element?.showPopover()
    return () => element?.hidePopover()
  }, [toast])

  useEffect(() => {
    if (!toast || held) return
    const timer = setTimeout(hideToast, 5000)
    return () => clearTimeout(timer)
  }, [toast, held])

  return (
    <>
      <p role="status" className="sr-only">
        {toast && <span key={toast.id}>{toast.text}</span>}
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
                type="button"
                onClick={() => {
                  setHeld(false)
                  hideToast()
                  toast.action?.onClick()
                }}
              >
                {toast.action.label}
              </button>
            )}
          </div>
        </div>
      )}
    </>
  )
}
