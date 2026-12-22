import { useEffect } from 'react'
import { Link, useRouteError } from 'react-router-dom'

import { Button } from './Button'
import { buttonClass } from './buttonClass'
import { AskFanpage } from './FanpageButton'
import { MascotState } from './MascotState'
import { PageTitle } from './Seo'

/** `errorElement` của route gốc (C6): hiện khi một trang lỗi lúc render hoặc không tải được mã (vd vừa có bản mới). */
export function RouteErrorBoundary() {
  const error = useRouteError()
  useEffect(() => console.error(error), [error])

  return (
    <main className="grid min-h-[100svh] place-items-center px-4 py-10">
      <PageTitle title="Không mở được trang này" />
      <MascotState
        kind="broken"
        heading="h1"
        title="Không mở được trang này"
        text="Lỗi này do tụi mình. Bạn tải lại trang giúp tụi mình nhé. Nếu vẫn chưa được, bạn nhắn fanpage kèm đường dẫn đang mở."
        action={
          <div className="flex flex-wrap justify-center gap-3">
            <Button onClick={() => window.location.reload()}>Tải lại trang</Button>
            <AskFanpage />
            <Link to="/" className={buttonClass('text')}>
              Về trang chủ
            </Link>
          </div>
        }
      />
    </main>
  )
}
