import { Navigate } from 'react-router-dom'

import { useAuth } from '../../hooks/useAuth'
import { guardRedirect } from '../../lib/auth'
import { landingPage } from '../../lib/menu'

/** Xong một bước vào cổng: sang bước còn thiếu kế tiếp theo thứ tự của route guard, hết bước thì về trang đang định vào. */
export function Continue({ returnTo }: { returnTo: string }) {
  const { user } = useAuth()
  const next = guardRedirect(user)
  return next.action === 'redirect' ? <Navigate to={next.to} state={{ returnTo }} replace /> : <Navigate to={landingPage(user, returnTo)} replace />
}
