import { useEffect } from 'react'
import { Link, useRouteError } from 'react-router-dom'

import { Button } from './Button'
import { buttonClass } from './buttonClass'
import { StatusScreen } from './StatusScreen'

/** `errorElement` của route gốc (C6): hiện khi một trang lỗi lúc render hoặc không tải được mã (vd vừa có bản mới). */
export function RouteErrorBoundary() {
  const error = useRouteError()
  useEffect(() => console.error(error), [error])

  return (
    <StatusScreen
      code="500"
      title="Không mở được trang này"
      text="Trang gặp lỗi hoặc chưa tải xong. Hãy tải lại trang; nếu vẫn lỗi, báo cho Ban Chủ nhiệm kèm đường dẫn đang mở."
      action={
        <div className="flex flex-wrap gap-4">
          <Button onClick={() => window.location.reload()}>Tải lại trang</Button>
          <Link to="/" className={buttonClass('outline')}>
            Về trang chủ
          </Link>
        </div>
      }
    />
  )
}
