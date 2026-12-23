import { useEffect, useRef, useState } from 'react'

import { Button } from './Button'
import { buttonClass } from './buttonClass'
import { Icon } from './Icon'

/**
 * Phiên mất giữa lúc còn chữ chưa lưu (hết hạn, đăng xuất ở thẻ khác, vừa được cấp lại mật khẩu): trang đang mở nằm yên phía sau,
 * che kín, chờ đăng nhập lại ở thẻ mới rồi viết tiếp (docs/04 mục 11.2). Không có cách đóng nào khác ngoài các nút.
 * `onBack` hỏi lại máy chủ, trả false khi vẫn chưa thấy đăng nhập. Quay về thẻ này thì AuthProvider cũng tự hỏi.
 */
export function SessionLost({ onBack, onLeave }: { onBack: () => Promise<boolean>; onLeave: () => void }) {
  const ref = useRef<HTMLDialogElement>(null)
  const [state, setState] = useState<'idle' | 'asking' | 'not-yet'>('idle')
  useEffect(() => {
    const dialog = ref.current
    dialog?.showModal()
    return () => dialog?.close()
  }, [])
  return (
    <dialog
      ref={ref}
      role="alertdialog"
      aria-label="Bạn cần đăng nhập lại"
      aria-describedby="session-lost"
      onCancel={(event) => event.preventDefault()}
      onKeyDown={(event) => event.key === 'Escape' && event.preventDefault()}
      className="confirm-dialog w-[min(560px,calc(100vw-32px))] rounded-[14px] bg-paper p-5 text-ink backdrop:bg-ink"
    >
      <h2 className="text-balance font-display text-[24px] font-bold leading-tight">Bạn cần đăng nhập lại</h2>
      <p id="session-lost" className="mt-3">
        Phiên đăng nhập vừa kết thúc, còn phần bạn đang viết vẫn nằm nguyên ở đây. Bạn đăng nhập lại ở thẻ mới, xong quay về thẻ này để viết tiếp nhé.
      </p>
      <p role="status" className={state === 'not-yet' ? 'mt-3 font-bold text-apc-red-deep' : 'sr-only'}>
        {state === 'not-yet' && 'Tụi mình chưa thấy bạn đăng nhập xong. Bạn vào tới trong Portal rồi bấm lại nhé.'}
      </p>
      <div className="mt-5 grid gap-3">
        <a href="/login" target="_blank" rel="noopener" className={buttonClass('primary')}>
          <Icon name="open_in_new" className="text-[20px]" />
          Đăng nhập lại
          <span className="sr-only"> (mở thẻ mới)</span>
        </a>
        <Button
          type="button"
          variant="outline"
          disabled={state === 'asking'}
          onClick={async () => {
            setState('asking')
            if (!(await onBack())) setState('not-yet')
          }}
        >
          {state === 'asking' ? 'Đang kiểm tra…' : 'Mình đăng nhập rồi'}
        </Button>
        <Button type="button" variant="text" onClick={onLeave}>
          Bỏ phần đang viết
        </Button>
      </div>
    </dialog>
  )
}
