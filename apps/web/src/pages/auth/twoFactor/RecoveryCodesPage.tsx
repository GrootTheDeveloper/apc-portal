import { type FormEvent, useEffect, useRef, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'

import { Button } from '../../../components/Button'
import { PasswordField } from '../../../components/PasswordField'
import { useAuth } from '../../../hooks/useAuth'
import { api } from '../../../lib/api'
import type { Me } from '../../../lib/auth'
import { landingPage } from '../../../lib/menu'
import { authLinkClass, authTitleClass } from '../authClass'
import { AuthScreen } from '../AuthScreen'
import { Continue } from '../Continue'
import { useAuthErrors } from '../useAuthErrors'
import { useReturnTo } from '../useReturnTo'
import { RecoveryCodes } from './RecoveryCodes'

/**
 * Tạo bộ mã dự phòng mới (FLOW-27, SEC-12). Vừa đăng nhập bằng mã dự phòng (`twoFactor = regenerate`) thì phải tạo mới đi tiếp
 * được; lúc khác ai lỡ làm mất mã cũng tạo lại ở đây.
 */
export function RecoveryCodesPage() {
  const { user, setMe } = useAuth()
  const returnTo = landingPage(user, useReturnTo())
  /** bật xong 2 bước mà chưa kịp thấy bộ mã đầu tiên */
  const missed = (useLocation().state as { missed?: boolean } | null)?.missed
  const errors = useAuthErrors()
  const [codes, setCodes] = useState<string[]>([])
  const [password, setPassword] = useState('')
  const [sending, setSending] = useState(false)
  const title = useRef<HTMLHeadingElement>(null)
  // Đổi màn mà không đổi địa chỉ nên tự đưa tiêu điểm tới tiêu đề mới.
  useEffect(() => {
    if (codes.length > 0) title.current?.focus({ preventScroll: true })
  }, [codes])

  if (codes.length > 0)
    return (
      <AuthScreen>
        <h1 ref={title} tabIndex={-1} className={`${authTitleClass} text-[30px] outline-none`}>
          Lưu mã dự phòng
        </h1>
        <RecoveryCodes codes={codes} returnTo={returnTo} />
      </AuthScreen>
    )

  // Chưa bật 2 bước hoặc chưa nhập mã ở phiên này: route guard biết phải đi đâu.
  if (!user?.twoFactorEnabled || !user.twoFactorVerified) return <Continue returnTo={returnTo} />

  async function regenerate(event: FormEvent) {
    event.preventDefault()
    if (sending) return
    if (!password) return errors.reject({ password: ['Bạn nhập mật khẩu đang dùng nhé.'] })
    setSending(true)
    errors.reset()
    try {
      const result = await api<{ recoveryCodes: string[]; me: Me }>('/auth/two-factor/recovery-codes', { body: { password } })
      setCodes(result.recoveryCodes)
      setMe(result.me)
    } catch (caught) {
      errors.fail(caught)
      setSending(false)
    }
  }

  const required = user.twoFactor === 'regenerate'
  const intro = missed
    ? 'Bạn đã bật xong xác minh 2 bước rồi, chỉ còn thiếu mã dự phòng. Bạn nhập mật khẩu để tụi mình tạo bộ mã nhé.'
    : required
      ? 'Bạn vừa đăng nhập bằng mã dự phòng nên bộ mã cũ không dùng được nữa. Bạn nhập mật khẩu để tụi mình tạo bộ mới nhé.'
      : 'Khi có bộ mới, bộ mã cũ sẽ không dùng được nữa. Bạn nhập mật khẩu để tụi mình tạo nhé.'
  return (
    <AuthScreen>
      <h1 className={`${authTitleClass} text-[30px]`}>{missed ? 'Tạo mã dự phòng' : 'Tạo mã dự phòng mới'}</h1>
      <p className="mb-5 mt-1.5">{intro}</p>
      <form className="flex flex-col gap-4" onSubmit={regenerate} {...errors.form} noValidate aria-busy={sending}>
        <PasswordField
          label="Mật khẩu của bạn"
          name="password"
          autoComplete="current-password"
          value={password}
          onChange={setPassword}
          errors={errors.fields.password}
        />
        {errors.alert}
        <Button type="submit" className="w-full" disabled={sending}>
          {sending ? 'Đang tạo…' : 'Tạo mã mới'}
        </Button>
      </form>
      {!required && (
        <p className="mt-4 text-center">
          <Link to={returnTo} className={`${authLinkClass} inline-flex min-h-11 items-center`}>
            Quay lại Portal
          </Link>
        </p>
      )}
    </AuthScreen>
  )
}
