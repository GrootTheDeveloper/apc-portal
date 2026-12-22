import { type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from 'react'

import { AuthContext, type AuthState } from '../hooks/useAuth'
import { api, ApiError, endsSession, onUnauthorized } from '../lib/api'
import type { Me } from '../lib/auth'

/**
 * Giữ người dùng hiện tại trong bộ nhớ (không localStorage). Hỏi /auth/me khi mở web và mỗi lần quay lại tab,
 * để đăng xuất ở tab khác hoặc bị khóa giữa chừng thì tab này cũng biết ngay (A3).
 */
export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<Me | null>(null)
  const [status, setStatus] = useState<AuthState['status']>('loading')
  const [error, setError] = useState<ApiError>()
  const statusRef = useRef(status)
  useEffect(() => {
    statusRef.current = status
  }, [status])

  // Đếm số lần đổi người dùng: /auth/me trả lời trễ, sau khi vừa đăng nhập hay vừa nhập mã xong, thì bỏ qua.
  const changes = useRef(0)
  const setMe = useCallback((me: Me | null) => {
    changes.current += 1
    setUser(me)
    setStatus(me ? 'authenticated' : 'guest')
  }, [])

  const refresh = useCallback(async () => {
    setStatus((current) => (current === 'error' ? 'loading' : current))
    const started = changes.current
    try {
      const me = await api<Me>('/auth/me')
      if (changes.current === started) setMe(me)
      return me
    } catch (caught) {
      if (changes.current !== started) return null
      // Chỉ 401 mới là hết phiên. Lỗi mạng, 502/503 lúc máy chủ khởi động lại… thì giữ nguyên người dùng, lần sau hỏi lại.
      // Chưa biết là ai thì báo lỗi chứ không coi là khách, để người đang đăng nhập không bị đẩy ra trang đăng nhập.
      if (endsSession(caught)) {
        setMe(null)
        return null
      }
      setError(caught instanceof ApiError ? caught : new ApiError(0, 'unknown', 'Tụi mình chưa mở được trang. Bạn thử lại giúp nhé.'))
      setStatus((current) => (current === 'loading' ? 'error' : current))
      return null
    }
  }, [setMe])

  useEffect(() => {
    // Bất kỳ request nào nhận 401 khi đang đăng nhập: phiên đã hết hạn hoặc bị thu hồi.
    onUnauthorized(() => {
      if (statusRef.current === 'authenticated') setMe(null)
    })
    // oxlint-disable-next-line react/set-state-in-effect -- hỏi máy chủ một lần khi mở web
    void refresh()

    const askAgain = () => {
      if (document.visibilityState === 'visible' && ['authenticated', 'error'].includes(statusRef.current)) void refresh()
    }
    document.addEventListener('visibilitychange', askAgain)
    window.addEventListener('online', askAgain)
    return () => {
      onUnauthorized(null)
      document.removeEventListener('visibilitychange', askAgain)
      window.removeEventListener('online', askAgain)
    }
  }, [refresh, setMe])

  const login = useCallback(
    async (username: string, password: string) => {
      const me = await api<Me>('/auth/login', { body: { username, password } })
      setMe(me)
      return me
    },
    [setMe],
  )

  const logout = useCallback(async (leave?: () => Promise<void> | void) => {
    try {
      await api('/auth/logout', { method: 'POST' })
    } catch (error) {
      // Phiên đã hết hạn thì coi như đã đăng xuất.
      if (!(error instanceof ApiError && error.status === 401)) throw error
    }
    await leave?.()
    setMe(null)
  }, [setMe])

  const value = useMemo<AuthState>(
    () => ({ status, user, error, login, logout, refresh, setMe }),
    [status, user, error, login, logout, refresh, setMe],
  )
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}
