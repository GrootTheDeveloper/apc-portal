import { type FormEvent, useEffect, useRef, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'

import { Button } from '../../../components/Button'
import { buttonClass } from '../../../components/buttonClass'
import { FieldError } from '../../../components/FieldError'
import { Icon } from '../../../components/Icon'
import { useFormErrors } from '../../../hooks/useFormErrors'
import { useToast } from '../../../hooks/useToast'
import { useUnsaved } from '../../../hooks/useUnsaved'
import { api, ApiError } from '../../../lib/api'
import { formatTime } from '../../../lib/format'
import { weekdayDate } from '../../../lib/when'
import { zaloLink } from '../../../lib/zalo'
import { FormAlert } from '../../auth/AuthScreen'
import { phoneText } from '../../portal/members/types'
import { boxClass, FormField, Problem } from '../FormField'
import { MascotScreen } from '../MascotScreen'

type Reminder = { code: string; phoneNumber: string }

/** Ghi tên chờ nhắc khi mở đợt (REC-20). Ghi xong thì mã để xóa tên nằm trong `state` của trang, tải lại vẫn còn. */
export function RemindScreen({ opensAt }: { /** đợt đã lên lịch nhưng chưa tới giờ */ opensAt?: string }) {
  const reminder = (useLocation().state as { reminder?: Reminder } | null)?.reminder
  return reminder ? <Saved reminder={reminder} /> : <RemindForm opensAt={opensAt} />
}

function RemindForm({ opensAt }: { opensAt: string | undefined }) {
  const { pathname } = useLocation()
  const navigate = useNavigate()
  const errors = useFormErrors()
  const [form, setForm] = useState({ fullName: '', phoneNumber: '', consent: false })
  const [sending, setSending] = useState(false)
  useUnsaved(!sending && !!(form.fullName || form.phoneNumber))

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (sending) return
    const wrong: Record<string, string[]> = {
      ...(form.fullName.trim().length < 2 && { fullName: ['Bạn ghi tên giúp tụi mình nhé.'] }),
      ...(!zaloLink(form.phoneNumber) && { phoneNumber: ['Số Zalo gồm 10 chữ số, bắt đầu bằng số 0. Bạn xem lại giúp tụi mình nhé.'] }),
      ...(!form.consent && { consent: ['Bạn đánh dấu ô này để tụi mình được giữ tên và số Zalo nhé.'] }),
    }
    if (Object.keys(wrong).length > 0) return errors.reject(wrong)
    setSending(true)
    errors.reset()
    try {
      const { code } = await api<{ code: string }>('/public/recruitment-reminders', { body: form })
      navigate(pathname, { replace: true, state: { reminder: { code, phoneNumber: form.phoneNumber } satisfies Reminder } })
    } catch (caught) {
      setSending(false)
      errors.fail(caught)
    }
  }

  return (
    <MascotScreen
      back={
        <Link to="/recruitment" className="mb-1 inline-flex min-h-11 items-center gap-1.5 font-extrabold text-apc-blue hover:underline">
          <Icon name="arrow_back" className="text-[20px]" />
          Gia nhập APC
        </Link>
      }
      image="nang_gio"
      width={294}
      height={320}
      imageClass="mb-3 h-[170px]"
      title="Tụi mình chưa mở đợt tuyển"
      guide={opensAt ? undefined : {
        tone: 'red',
        mascot: 'nang_gio',
        title: 'Hẹn bạn đợt tuyển tới!',
        tips: [
          'Bạn dùng số điện thoại đang nhận tin nhắn Zalo nhé.',
          'Khi APC mở đợt tuyển, bạn sẽ nhận được lời nhắc để nộp đơn gia nhập.',
          'Nếu đổi ý, bạn có thể xóa tên ngay trên màn hình xác nhận.',
        ],
      }}
      text={
        opensAt
          ? `Đợt này bắt đầu nhận đơn lúc ${formatTime(opensAt)} ${weekdayDate(opensAt)}. Bạn để lại tên và số Zalo, tới lúc đó tụi mình sẽ nhắn bạn ngay.`
          : 'Bạn để lại tên và số Zalo, khi mở đợt mới tụi mình sẽ nhắn bạn ngay.'
      }
    >
      <form {...errors.form} noValidate aria-busy={sending} onSubmit={submit} className="mt-[18px] grid grid-cols-1 gap-[13px]">
        {errors.message && <FormAlert message={errors.message} />}
        <div className={opensAt ? 'contents' : 'grid grid-cols-1 gap-[13px] lg:[@media(max-height:600px)]:grid-cols-2'}>
          <FormField label="Tên bạn" errors={errors.fields.fullName}>
            {(field) => <input {...field} name="fullName" autoComplete="name" maxLength={100} className={boxClass} value={form.fullName} onChange={(event) => setForm({ ...form, fullName: event.target.value })} />}
          </FormField>
          <FormField label="Số Zalo" errors={errors.fields.phoneNumber}>
            {(field) => (
              <input {...field} name="phoneNumber" type="tel" autoComplete="tel" maxLength={30} className={boxClass} value={form.phoneNumber} onChange={(event) => setForm({ ...form, phoneNumber: event.target.value })} />
            )}
          </FormField>
        </div>
        <div>
          <label className="flex cursor-pointer items-center gap-3 rounded-[14px] bg-soft px-3.5 py-[11px] font-bold leading-[1.4]">
            <input
              type="checkbox"
              name="consent"
              checked={form.consent}
              aria-invalid={!!errors.fields.consent}
              aria-describedby={errors.fields.consent && 'loi-dong-y'}
              onChange={(event) => setForm({ ...form, consent: event.target.checked })}
              className="h-6 w-6 shrink-0 accent-apc-blue"
            />
            Mình đồng ý để CLB giữ tên và số Zalo tới khi mở đợt và xóa sau khi nhắn.
          </label>
          {errors.fields.consent && (
            <Problem id="loi-dong-y" icon={false}>
              <FieldError messages={errors.fields.consent} />
            </Problem>
          )}
        </div>
        <Button type="submit" className="mb-1 mt-[5px] w-full" disabled={sending}>
          <Icon name="notifications_active" className="text-[21px]" />
          {sending ? 'Đang ghi tên…' : 'Nhắc mình khi mở'}
        </Button>
      </form>
    </MascotScreen>
  )
}

