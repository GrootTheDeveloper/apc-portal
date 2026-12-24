import { type FormEvent, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'

import { Button } from '../../../components/Button'
import { FanpageLink } from '../../../components/FanpageLink'
import { FieldErrorList } from '../../../components/FieldErrorList'
import { inputClass } from '../../../components/formClass'
import { authLinkClass, authTitleClass } from '../authClass'
import { AuthScreen } from '../AuthScreen'
import { type ForgotState, requestLink } from '../passwordLink'
import { useAuthErrors } from '../useAuthErrors'
import { LinkSent } from './LinkSent'

/** Tự xin link đặt lại mật khẩu, khi máy chủ gửi được email. */
export function RequestLink({ fanpage }: { fanpage: string | undefined }) {
  const { search, state } = useLocation()
  const from = state as ForgotState | null
  const errors = useAuthErrors()
  const [email, setEmail] = useState(from?.email ?? '')
  const [sentAt, setSentAt] = useState(from?.sentAt)
  const [sending, setSending] = useState(false)

  if (sentAt) return <LinkSent email={email} sentAt={sentAt} onSent={setSentAt} onEditEmail={() => setSentAt(undefined)} />

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (sending) return
    const address = email.trim().toLowerCase()
    if (!address) return errors.reject({ email: ['Bạn nhập email nhé.'] })
    setSending(true)
    errors.reset()
    try {
      await requestLink(address)
      setEmail(address)
      setSentAt(Date.now())
    } catch (caught) {
      errors.fail(caught)
    }
    setSending(false)
  }

  return (
    <AuthScreen
      guide={{
        tone: 'ink',
        mascot: 'nang_thu',
        title: 'Bạn kiểm tra email nhé',
        tips: [
          'Nếu chưa thấy thư từ APC, bạn thử tìm trong mục Thư rác hoặc Quảng cáo nhé.',
          'Bạn có 60 phút để mở liên kết trong thư mới nhất và đặt lại mật khẩu.',
        ],
      }}
    >
      <img src="/assets/mascot/song_quen.webp" alt="" width={126} height={190} className="mx-auto mb-3" />
      <h1 className={`${authTitleClass} text-[34px]`}>Bạn quên mật khẩu?</h1>
      <p className="mb-5 mt-1.5">Không sao đâu, bạn nhập email đăng nhập nhé. Tụi mình sẽ gửi link để bạn đặt mật khẩu mới.</p>
      <form className="flex flex-col gap-4" onSubmit={handleSubmit} {...errors.form} noValidate aria-busy={sending}>
        <div className="flex flex-col gap-1.5">
          <label htmlFor="email" className="font-extrabold">
            Email
          </label>
          <input
            className={`${inputClass} font-semibold`}
            id="email"
            name="email"
            type="email"
            autoComplete="username"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            maxLength={254}
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            aria-invalid={!!errors.fields.email}
            aria-describedby={errors.fields.email ? 'email-errors' : undefined}
          />
          <FieldErrorList id="email-errors" messages={errors.fields.email} />
        </div>
        {errors.alert}
        <Button type="submit" className="mt-1 w-full" disabled={sending}>
          {sending ? 'Đang gửi…' : 'Gửi link cho mình'}
        </Button>
      </form>
      <p className="mt-5 text-center">
        Bạn không mở được email này? <FanpageLink url={fanpage} className={authLinkClass} />
      </p>
      <p className="mt-2 text-center">
        <Link to={`/login${search}`} className={`${authLinkClass} inline-flex min-h-11 items-center`}>
          Về trang đăng nhập
        </Link>
      </p>
    </AuthScreen>
  )
}
