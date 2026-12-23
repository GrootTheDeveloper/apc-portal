import { useEffect, useState } from 'react'
import { Link, useRouteError } from 'react-router-dom'

import { Button } from './Button'
import { buttonClass } from './buttonClass'
import { AskFanpage } from './FanpageButton'
import { MascotState } from './MascotState'
import { PageTitle } from './Seo'

/** Mỗi trình duyệt báo một câu khác nhau khi không tải được tệp mã của trang. */
const isCodeError = (error: unknown) => error instanceof Error && /dynamically imported module|importing a module|preload CSS|JavaScript MIME/i.test(error.message)

const RELOADED_AT = 'apc-reloaded-at'
/** Ghi lại lúc tự tải lại trang; trả false khi vừa tự tải lại trong 5 phút, để trang hỏng thật không tải lại mãi. */
function claimReload(): boolean {
  try {
    if (Date.now() - Number(sessionStorage.getItem(RELOADED_AT)) < 5 * 60_000) return false
    sessionStorage.setItem(RELOADED_AT, String(Date.now()))
    return true
  } catch {
    return false
  }
}

/**
 * Safari giữ lại tệp mã tải trước bị hỏng và dùng tiếp cả sau khi tải lại trang, nên phải xin lại các tệp đó trước.
 */
async function reloadPage() {
  const files = [...document.querySelectorAll<HTMLLinkElement>('link[rel="modulepreload"]')]
  await Promise.allSettled(files.map(({ href }) => fetch(href, { cache: 'reload', signal: AbortSignal.timeout(10_000) })))
  window.location.reload()
}

/**
 * Không tải được mã của trang: hỏi thử máy chủ trước. Tới được nghĩa là vừa có bản mới, tệp cũ không còn, nên tự tải lại trang
 * một lần. Không tới được là mất mạng: tải lại lúc đó chỉ ra trang lỗi của trình duyệt.
 */
function useCodeRecovery(failed: boolean) {
  const [state, setState] = useState<'checking' | 'offline' | 'broken'>(failed ? 'checking' : 'broken')
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    if (!failed) return
    let cancelled = false
    fetch('/', { method: 'HEAD', cache: 'no-store', signal: AbortSignal.timeout(10_000) }).then(
      ({ ok }) => {
        if (cancelled) return
        if (ok && claimReload()) void reloadPage()
        else setState('broken')
      },
      () => !cancelled && setState('offline'),
    )
    return () => {
      cancelled = true
    }
  }, [failed, attempt])
  const retry = () => setAttempt((count) => count + 1)
  useEffect(() => {
    if (state !== 'offline') return
    window.addEventListener('online', retry)
    // Điện thoại có sóng wifi mà chưa vào được mạng thì không báo `online`, nên cứ năm giây hỏi lại.
    const timer = setInterval(retry, 5000)
    return () => {
      window.removeEventListener('online', retry)
      clearInterval(timer)
    }
  }, [state])
  return { state, retry }
}

/** `errorElement` của route gốc (C6): hiện khi một trang lỗi lúc render hoặc không tải được mã. */
export function RouteErrorBoundary() {
  const error = useRouteError()
  const { state, retry } = useCodeRecovery(isCodeError(error))
  useEffect(() => console.error(error), [error])

  return (
    <main className="grid min-h-[100svh] place-items-center px-4 py-10">
      {state === 'checking' && (
        <p role="status" className="text-muted">
          Đang mở lại trang…
        </p>
      )}
      {state === 'offline' && (
        <div role="alert">
          <PageTitle title="Rớt mạng rồi" />
          <MascotState
            kind="offline"
            heading="h1"
            title="Rớt mạng rồi"
            text="Bạn kiểm tra wifi giúp tụi mình nhé. Khi có mạng lại, trang sẽ tự tải tiếp."
            action={
              <Button variant="blue" onClick={retry}>
                Thử lại ngay
              </Button>
            }
          />
        </div>
      )}
      {state === 'broken' && (
        <>
          <PageTitle title="Trang này chưa mở được" />
          <MascotState
            kind="broken"
            heading="h1"
            title="Trang này chưa mở được"
            text="Lỗi này do tụi mình. Bạn tải lại trang giúp tụi mình nhé. Nếu vẫn chưa được, bạn nhắn fanpage kèm đường dẫn đang mở."
            action={
              <div className="flex flex-wrap justify-center gap-3">
                <Button onClick={() => void reloadPage()}>Tải lại trang</Button>
                <AskFanpage />
                <Link to="/" className={buttonClass('text')}>
                  Về trang chủ
                </Link>
              </div>
            }
          />
        </>
      )}
    </main>
  )
}