function Saved({ reminder }: { reminder: Reminder }) {
  const { pathname } = useLocation()
  const navigate = useNavigate()
  const toast = useToast()
  const title = useRef<HTMLHeadingElement>(null)
  const [removing, setRemoving] = useState(false)
  const [problem, setProblem] = useState('')
  useEffect(() => title.current?.focus({ preventScroll: true }), [])

  async function remove() {
    if (removing) return
    setRemoving(true)
    setProblem('')
    try {
      await api('/public/recruitment-reminders/cancel', { body: { code: reminder.code } })
    } catch (caught) {
      // 404 là tên đã được xóa từ trước, đúng điều bạn ấy muốn.
      if (!(caught instanceof ApiError && caught.status === 404)) {
        setRemoving(false)
        return setProblem(caught instanceof ApiError ? caught.message : 'Tụi mình chưa xóa được, bạn thử lại nhé.')
      }
    }
    navigate(pathname, { replace: true, state: null })
    toast('Tụi mình đã xóa tên và số Zalo của bạn')
  }

  return (
    <main className="no-nav no-footer grid min-h-svh place-items-center bg-apc-blue px-[22px] pb-7 pt-12 text-center text-paper lg:min-h-[calc(100svh-72px)]">
      <div className="w-full max-w-[390px]">
        <h1 ref={title} tabIndex={-1} className="mx-auto max-w-[300px] text-balance font-display text-[40px] font-extrabold leading-[1.05] outline-none">
          Tụi mình đã ghi tên bạn rồi!
        </h1>
        <p className="mt-1.5 text-[17px]">
          Khi mở đợt, tụi mình sẽ nhắn Zalo cho bạn ngay.
          <b className="block text-apc-gold-soft">{phoneText(reminder.phoneNumber.replace(/\s/g, ''))}</b>
        </p>
        <img src="/assets/mascot/lua_chao.webp" alt="" width={398} height={440} className="mx-auto my-[26px] h-[270px] w-auto" />
        <p className="mb-3.5">Trong lúc đợi, bạn đi thử một buổi mở nhé.</p>
        <Link to="/events" className={buttonClass('light', 'mb-1 w-full !bg-apc-gold hover:!text-ink')}>
          <Icon name="event" className="text-[21px]" />
          Xem buổi sắp tới
        </Link>
        <button type="button" disabled={removing} onClick={remove} className="mt-2.5 min-h-11 font-extrabold underline underline-offset-2 hover:text-apc-gold-soft">
          {removing ? 'Đang xóa…' : 'Xóa tên mình khỏi danh sách nhắc'}
        </button>
        {problem && <p role="alert">{problem}</p>}
      </div>
    </main>
  )
}
