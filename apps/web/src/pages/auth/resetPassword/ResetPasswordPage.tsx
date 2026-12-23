import { type FormEvent, useEffect, useMemo, useState } from 'react'
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom'

import { AsyncState } from '../../../components/AsyncState'
import { Button } from '../../../components/Button'
import { buttonClass } from '../../../components/buttonClass'
import { Seo } from '../../../components/Seo'
import { useApi } from '../../../hooks/useApi'
import { useAuth } from '../../../hooks/useAuth'
import { api, ApiError } from '../../../lib/api'
import { DEFAULT_AFTER_LOGIN } from '../../../lib/returnTo'
import { authTitleClass, plainButtonClass } from '../authClass'
import { AuthResult, AuthScreen } from '../AuthScreen'
import { NewPasswordField } from '../NewPasswordField'
import { type ForgotState, readLink, requestLink } from '../passwordLink'
import { useAuthErrors } from '../useAuthErrors'

/** Mở từ link trong thư: đọc mã sau dấu `#` rồi xóa khỏi thanh địa chỉ, đặt mật khẩu mới, báo xong hoặc báo link hết hạn. */
export function ResetPasswordPage() {
  const { hash } = useLocation()
  const navigate = useNavigate()
  const [link, setLink] = useState(() => readLink(hash))
  useEffect(() => {
    if (!hash) return
    // oxlint-disable-next-line react/set-state-in-effect -- dán link khác vào cùng tab thì trang không tải lại, chỉ phần sau # đổi
    setLink(readLink(hash))
    navigate('/reset-password', { replace: true })
  }, [hash, navigate])

  return (
    <>
      <Seo title="Đặt mật khẩu mới" path="/reset-password" robots="noindex, nofollow" />
      {link.token ? <ResetWithLink key={link.token} token={link.token} email={link.email} /> : <LinkExpired email={link.email} />}
    </>
  )
}

function ResetWithLink({ token, email }: { token: string; email: string }) {
  const { refresh } = useAuth()
  // Hỏi trước để người dùng khỏi gõ mật khẩu mới rồi mới biết link đã hết hạn.
  const check = useApi('/auth/password-link/check', useMemo(() => ({ body: { token } }), [token]))
  const errors = useAuthErrors()
  const [newPassword, setNewPassword] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [step, setStep] = useState<'form' | 'expired' | 'done'>('form')

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (submitting) return
    setSubmitting(true)
    errors.reset()
    try {
      // Chỉ một ô vì chữ đang hiện rõ; API vẫn nhận hai trường.
      await api('/auth/password-link/use', { body: { token, newPassword, confirmPassword: newPassword } })
      setStep('done')
      // Máy này đang đăng nhập thì phiên cũng vừa bị thu hồi.
      void refresh()
    } catch (caught) {
      if (caught instanceof ApiError && caught.code === 'link_expired') return setStep('expired')
      errors.fail(caught)
      setSubmitting(false)
    }
  }

  // Máy chủ không còn gửi được email: về màn nhắn CLB.
  if (check.error?.status === 404) return <Navigate to="/forgot-password" replace />
  if (step === 'done') return <PasswordSaved />
  if (step === 'expired' || check.error?.code === 'link_expired') return <LinkExpired email={email} />

  return (
    <AuthScreen>
      <AsyncState loading={check.loading} error={check.error} empty={false} onRetry={check.reload}>
        <img src="/assets/mascot/lua_khoa.webp" alt="" width={161} height={182} className="mx-auto mb-3" />
        <h1 className={`${authTitleClass} text-[34px]`}>Bạn đặt mật khẩu mới nhé!</h1>
        <p className="mb-5 mt-1.5">Đặt xong, bạn vẫn đăng nhập bằng {email ? <b className="break-words">{email}</b> : 'email cũ'}.</p>
        <form className="flex flex-col" onSubmit={handleSubmit} {...errors.form} noValidate aria-busy={submitting}>
          <NewPasswordField label="Mật khẩu mới" value={newPassword} onChange={setNewPassword} errors={errors.fields.newPassword} email={email} />
          {errors.alert}
          <Button type="submit" className="mt-1 w-full" disabled={submitting}>
            {submitting ? 'Đang lưu…' : 'Lưu mật khẩu mới'}
          </Button>
        </form>
      </AsyncState>
    </AuthScreen>
  )
}

/** Hết hạn, đã dùng, có link mới hơn, hoặc link bị cắt mất phần mã. */
function LinkExpired({ email }: { email: string }) {
  const navigate = useNavigate()
  const errors = useAuthErrors()
  const [sending, setSending] = useState(false)

  async function sendAgain() {
    if (sending) return
    // Không biết email ban đầu: sang trang Quên mật khẩu để nhập lại.
    if (!email) return navigate('/forgot-password')
    setSending(true)
    errors.reset()
    try {
      await requestLink(email)
      navigate('/forgot-password', { state: { email, sentAt: Date.now() } satisfies ForgotState })
    } catch (caught) {
      errors.fail(caught)
      setSending(false)
    }
  }

  return (
    <AuthResult
      image={{ src: '/assets/mascot/song_dongho.webp', width: 168, height: 216 }}
      title="Link này đã hết hạn rồi"
      text={
        email
          ? 'Bạn bấm nút bên dưới để tụi mình gửi lại link mới về đúng email ban đầu.'
          : 'Bạn bấm nút bên dưới rồi nhập email, tụi mình sẽ gửi link mới cho bạn.'
      }
    >
      {errors.alert && <div className="text-left">{errors.alert}</div>}
      <Button type="button" className="mb-1 w-full" disabled={sending} onClick={sendAgain}>
        {sending ? 'Đang gửi…' : 'Gửi link mới'}
      </Button>
      <Link to="/login" className={plainButtonClass}>
        Về trang đăng nhập
      </Link>
    </AuthResult>
  )
}

const PasswordSaved = () => (
  <AuthResult
    image={{ src: '/assets/mascot/lua_chao.webp', width: 195, height: 216 }}
    title="Bạn đăng nhập lại được rồi!"
    text="Tụi mình đã lưu mật khẩu mới của bạn. Các thiết bị khác cũng đã được đăng xuất để đảm bảo an toàn."
  >
    <Link to={DEFAULT_AFTER_LOGIN} className={buttonClass('primary', 'mb-1 w-full')}>
      Vào Bảng tin
    </Link>
  </AuthResult>
)
