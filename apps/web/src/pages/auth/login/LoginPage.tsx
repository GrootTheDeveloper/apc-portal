import { type FormEvent, useState } from 'react'
import { Link, Navigate, useSearchParams } from 'react-router-dom'

import { AsyncState } from '../../../components/AsyncState'
import { Button } from '../../../components/Button'
import { FanpageLink } from '../../../components/FanpageLink'
import { FieldError } from '../../../components/FieldError'
import { inputClass } from '../../../components/formClass'
import { Icon } from '../../../components/Icon'
import { PasswordField } from '../../../components/PasswordField'
import { Seo } from '../../../components/Seo'
import { WaitState } from '../../../components/WaitState'
import { useAuth } from '../../../hooks/useAuth'
import { useFanpage } from '../../../hooks/useFanpage'
import { useFormErrors } from '../../../hooks/useFormErrors'
import { ApiError, endsSession } from '../../../lib/api'
import { ACTIVATE_PATH, guardRedirect, needsActivation } from '../../../lib/auth'
import { safeReturnTo } from '../../../lib/returnTo'
import { isAppPath } from '../../../routes'
import { authLinkClass, authTitleClass } from '../authClass'
import { AuthScreen, FormAlert } from '../AuthScreen'

/** PAGE-AUTH-01 — FLOW-09, FLOW-10. Không tự đăng ký; quên mật khẩu thì nhắn CLB cấp mật khẩu tạm. */
export function LoginPage() {
  const { status, user, login } = useAuth()
  const [searchParams] = useSearchParams()
  const fanpage = useFanpage()
  const errors = useFormErrors()
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [expired, setExpired] = useState(false)
  /** bị chặn tạm vì thử nhiều lần quá (429) */
  const [blocked, setBlocked] = useState<ApiError | null>(null)

  // Đã đăng nhập (kể cả ngay sau khi bấm Đăng nhập): qua các bước còn thiếu hoặc về trang đang định vào.
  if (status === 'authenticated' && user) {
    if (needsActivation(user)) return <Navigate to={ACTIVATE_PATH} replace />
    const returnTo = safeReturnTo(searchParams.get('returnTo'), isAppPath)
    // Còn bước 2 lớp (thiết lập / nhập mã / tạo lại mã dự phòng): đi đúng thứ tự của route guard, nhập mã xong về `returnTo`.
    const gate = guardRedirect(user)
    if (gate.action === 'redirect') return <Navigate to={gate.to} state={{ returnTo }} replace />
    return <Navigate to={returnTo} replace />
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (submitting) return
    if (!username.trim() || !password) {
      errors.reject({
        ...(username.trim() ? {} : { username: ['Bạn nhập email nhé.'] }),
        ...(password ? {} : { password: ['Bạn nhập mật khẩu nhé.'] }),
      })
      return
    }
    setSubmitting(true)
    setExpired(false)
    setBlocked(null)
    errors.reset()
    try {
      await login(username.trim(), password)
    } catch (caught) {
      if (caught instanceof ApiError && caught.code === 'temporary_password_expired') setExpired(true)
      // 401 không nói sai ô nào; đặt dưới ô mật khẩu vì đó là ô hay sai nhất.
      else if (endsSession(caught) && caught instanceof ApiError) errors.reject({ password: [caught.message] })
      else if (caught instanceof ApiError && caught.status === 429) setBlocked(caught)
      else errors.fail(caught)
      setSubmitting(false)
    }
  }

  return (
    <AuthScreen>
      <Seo title="Đăng nhập" path="/login" robots="noindex, nofollow" />
      <AsyncState loading={status === 'loading'} empty={false}>
        <div className="mb-3 flex items-end justify-between">
          <h1 className={`${authTitleClass} text-[36px]`}>
            Mừng bạn
            <br />
            quay lại!
          </h1>
          <img src="/assets/mascot/song_vay_b.webp" alt="" width={134} height={156} />
        </div>

        <form className="flex flex-col gap-4" onSubmit={handleSubmit} {...errors.form} noValidate aria-busy={submitting}>
          {expired && (
            <div role="alert" className="flex items-start gap-2.5 rounded-xl bg-apc-red-pale px-3.5 py-3">
              <Icon name="schedule" className="text-[22px] text-apc-red-deep" />
              <p>
                <b className="block text-apc-red-deep">Mật khẩu tạm này đã quá 72 giờ nên hết hạn rồi.</b>
                Bạn nhắn CLB để tụi mình gửi mật khẩu mới. <FanpageLink url={fanpage} className={authLinkClass} />
              </p>
            </div>
          )}
          <div className="flex flex-col gap-1.5">
            <label htmlFor="username" className="font-extrabold">
              Email
            </label>
            {/* type="text": ai còn tên đăng nhập cũ vẫn gõ được */}
            <input
              className={`${inputClass} font-semibold`}
              id="username"
              name="username"
              type="text"
              inputMode="email"
              autoComplete="username"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              maxLength={254}
              value={username}
              onChange={(event) => {
                setUsername(event.target.value)
                errors.edited('password')
              }}
              aria-invalid={!!errors.fields.username}
              aria-describedby="username-errors"
            />
            <span id="username-errors" className="font-bold empty:hidden">
              <FieldError messages={errors.fields.username} />
            </span>
          </div>
          <PasswordField
            label="Mật khẩu"
            name="password"
            autoComplete="current-password"
            value={password}
            onChange={setPassword}
            errors={errors.fields.password}
            action={
              <Link to="/forgot-password" className={`${authLinkClass} inline-flex min-h-11 items-center`}>
                Quên mật khẩu?
              </Link>
            }
          />
          {errors.message && Object.keys(errors.fields).length === 0 && <FormAlert message={errors.message} />}
          {blocked && (
            <div role="alert">
              <WaitState seconds={blocked.retryAfter} text={blocked.message} />
            </div>
          )}
          <Button type="submit" className="mt-1 w-full" disabled={submitting}>
            {submitting ? 'Đang đăng nhập…' : 'Đăng nhập'}
          </Button>
        </form>

        <p className="mt-5 text-center">
          Bạn chưa tham gia CLB?{' '}
          <Link to="/recruitment" className={authLinkClass}>
            Nộp đơn gia nhập APC
          </Link>
        </p>
        <p className="mt-2 text-center">
          Bạn vẫn chưa vào được? <FanpageLink url={fanpage} className={authLinkClass} />
        </p>
      </AsyncState>
    </AuthScreen>
  )
}
