import { type FormEvent, useState } from 'react'
import { Link, Navigate } from 'react-router-dom'

import { Button } from '../../../components/Button'
import { PasswordField } from '../../../components/PasswordField'
import { useAuth } from '../../../hooks/useAuth'
import { useFormErrors } from '../../../hooks/useFormErrors'
import { api } from '../../../lib/api'
import { authLinkClass, authTitleClass } from '../authClass'
import { AuthScreen, FormAlert } from '../AuthScreen'
import { RecoveryCodes } from './RecoveryCodes'

/**
 * Tạo bộ mã dự phòng mới (FLOW-27, SEC-12). Vừa đăng nhập bằng mã dự phòng (`twoFactor = regenerate`) thì phải tạo mới đi tiếp
 * được; lúc khác ai lỡ làm mất mã cũng tạo lại ở đây.
 */
export function RecoveryCodesPage() {
  const { user } = useAuth()
  const errors = useFormErrors()
  const [codes, setCodes] = useState<string[]>([])
  const [password, setPassword] = useState('')
  const [sending, setSending] = useState(false)

  if (codes.length > 0)
    return (
      <AuthScreen>
        <h1 className={`${authTitleClass} text-[30px]`}>Lưu mã dự phòng</h1>
        <RecoveryCodes codes={codes} />
      </AuthScreen>
    )

  // Chưa bật 2 bước hoặc chưa nhập mã ở phiên này: route guard biết phải đi đâu.
  if (!user?.twoFactorEnabled || !user.twoFactorVerified) return <Navigate to="/portal" replace />

  async function regenerate(event: FormEvent) {
    event.preventDefault()
    if (sending) return
    if (!password) return errors.reject({ password: ['Bạn nhập mật khẩu đang dùng nhé.'] })
    setSending(true)
    errors.reset()
    try {
      setCodes((await api<{ recoveryCodes: string[] }>('/auth/two-factor/recovery-codes', { body: { password } })).recoveryCodes)
    } catch (caught) {
      errors.fail(caught)
      setSending(false)
    }
  }

  const required = user.twoFactor === 'regenerate'
  return (
    <AuthScreen>
      <h1 className={`${authTitleClass} text-[30px]`}>Tạo mã dự phòng mới</h1>
      <p className="mb-5 mt-1.5">
        {required
          ? 'Bạn vừa đăng nhập bằng mã dự phòng nên bộ mã cũ không dùng được nữa. Bạn nhập mật khẩu để tụi mình tạo bộ mới nhé.'
          : 'Có bộ mới rồi thì bộ mã cũ không dùng được nữa. Bạn nhập mật khẩu để tụi mình tạo nhé.'}
      </p>
      <form className="flex flex-col gap-4" onSubmit={regenerate} {...errors.form} noValidate aria-busy={sending}>
        <PasswordField
          label="Mật khẩu của bạn"
          name="password"
          autoComplete="current-password"
          value={password}
          onChange={setPassword}
          errors={errors.fields.password}
        />
        {errors.message && Object.keys(errors.fields).length === 0 && <FormAlert message={errors.message} />}
        <Button type="submit" className="w-full" disabled={sending}>
          {sending ? 'Đang tạo…' : 'Tạo mã mới'}
        </Button>
      </form>
      {!required && (
        <p className="mt-4 text-center">
          <Link to="/portal" className={`${authLinkClass} inline-flex min-h-11 items-center`}>
            Quay lại Portal
          </Link>
        </p>
      )}
    </AuthScreen>
  )
}
