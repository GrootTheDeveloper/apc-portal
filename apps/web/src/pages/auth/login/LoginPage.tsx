import { type FormEvent, useEffect, useState } from 'react'
import { Link, useLocation, useSearchParams } from 'react-router-dom'

import { AsyncState } from '../../../components/AsyncState'
import { Button } from '../../../components/Button'
import { FanpageLink } from '../../../components/FanpageLink'
import { FieldErrorList } from '../../../components/FieldErrorList'
import { inputClass } from '../../../components/formClass'
import { PasswordField } from '../../../components/PasswordField'
import { Seo } from '../../../components/Seo'
import { useAuth } from '../../../hooks/useAuth'
import { useFanpage } from '../../../hooks/useFanpage'
import { ApiError } from '../../../lib/api'
import { safeReturnTo } from '../../../lib/returnTo'
import { isAppPath } from '../../../routes'
import { authLinkClass, authTitleClass } from '../authClass'
import { AuthScreen } from '../AuthScreen'
import { Continue } from '../Continue'
import { useAuthErrors } from '../useAuthErrors'
import { readMessage } from './pasted'

/** PAGE-AUTH-01 — FLOW-09, FLOW-10. Không tự đăng ký; quên mật khẩu thì sang trang riêng. */
export function LoginPage() {
  const { status, login, refresh } = useAuth()
  const [searchParams] = useSearchParams()
  const { search } = useLocation()
  const fanpage = useFanpage()
  const errors = useAuthErrors()
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [submitting, setSubmitting] = useState(false)

  /** Dán cả tin nhắn Zalo vào ô nào cũng được: tự điền mật khẩu tạm, và email nếu trong tin có. */
  function edit(text: string, setField: (value: string) => void) {
    const found = readMessage(text)
    if (found) {
      setPassword(found.password)
      if (found.email) setUsername(found.email)
    } else setField(text)
  }

  // Lần hỏi phiên trước bị lỗi thì hỏi lại một lần, có khi bạn ấy vẫn còn đăng nhập.
  useEffect(() => {
    if (status === 'error') void refresh()
    // oxlint-disable-next-line react/exhaustive-deps -- chỉ hỏi lúc mở trang
  }, [])

  // Đã đăng nhập, kể cả ngay sau khi bấm Đăng nhập.
  if (status === 'authenticated') return <Continue returnTo={safeReturnTo(searchParams.get('returnTo'), isAppPath)} />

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
    errors.reset()
    try {
      await login(username.trim(), password)
    } catch (caught) {
      // Sai thì API không nói sai ô nào; đặt dưới ô mật khẩu vì đó là ô hay sai nhất.
      if (caught instanceof ApiError && caught.code === 'unauthenticated') errors.reject({ password: [caught.message] })
      else errors.fail(caught)
      setSubmitting(false)
    }
  }

  return (
    <AuthScreen>
      <Seo title="Đăng nhập" path="/login" robots="noindex, nofollow" />
      <AsyncState loading={status === 'loading'} empty={false}>
        <h1 className={`${authTitleClass} text-[34px]`}>Đăng nhập</h1>
        <p className="mb-7 mt-1.5 text-muted">
          Chào bạn, đây là chỗ dành cho thành viên APC. Lần đầu vào, bạn chép cả tin nhắn Zalo rồi dán vào ô mật khẩu là được.
        </p>

        <form className="flex flex-col gap-[18px]" onSubmit={handleSubmit} {...errors.form} noValidate aria-busy={submitting}>
          {errors.expired}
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
              maxLength={1000}
              value={username}
              onChange={(event) => {
                edit(event.target.value, setUsername)
                errors.edited('password')
              }}
              aria-invalid={!!errors.fields.username}
              aria-describedby={errors.fields.username ? 'username-errors' : undefined}
            />
            <FieldErrorList id="username-errors" messages={errors.fields.username} />
          </div>
          <PasswordField
            label="Mật khẩu"
            name="password"
            autoComplete="current-password"
            value={password}
            onChange={(value) => edit(value, setPassword)}
            errors={errors.fields.password}
            action={
              <Link to={`/forgot-password${search}`} className={`${authLinkClass} inline-flex min-h-11 items-end`}>
                Quên mật khẩu?
              </Link>
            }
          />
          {errors.alert}
          <Button type="submit" className="mt-1 w-full" disabled={submitting}>
            {submitting ? 'Đang đăng nhập…' : 'Đăng nhập'}
          </Button>
        </form>

        <p className="mt-7 border-t border-outline-variant pt-5">
          Bạn chưa vào CLB?{' '}
          <Link to="/recruitment" className={authLinkClass}>
            Nộp đơn
          </Link>
        </p>
        <p className="mt-2">
          Bạn không đăng nhập được? <FanpageLink url={fanpage} className={authLinkClass} />
        </p>
      </AsyncState>
    </AuthScreen>
  )
}
