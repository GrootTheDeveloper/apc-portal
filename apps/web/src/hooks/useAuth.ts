import { createContext, useContext } from 'react'

import type { ApiError } from '../lib/api'
import type { Me } from '../lib/auth'

export type AuthState = {
  /** loading: đang hỏi /auth/me · guest: chưa đăng nhập · authenticated: có phiên hợp lệ · error: chưa hỏi được (mất mạng, máy chủ đang thay bản mới) */
  status: 'loading' | 'guest' | 'authenticated' | 'error'
  user: Me | null
  /** vì sao chưa hỏi được, khi `status` là error */
  error: ApiError | undefined
  login: (username: string, password: string) => Promise<Me>
  /** Kết thúc phiên; lỗi thì ném ra và vẫn còn đăng nhập. `leave` chạy sau khi API xong, trước khi quên người dùng. */
  logout: (leave?: () => Promise<void> | void) => Promise<void>
  /** Hỏi lại /auth/me (sau khi đổi vai trò…). Trả null khi không đọc được (rớt mạng, hết phiên). */
  refresh: () => Promise<Me | null>
  /** Đặt người dùng từ phản hồi API trả về Me (ví dụ /auth/activate). */
  setMe: (me: Me | null) => void
}

export const AuthContext = createContext<AuthState | null>(null)

/**
 * Người đang đăng nhập cho mọi trang. Phiên nằm trong cookie HttpOnly `apc_session` do API đặt;
 * web không đọc được và không lưu token ở localStorage (docs/06 mục 5).
 *   const { user, logout } = useAuth()
 *   hasRole(user, 'BOARD')
 */
export function useAuth(): AuthState {
  const auth = useContext(AuthContext)
  if (!auth) throw new Error('useAuth phải dùng bên trong <AuthProvider>.')
  return auth
}
