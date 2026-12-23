import { useEffect, useState } from 'react'
import { useNavigation } from 'react-router-dom'

/** Vạch chạy ở mép trên khi đang tải mã của trang sắp mở. Chờ 150ms mới hiện để mạng nhanh thì không nháy. */
export function RouteProgress() {
  const { state } = useNavigation()
  return state === 'idle' ? null : <Running />
}

function Running() {
  const [shown, setShown] = useState(false)
  useEffect(() => {
    const timer = setTimeout(() => setShown(true), 150)
    return () => clearTimeout(timer)
  }, [])
  return (
    <div role="status">
      {shown && (
        <>
          <span className="sr-only">Đang mở trang</span>
          <span aria-hidden className="route-progress" />
        </>
      )}
    </div>
  )
}
