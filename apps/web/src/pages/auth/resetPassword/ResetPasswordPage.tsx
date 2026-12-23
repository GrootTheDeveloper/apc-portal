import { type FormEvent, useEffect, useMemo, useState } from 'react'
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom'

import { AsyncState } from '../../../components/AsyncState'
import { Button } from '../../../components/Button'
import { buttonClass } from '../../../components/buttonClass'
import { FanpageLink } from '../../../components/FanpageLink'
import { Seo } from '../../../components/Seo'
import { useApi } from '../../../hooks/useApi'
import { useAuth } from '../../../hooks/useAuth'
import { useFanpage } from '../../../hooks/useFanpage'
import { api, ApiError } from '../../../lib/api'
import { DEFAULT_AFTER_LOGIN } from '../../../lib/returnTo'
import { authLinkClass, authTitleClass, plainButtonClass } from '../authClass'
import { AuthResult, AuthScreen } from '../AuthScreen'
import { NewPasswordField } from '../NewPasswordField'
import { type ForgotState, type LinkInfo, readLink, requestLink } from '../passwordLink'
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
      {link.token ? <ResetWithLink key={link.token} {...link} /> : <LinkExpired {...link} />}
    </>
  )
}

function ResetWithLink({ token, email, invite }: LinkInfo) {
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
  if (step === 'done') return <PasswordSaved invite={invite} />
  if (step === 'expired' || check.error?.code === 'link_expired') return <LinkExpired email={email} invite={invite} />

  return (
    <AuthScreen
      guide={check.loading || check.error ? undefined : {
        tone: 'blue',
        mascot: 'lua_khoa',
        title: 'Bạn kiểm tra kỹ nhé',
        tips: [
          'Mật khẩu hiện rõ khi bạn gõ. Nếu có người ở gần, bạn có thể bấm “Ẩn”.',
          'Sau khi lưu, bạn dùng mật khẩu vừa đặt để đăng nhập vào APC.',
        ],
      }}
    >
      <AsyncState loading={check.loading} error={check.error} empty={false} onRetry={check.reload}>
        <img src="/assets/mascot/lua_khoa.webp" alt="" width={161} height={182} className="mx-auto mb-3" />
        <h1 className={`${authTitleClass} text-[34px]`}>{invite ? 'Bạn đặt mật khẩu của mình nhé!' : 'Bạn đặt mật khẩu mới nhé!'}</h1>
        <p className="mb-5 mt-1.5">Đặt xong, bạn {invite ? '' : 'vẫn '}đăng nhập bằng {email ? <b className="break-words">{email}</b> : 'email cũ'}.</p>
        <form className="flex flex-col" onSubmit={handleSubmit} {...errors.form} noValidate aria-busy={submitting}>
          <NewPasswordField label={invite ? 'Mật khẩu' : 'Mật khẩu mới'} value={newPassword} onChange={setNewPassword} errors={errors.fields.newPassword} email={email} />
          {errors.alert}
          <Button type="submit" className="mt-1 w-full" disabled={submitting}>
            {submitting ? 'Đang lưu…' : invite ? 'Lưu mật khẩu' : 'Lưu mật khẩu mới'}
          </Button>
        </form>
      </AsyncState>
    </AuthScreen>
  )
}

/** Hết hạn, đã dùng, có link mới hơn. Không có email là trang vừa tải lại (mã không giữ ở đâu cả) hoặc link bị cắt mất phần mã. */
function LinkExpired({ email, invite }: Pick<LinkInfo, 'email' | 'invite'>) {
  const fanpage = useFanpage()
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

  // Tài khoản chưa vào lần nào thì không tự xin link được, CLB gửi lại thư mời.
  if (invite)
    return (
      <AuthResult
        image={{ src: '/assets/mascot/song_dongho.webp', width: 168, height: 216 }}
        title="Link này đã hết hạn rồi"
        text={<>Nếu đã đặt mật khẩu thì bạn đăng nhập luôn được. Còn chưa thì bạn <FanpageLink url={fanpage} className={authLinkClass}>nhắn tụi mình</FanpageLink> gửi lại thư mời nhé.</>}
        guide={{
          tone: 'ink',
          mascot: 'song_dongho',
          title: 'Bạn cần thư mời mới?',
          tips: ['Bạn nhắn CLB để xin lại thư mời nếu chưa đặt mật khẩu.', 'Khi nhận được thư mới nhất, bạn mở liên kết trong thư để đặt mật khẩu.'],
        }}
      >
        <Link to="/login" className={buttonClass('primary', 'mb-1 w-full')}>
          Đăng nhập
        </Link>
      </AuthResult>
    )

  return (
    <AuthResult
      image={{ src: '/assets/mascot/song_dongho.webp', width: 168, height: 216 }}
      guide={{
        tone: 'ink',
        mascot: 'song_dongho',
        title: 'Bạn mở thư mới nhất nhé',
        tips: [
          'Nếu đã xin lại liên kết, bạn hãy tìm thư gần nhất từ APC trong hộp thư đến hoặc mục thư rác.',
          'Liên kết đặt lại mật khẩu chỉ dùng được một lần và có hiệu lực trong 60 phút.',
        ],
      }}
      title={email ? 'Link này đã hết hạn rồi' : 'Bạn mở lại link trong thư nhé'}
      text={
        email
          ? 'Bạn bấm nút bên dưới để tụi mình gửi lại link mới về đúng email ban đầu.'
          : 'Để giữ an toàn, link chỉ nhận khi bạn bấm từ trong thư. Nếu link đó hết hạn, tụi mình gửi link mới cho bạn.'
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

const PasswordSaved = ({ invite }: { invite: boolean }) => (
  <AuthResult
    image={{ src: '/assets/mascot/lua_chao.webp', width: 195, height: 216 }}
    title={invite ? 'Tài khoản của bạn sẵn sàng rồi!' : 'Bạn đăng nhập lại được rồi!'}
    text={invite ? 'Bạn đăng nhập bằng email và mật khẩu vừa đặt nhé.' : 'Tụi mình đã lưu mật khẩu mới của bạn. Các thiết bị khác cũng đã được đăng xuất để đảm bảo an toàn.'}
  >
    <Link to={DEFAULT_AFTER_LOGIN} className={buttonClass('primary', 'mb-1 w-full')}>
      Vào Bảng tin
    </Link>
  </AuthResult>
)
