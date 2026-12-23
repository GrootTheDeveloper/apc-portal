import { useEffect, useState } from 'react'

import { plainButtonClass, quietButtonClass } from '../authClass'
import { AuthResult } from '../AuthScreen'
import { countdown, requestLink, secondsToResend } from '../passwordLink'
import { useAuthErrors } from '../useAuthErrors'

type LinkSentProps = { email: string; sentAt: number; onSent: (sentAt: number) => void; onEditEmail: () => void }

/** Vừa gửi link: câu báo giống nhau dù email có tài khoản hay không. */
export function LinkSent({ email, sentAt, onSent, onEditEmail }: LinkSentProps) {
  const errors = useAuthErrors()
  const [now, setNow] = useState(() => Date.now())
  const [sending, setSending] = useState(false)
  const left = secondsToResend(sentAt, now)
  const waiting = left > 0

  useEffect(() => {
    if (!waiting) return
    const timer = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(timer)
  }, [waiting])

  async function resend() {
    if (sending) return
    setSending(true)
    errors.reset()
    try {
      await requestLink(email)
      const at = Date.now()
      setNow(at)
      onSent(at)
    } catch (caught) {
      errors.fail(caught)
    }
    setSending(false)
  }

  return (
    <AuthResult
      image={{ src: '/assets/mascot/nang_thu.webp', width: 140, height: 200 }}
      title="Bạn kiểm tra hộp thư nhé"
      text={
        <>
          Nếu <b className="break-words">{email}</b> có trong hệ thống APC thì tụi mình đã gửi link cho bạn. Link có hiệu lực trong 60 phút.
        </>
      }
    >
      <p className="mb-1.5 rounded-xl bg-soft px-3.5 py-[11px]">Nếu chưa thấy thư, bạn thử kiểm tra trong mục Spam hoặc Quảng cáo nhé.</p>
      {errors.alert && <div className="text-left">{errors.alert}</div>}
      <button type="button" className={quietButtonClass} disabled={waiting || sending} onClick={resend}>
        {sending ? 'Đang gửi…' : waiting ? `Gửi lại sau ${countdown(left)}` : 'Gửi lại'}
      </button>
      <button type="button" className={plainButtonClass} onClick={onEditEmail}>
        Sửa lại địa chỉ email
      </button>
    </AuthResult>
  )
}
