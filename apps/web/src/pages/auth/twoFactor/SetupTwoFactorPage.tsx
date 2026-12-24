import { type FormEvent, useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'

import { Button } from '../../../components/Button'
import { Icon } from '../../../components/Icon'
import { PasswordField } from '../../../components/PasswordField'
import { useAuth } from '../../../hooks/useAuth'
import { useLogout } from '../../../layouts/useLogout'
import { api, ApiError } from '../../../lib/api'
import { type Me, RECOVERY_CODES_PATH } from '../../../lib/auth'
import { authLinkClass, authTitleClass, logoutClass } from '../authClass'
import { AuthScreen } from '../AuthScreen'
import { Continue } from '../Continue'
import { useAuthErrors } from '../useAuthErrors'
import { useReturnTo } from '../useReturnTo'
import { ClockHint, CodeHelp, CodeInput } from './CodeInput'
import { RecoveryCodes } from './RecoveryCodes'

type Setup = { qrCodeDataUrl: string; manualKey: string }

const PREPARE = [
  { title: 'Cài ứng dụng xác thực', text: 'Google Authenticator, Microsoft Authenticator hoặc Authy', tone: 'bg-apc-blue-pale' },
  { title: 'Quét mã trên màn hình', text: 'Chỉ làm một lần trên mỗi điện thoại', tone: 'bg-apc-gold-pale' },
  { title: 'Lưu mã dự phòng', text: 'Để bạn vẫn đăng nhập được khi mất điện thoại', tone: 'bg-apc-red-pale' },
]

/**
 * Xác minh 2 bước cho hai vai bắt buộc (FLOW-27): vì sao cần và nhập lại mật khẩu → quét mã → nhập 6 số → cất mã dự phòng.
 * Bốn bước nằm trong một trang vì khóa và mã dự phòng chỉ được giữ trong bộ nhớ; tải lại trang thì làm lại từ đầu.
 */
export function SetupTwoFactorPage() {
  const { user, setMe, refresh } = useAuth()
  const { logout } = useLogout()
  const navigate = useNavigate()
  const returnTo = useReturnTo()
  const errors = useAuthErrors()
  const [step, setStep] = useState<1 | 2 | 3 | 4>(1)
  const [password, setPassword] = useState('')
  const [setup, setSetup] = useState<Setup | null>(null)
  const [code, setCode] = useState('')
  const [recoveryCodes, setRecoveryCodes] = useState<string[]>([])
  const [sending, setSending] = useState(false)
  const [copied, setCopied] = useState('')
  const title = useRef<HTMLHeadingElement>(null)

  // Sang bước mới thì về đầu trang và báo tên bước cho trình đọc màn hình; bước 3 con trỏ đã nằm sẵn ở ô mã.
  useEffect(() => {
    if (step === 1) return
    window.scrollTo({ top: 0, behavior: 'instant' })
    if (step !== 3) title.current?.focus({ preventScroll: true })
  }, [step])

  // Đã bật rồi (mở lại link này, bật xong ở tab khác) hoặc vai không cần nữa.
  if (step === 1 && user?.twoFactor !== 'setup') return <Continue returnTo={returnTo} />

  async function send(action: () => Promise<void>) {
    if (sending) return
    setSending(true)
    errors.reset()
    try {
      await action()
    } catch (caught) {
      // Rớt mạng thì giữ mã để bấm lại được ngay.
      if (caught instanceof ApiError && caught.status === 422) setCode('')
      // Lần bấm trước máy chủ đã bật xong mà mạng rớt lúc trả lời: sang tạo bộ mã dự phòng, đừng để kẹt ở bước này.
      if (caught instanceof ApiError && caught.status === 409) {
        if ((await refresh())?.twoFactorEnabled) {
          navigate(RECOVERY_CODES_PATH, { replace: true, state: { returnTo, missed: true } })
          return
        }
        setStep(1)
      }
      errors.fail(caught)
    } finally {
      setSending(false)
    }
  }

  function start(event: FormEvent) {
    event.preventDefault()
    if (!password) return errors.reject({ password: ['Bạn nhập mật khẩu đang dùng nhé.'] })
    void send(async () => {
      setSetup(await api<Setup>('/auth/two-factor/setup', { body: { password } }))
      setPassword('')
      setStep(2)
    })
  }

  function confirm(event: FormEvent) {
    event.preventDefault()
    if (code.length !== 6) return errors.reject({ code: ['Bạn nhập đủ 6 số nhé.'] })
    void send(async () => {
      const result = await api<{ recoveryCodes: string[]; me: Me }>('/auth/two-factor/confirm', { body: { code } })
      setRecoveryCodes(result.recoveryCodes)
      setMe(result.me)
      setStep(4)
    })
  }

  async function copyKey(key: string) {
    try {
      await navigator.clipboard.writeText(key)
      setCopied('Đã chép')
    } catch {
      setCopied('Chưa chép được, bạn gõ tay giúp nhé')
    }
  }

  const board = user?.privilegedRole !== 'TECH_ADMIN'

  return (
    <AuthScreen>
      <div aria-hidden className="mb-2.5 flex gap-1.5">
        {[1, 2, 3, 4].map((index) => (
          <span key={index} className={`h-[7px] flex-1 rounded-full ${index <= step ? 'bg-apc-blue' : 'bg-soft'}`} />
        ))}
      </div>
      <p className="mb-3.5 font-bold text-muted">Bước {step}/4</p>

      {step === 1 && (
        <>
          <img src="/assets/mascot/lua_the.webp" alt="" width={80} height={140} className="mx-auto mb-2.5" />
          <h1 className={`${authTitleClass} text-[31px]`}>Thêm một lớp bảo vệ cho tài khoản {user?.privilegedRole === 'TESTER' ? 'Tester' : board ? 'Ban Chủ nhiệm' : 'Kỹ thuật'}</h1>
          <p className="mb-3.5 mt-2">
            Vì tài khoản này {board ? 'xem được dữ liệu cá nhân của thành viên' : 'quản lý được tài khoản của mọi người'}, tụi mình cần bật xác minh 2 bước. Ngoài mật khẩu,
            mỗi lần đăng nhập bạn điền thêm 6 số từ điện thoại.
          </p>
          <ol className="mb-4 grid gap-2.5">
            {PREPARE.map((item) => (
              <li key={item.title} className={`rounded-[14px] px-3.5 py-3 ${item.tone}`}>
                <b className="block font-display text-[19px] font-bold leading-[1.12]">{item.title}</b>
                {item.text}
              </li>
            ))}
          </ol>
          <form className="flex flex-col gap-4" onSubmit={start} {...errors.form} noValidate aria-busy={sending}>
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
              {sending ? 'Đang kiểm tra…' : 'Đã cài xong, tiếp tục'}
            </Button>
          </form>
          <p className="mt-3 text-center">
            <button type="button" onClick={logout} className={logoutClass}>
              Đăng xuất
            </button>
          </p>
        </>
      )}

      {step === 2 && setup && (
        <>
          <h1 ref={title} tabIndex={-1} className={`${authTitleClass} text-[30px]`}>
            Quét mã QR trên màn hình
          </h1>
          <p className="mb-3.5 mt-1.5">Bạn mở ứng dụng xác thực, chọn dấu cộng rồi hướng camera vào mã QR trên màn hình nhé.</p>
          <div className="grid place-items-center rounded-[20px] bg-soft p-5">
            <img src={setup.qrCodeDataUrl} alt="Mã QR để thêm APC Portal vào ứng dụng xác thực" width={210} height={210} className="[image-rendering:pixelated]" />
          </div>
          <div className="mb-[18px] mt-3.5 rounded-[14px] border-2 border-dashed border-[#9FB0C6] px-3.5 pb-1.5 pt-2.5">
            <p className="text-[15px] text-muted">Nếu không quét được, bạn nhập mã này vào ứng dụng thay thế.</p>
            <p className="mt-0.5 break-words font-code text-[17px] font-bold tracking-[0.5px]">{setup.manualKey.match(/.{1,4}/g)?.join(' ')}</p>
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => void copyKey(setup.manualKey)}
                className="inline-flex min-h-11 items-center gap-1.5 font-extrabold text-apc-blue hover:text-apc-blue-deep"
              >
                <Icon name="content_copy" className="text-[20px]" />
                Chép mã
              </button>
              <span role="status" className="text-[15px] text-muted">
                {copied}
              </span>
            </div>
          </div>
          <Button type="button" className="w-full" onClick={() => setStep(3)}>
            Quét xong, tiếp tục
          </Button>
        </>
      )}

      {step === 3 && (
        <>
          <h1 className={`${authTitleClass} text-[30px]`}>Nhập mã 6 số từ ứng dụng</h1>
          <p className="mb-5 mt-1.5">Ứng dụng sẽ hiện mã 6 số cho APC Portal, và mã này tự đổi sau mỗi 30 giây.</p>
          <form className="flex flex-col gap-5" onSubmit={confirm} {...errors.form} noValidate aria-busy={sending}>
            <CodeInput value={code} onChange={setCode} errors={errors.fields.code} />
            <CodeHelp />
            {errors.alert}
            <Button type="submit" className="w-full" disabled={sending}>
              {sending ? 'Đang kiểm tra…' : 'Xác nhận'}
            </Button>
          </form>
          <ClockHint />
          <p className="mt-1 text-center">
            <button type="button" onClick={() => setStep(2)} className={`${authLinkClass} min-h-11 px-3`}>
              Xem lại mã QR
            </button>
          </p>
        </>
      )}

      {step === 4 && (
        <>
          <h1 ref={title} tabIndex={-1} className={`${authTitleClass} text-[30px]`}>
            Lưu mã dự phòng
          </h1>
          <RecoveryCodes codes={recoveryCodes} returnTo={returnTo} />
        </>
      )}
    </AuthScreen>
  )
}
