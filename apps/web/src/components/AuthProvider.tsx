import { type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from 'react'

import { forgetSeen } from '../hooks/useApi'
import { AuthContext, type AuthState } from '../hooks/useAuth'
import { showToast } from '../hooks/useToast'
import { anyUnsaved, discardUnsaved } from '../hooks/useUnsaved'
import { api, ApiError, endsSession, onUnauthorized, setSender } from '../lib/api'
import { guardRedirect, type Me } from '../lib/auth'
import { SessionLost } from './SessionLost'

/**
 * Giữ người dùng hiện tại trong bộ nhớ (không localStorage). Hỏi /auth/me khi mở web và mỗi lần quay lại tab,
 * để đăng xuất ở tab khác hoặc bị khóa giữa chừng thì tab này cũng biết ngay (A3).
 */
export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<Me | null>(null)
  const [status, setStatus] = useState<AuthState['status']>('loading')
  const [error, setError] = useState<ApiError>()
  /** phiên vừa mất mà trang còn chữ chưa lưu: giữ nguyên trang, chờ đăng nhập lại */
  const [lost, setLost] = useState(false)
  const latest = useRef({ status, user, lost })
  useEffect(() => {
    latest.current = { status, user, lost }
  }, [status, user, lost])

  // Đếm số lần đổi người dùng: /auth/me trả lời trễ, sau khi vừa đăng nhập hay vừa nhập mã xong, thì bỏ qua.
  const changes = useRef(0)
  const setMe = useCallback((me: Me | null) => {
    changes.current += 1
    setSender(me?.id)
    if (latest.current.user && latest.current.user.id !== me?.id) forgetSeen()
    setUser(me)
    setStatus(me ? 'authenticated' : 'guest')
    setLost(false)
  }, [])

  const endSession = useCallback(() => {
    const started = changes.current
    // Form đang gửi phải nhận lỗi xong mới báo là còn chữ chưa lưu, nên chờ một nhịp rồi mới xem.
    setTimeout(() => {
      if (changes.current !== started) return
      if (anyUnsaved()) setLost(true)
      else setMe(null)
    }, 100)
  }, [setMe])

  const refresh = useCallback(async () => {
    setStatus((current) => (current === 'error' ? 'loading' : current))
    const started = changes.current
    try {
      const me = await api<Me>('/auth/me')
      if (changes.current !== started) return me
      // Người khác vừa đăng nhập ở thẻ khác: trang này còn dữ liệu của người trước, không phải của họ.
      if (latest.current.user && me.id !== latest.current.user.id) {
        discardUnsaved()
        window.location.assign('/')
        return null
      }
      // Vừa đăng nhập lại mà còn thiếu bước 2 lớp thì chờ tiếp.
      if (latest.current.lost && guardRedirect(me, { alumni: true }).action !== 'allow') return null
      // Vai vừa đổi thì trang này có thể đóng lại: còn chữ chưa lưu thì để yên cho chép ra, lần sau quay lại thẻ mới đổi theo vai mới.
      const access = (one: Me) => JSON.stringify([one.roles, one.twoFactor])
      if (latest.current.user && access(me) !== access(latest.current.user) && anyUnsaved()) {
        setLost(false)
        showToast('Vai của bạn vừa đổi. Bạn chép phần đang viết ra chỗ khác trước nhé.')
        return me
      }
      setMe(me)
      return me
    } catch (caught) {
      if (changes.current !== started) return null
      // Chỉ 401 mới là hết phiên. Lỗi mạng, 502/503 lúc máy chủ khởi động lại… thì giữ nguyên người dùng, lần sau hỏi lại.
      // Chưa biết là ai thì báo lỗi chứ không coi là khách, để người đang đăng nhập không bị đẩy ra trang đăng nhập.
      if (endsSession(caught)) {
        if (latest.current.status === 'authenticated') endSession()
        else setMe(null)
        return null
      }
      setError(caught instanceof ApiError ? caught : new ApiError(0, 'unknown', 'Tụi mình chưa mở được trang. Bạn thử lại giúp nhé.'))
      setStatus((current) => (current === 'loading' ? 'error' : current))
      return null
    }
  }, [endSession, setMe])

  useEffect(() => {
    // Bất kỳ request nào nhận 401 khi đang đăng nhập: phiên đã hết hạn hoặc bị thu hồi.
    onUnauthorized(() => {
      if (latest.current.status === 'authenticated') endSession()
    })
    // oxlint-disable-next-line react/set-state-in-effect -- hỏi máy chủ một lần khi mở web
    void refresh()

    const askAgain = () => {
      if (document.visibilityState === 'visible' && ['authenticated', 'error'].includes(latest.current.status)) void refresh()
    }
    // Bấm Lùi về trang mở từ lần trước: trình duyệt lấy nguyên trang cũ trong bộ nhớ ra. Che lại tới khi biết phiên còn hay hết.
    const backFromMemory = async (event: PageTransitionEvent) => {
      if (!event.persisted || !latest.current.user) return
      const root = document.documentElement
      root.classList.add('asking-session')
      await Promise.race([refresh(), new Promise((resolve) => setTimeout(resolve, 4000))])
      // `endSession` chờ 100 mili giây rồi mới đổi trang.
      setTimeout(() => root.classList.remove('asking-session'), 150)
    }
    window.addEventListener('pageshow', backFromMemory)
    document.addEventListener('visibilitychange', askAgain)
    window.addEventListener('online', askAgain)
    return () => {
      onUnauthorized(null)
      window.removeEventListener('pageshow', backFromMemory)
      document.removeEventListener('visibilitychange', askAgain)
      window.removeEventListener('online', askAgain)
    }
  }, [refresh, endSession])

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
  return (
    <AuthContext.Provider value={value}>
      {children}
      {lost && (
        <SessionLost
          onBack={async () => (await refresh()) !== null}
          onLeave={() => {
            discardUnsaved()
            setMe(null)
          }}
        />
      )}
    </AuthContext.Provider>
  )
}
