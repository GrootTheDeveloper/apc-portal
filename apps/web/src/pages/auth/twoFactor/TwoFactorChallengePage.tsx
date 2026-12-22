import { type FormEvent, useState } from 'react'

import { Button } from '../../../components/Button'
import { FanpageLink } from '../../../components/FanpageLink'
import { FieldErrorList } from '../../../components/FieldErrorList'
import { inputClass } from '../../../components/formClass'
import { useAuth } from '../../../hooks/useAuth'
import { useFanpage } from '../../../hooks/useFanpage'
import { useLogout } from '../../../layouts/useLogout'
import { api, ApiError } from '../../../lib/api'
import type { Me } from '../../../lib/auth'
import { authLinkClass, authTitleClass, logoutClass } from '../authClass'
import { AuthScreen } from '../AuthScreen'
import { Continue } from '../Continue'
import { useAuthErrors } from '../useAuthErrors'
import { useReturnTo } from '../useReturnTo'
import { ClockHint, CodeHelp, CodeInput } from './CodeInput'

/** Bước 2 khi đăng nhập (FLOW-27): mã 6 số từ ứng dụng, hoặc một mã dự phòng (sau đó phải tạo bộ mới). */
export function TwoFactorChallengePage() {
  const { user, refresh, setMe } = useAuth()
  const { logout } = useLogout()
  const returnTo = useReturnTo()
  const fanpage = useFanpage()
  const errors = useAuthErrors()
  const [useRecovery, setUseRecovery] = useState(false)
  const [code, setCode] = useState('')
  const [sending, setSending] = useState(false)

  // Qua bước này rồi; vừa dùng mã dự phòng thì còn bước tạo bộ mới.
  if (user?.twoFactor !== 'verify') return <Continue returnTo={returnTo} />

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
      setMe(await api<Me>('/auth/two-factor/verify', { body: { code: code.trim() } }))
    } catch (caught) {
      // Rớt mạng thì giữ mã để bấm lại được ngay.
      if (!useRecovery && caught instanceof ApiError && caught.status === 422) setCode('')
      errors.fail(caught)
      // 2 bước vừa được đặt lại ở nơi khác: hỏi lại để đi tiếp.
      if (caught instanceof ApiError && caught.status === 409) void refresh()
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
              aria-describedby={errors.fields.code ? 'recovery-code-errors' : undefined}
            />
            <FieldErrorList id="recovery-code-errors" messages={errors.fields.code} />
          </div>
        ) : (
          <>
            <CodeInput value={code} onChange={setCode} errors={errors.fields.code} />
            <CodeHelp />
          </>
        )}
        {errors.alert}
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
        {useRecovery && (
          <p className="my-2 text-center">
            Bạn mất cả mã dự phòng? <FanpageLink url={fanpage} className={authLinkClass} />
          </p>
        )}
        <button type="button" onClick={logout} className={logoutClass}>
          Đăng xuất
        </button>
      </div>
    </AuthScreen>
  )
}
