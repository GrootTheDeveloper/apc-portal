import { type FormEvent, useState } from 'react'
import { Navigate, useLocation } from 'react-router-dom'

import { Button } from '../../../components/Button'
import { FieldError } from '../../../components/FieldError'
import { inputClass } from '../../../components/formClass'
import { useAuth } from '../../../hooks/useAuth'
import { useFormErrors } from '../../../hooks/useFormErrors'
import { api } from '../../../lib/api'
import { authLinkClass, authTitleClass } from '../authClass'
import { AuthScreen, FormAlert } from '../AuthScreen'
import { ClockHint, CodeHelp, CodeInput } from './CodeInput'

/** Bước 2 khi đăng nhập (FLOW-27): mã 6 số từ ứng dụng, hoặc một mã dự phòng (sau đó phải tạo bộ mới). */
export function TwoFactorChallengePage() {
  const { user, refresh, logout } = useAuth()
  // LoginPage đã lọc đường dẫn này; nằm trong state của router nên link từ ngoài không đặt được.
  const returnTo = (useLocation().state as { returnTo?: string } | null)?.returnTo ?? '/portal'
  const errors = useFormErrors()
  const [useRecovery, setUseRecovery] = useState(false)
  const [code, setCode] = useState('')
  const [sending, setSending] = useState(false)

  // Qua bước này rồi. Vừa dùng mã dự phòng thì route guard ở trang đích đưa sang tạo bộ mới.
  if (user?.twoFactor !== 'verify') return <Navigate to={returnTo} replace />

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (sending) return
    if (useRecovery ? code.trim().length < 8 : code.length !== 6) {
      errors.reject({ code: [useRecovery ? 'Mã dự phòng gồm 8 chữ và số, bạn nhập đủ nhé.' : 'Bạn nhập đủ 6 số nhé.'] })
      return
    }
    setSending(true)
    errors.reset()
    try {
      await api('/auth/two-factor/verify', { body: { code: code.trim() } })
      await refresh()
    } catch (caught) {
      if (!useRecovery) setCode('')
      errors.fail(caught)
    } finally {
      setSending(false)
    }
  }

  return (
    <AuthScreen>
      <h1 className={`${authTitleClass} text-[30px]`}>{useRecovery ? 'Nhập một mã dự phòng' : 'Nhập mã 6 số từ ứng dụng'}</h1>
      <p className="mb-5 mt-1.5">
        {useRecovery
          ? 'Bạn lấy một mã trong bộ mã đã cất. Dùng xong, tụi mình sẽ mời bạn tạo bộ mã mới.'
          : 'Bạn mở ứng dụng xác thực trên điện thoại nhé. Mã tự đổi sau mỗi 30 giây.'}
      </p>
      <form className="flex flex-col gap-5" onSubmit={submit} {...errors.form} noValidate aria-busy={sending}>
        {useRecovery ? (
          <div className="flex flex-col gap-1.5">
            <label htmlFor="recovery-code" className="font-extrabold">
              Mã dự phòng
            </label>
            <input
              className={`${inputClass} font-code font-bold uppercase tracking-[0.5px] placeholder:text-muted`}
              id="recovery-code"
              name="code"
              type="text"
              autoComplete="off"
              autoCapitalize="characters"
              autoCorrect="off"
              spellCheck={false}
              autoFocus
              maxLength={20}
              placeholder="K4Q8-ZT2M"
              value={code}
              onChange={(event) => setCode(event.target.value)}
              aria-invalid={!!errors.fields.code}
              aria-describedby="recovery-code-errors"
            />
            <span id="recovery-code-errors" className="font-bold empty:hidden">
              <FieldError messages={errors.fields.code} />
            </span>
          </div>
        ) : (
          <>
            <CodeInput value={code} onChange={setCode} errors={errors.fields.code} />
            <CodeHelp />
          </>
        )}
        {errors.message && Object.keys(errors.fields).length === 0 && <FormAlert message={errors.message} />}
        <Button type="submit" className="w-full" disabled={sending}>
          {sending ? 'Đang kiểm tra…' : 'Xác nhận'}
        </Button>
      </form>
      {!useRecovery && <ClockHint />}
      <div className="mt-3 flex flex-col items-center">
        <button
          type="button"
          onClick={() => {
            setUseRecovery(!useRecovery)
            setCode('')
            errors.reset()
          }}
          className={`${authLinkClass} min-h-11 px-3`}
        >
          {useRecovery ? 'Quay lại nhập 6 số' : 'Không có điện thoại? Dùng mã dự phòng'}
        </button>
        <button type="button" onClick={() => void logout()} className="min-h-11 px-3 text-[15px] text-muted underline underline-offset-2 hover:text-ink">
          Đăng xuất
        </button>
      </div>
    </AuthScreen>
  )
}
