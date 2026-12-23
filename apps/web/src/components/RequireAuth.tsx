import type { ReactNode } from 'react'
import { Navigate, useLocation } from 'react-router-dom'

import { useAuth } from '../hooks/useAuth'
import { type GuardOptions, guardRedirect, hasAnyRole } from '../lib/auth'
import { loginUrl } from '../lib/returnTo'
import { Forbidden } from '../pages/Forbidden'
import { AsyncState } from './AsyncState'

type RequireAuthProps = GuardOptions & {
  /** trang 403 dạng gọn khi nằm trong khung portal/admin */
  compact?: boolean
  children: ReactNode
}

/**
 * Chặn route cần đăng nhập theo thứ tự Sitemap mục 11.1 (logic ở `guardRedirect`, src/lib/auth.ts).
 * Chỉ để điều hướng; API vẫn tự kiểm quyền mọi request.
 *   { path: 'admin', element: <RequireAuth roles={ADMIN_ROLES}><AdminLayout /></RequireAuth>, children: [...] }
 */
export function RequireAuth({ roles, gate, alumni, onlyFor, compact = false, children }: RequireAuthProps) {
  const { status, user, error, refresh } = useAuth()
  const location = useLocation()

  if (status === 'loading' || status === 'error') {
    return (
      <main className="mx-auto max-w-container-max px-4 md:px-8">
        <AsyncState loading={status === 'loading'} error={error} empty={false} onRetry={() => void refresh()}>
          {null}
        </AsyncState>
      </main>
    )
  }
  const result = guardRedirect(user, { roles, gate, alumni, onlyFor })
  // Chưa đăng nhập hoặc phiên hết hạn/bị thu hồi → đăng nhập rồi quay lại đúng trang.
  // Đọc từ thanh địa chỉ: trang soạn đổi địa chỉ sang bài vừa tạo mà không qua router.
  const here = `${window.location.pathname}${window.location.search}`
  if (result.action === 'login') return <Navigate to={loginUrl(here)} replace />
  // Còn bước phải qua trước: nhớ trang đang định vào. Đang ở một bước rồi (`gate`) thì chuyền tiếp trang đã nhớ.
  if (result.action === 'redirect') return <Navigate to={result.to} state={gate ? location.state : { returnTo: here }} replace />
  // Đủ vai mà vướng `onlyFor` thì không nói trang của vai nào.
  if (result.action === 'forbidden') return <Forbidden compact={compact} roles={onlyFor && hasAnyRole(user, roles ?? []) ? undefined : roles} />
  return <>{children}</>
}
