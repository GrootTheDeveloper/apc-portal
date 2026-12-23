import { type ReactNode, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'

import { useSite } from '../hooks/useSite'
import { Button } from './Button'

/** Hộp báo khi CLB chưa có địa chỉ UMTOJ. Là <dialog> modal nên Esc đóng được và đóng xong tiêu điểm về chỗ cũ. */
export function UmtojNotice({ onClose }: { onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => ref.current?.showModal(), [])
  return createPortal(
    <dialog ref={ref} aria-labelledby="umtoj-notice" onClose={onClose} className="confirm-dialog confirm-sheet w-[min(440px,calc(100vw-32px))] rounded-[14px] bg-paper p-0 text-left text-ink backdrop:bg-ink/60">
      <form method="dialog" className="grid gap-4 p-5">
        <h2 id="umtoj-notice" className="text-balance font-display text-[29px] font-extrabold leading-[1.05]">
          UMTOJ đang được bổ sung link
        </h2>
        <p className="text-[16px] font-normal leading-normal">Tụi mình đang cập nhật địa chỉ mới của UMTOJ, bạn quay lại sau nhé.</p>
        <Button type="submit">Mình biết rồi</Button>
      </form>
    </dialog>,
    document.body,
  )
}

/** Nút UMTOJ của trang khách: có địa chỉ thì mở thẻ mới, chưa có thì mở hộp báo. `external` chỉ hiện khi thật sự mở thẻ mới. */
export function UmtojLink({ className, children, external }: { className: string; children: ReactNode; external?: ReactNode }) {
  const { umtojUrl } = useSite().site.settings
  const [asking, setAsking] = useState(false)
  if (umtojUrl)
    return (
      <a href={umtojUrl} target="_blank" rel="noopener noreferrer" className={className}>
        {children}
        {external}
      </a>
    )
  return (
    <>
      <button type="button" aria-haspopup="dialog" onClick={() => setAsking(true)} className={className}>
        {children}
      </button>
      {asking && <UmtojNotice onClose={() => setAsking(false)} />}
    </>
  )
}
