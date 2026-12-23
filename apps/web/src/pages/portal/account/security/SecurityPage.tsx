import { type FormEvent, type ReactNode, useRef, useState } from 'react'
import { Link } from 'react-router-dom'

import { AsyncState } from '../../../../components/AsyncState'
import { Button } from '../../../../components/Button'
import { buttonClass } from '../../../../components/buttonClass'
import { ConfirmDialog } from '../../../../components/ConfirmDialog'
import { Icon } from '../../../../components/Icon'
import { PasswordField } from '../../../../components/PasswordField'
import { useApi } from '../../../../hooks/useApi'
import { useAuth } from '../../../../hooks/useAuth'
import { useFormErrors } from '../../../../hooks/useFormErrors'
import { useToast } from '../../../../hooks/useToast'
import { api, ApiError } from '../../../../lib/api'
import { RECOVERY_CODES_PATH } from '../../../../lib/auth'
import { formatDate, vnParts } from '../../../../lib/format'
import { PASSWORD_MIN, passwordLength } from '../../../../lib/passwordLength'
import { lastSeen } from '../../../admin/accounts/accountTypes'
import { deviceOf } from './device'

type Session = { id: string; userAgent: string | null; lastActiveAt: string; current: boolean }

/** PAGE-MEM-16: đổi mật khẩu (FLOW-10), xác minh 2 bước, và các máy đang đăng nhập (AUTH-08). */
export function SecurityPage() {
  const { user } = useAuth()
  const sessions = useApi<{ items: Session[] }>('/auth/sessions')
  return (
    <main>
      <h1 className="mb-3 font-display text-[29px] font-extrabold leading-[1.1] lg:text-[44px]">Mật khẩu và bảo mật</h1>
      <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-[18px] lg:grid-cols-[min(44%,560px)_minmax(0,1fr)] lg:gap-8">
        <PasswordCard onChanged={sessions.reload} />
        <div className="contents lg:grid lg:gap-6">
          {user?.twoFactorEnabled && <TwoFactorCard />}
          <Sessions sessions={sessions} />
        </div>
      </div>
      {user?.roles.some(({ role }) => role !== 'MEMBER') && (
        <Link to="/portal/account/roles" className="mt-3 inline-flex min-h-11 items-center gap-1.5 font-extrabold text-apc-blue hover:underline">
          Vai trò và phạm vi của bạn
          <Icon name="arrow_forward" className="text-[20px]" />
        </Link>
      )}
    </main>
  )
}

const cardClass = 'min-w-0 rounded-2xl px-[22px] py-[18px] max-lg:border max-lg:border-[#D5DDE8] lg:bg-soft'
const H2 = 'font-display text-[24px] font-bold leading-[1.2]'
const lineClass = 'max-lg:border-t max-lg:border-[#D5DDE8] lg:border-t-2 lg:border-paper'

function PasswordCard({ onChanged }: { onChanged: () => void }) {
  const { user } = useAuth()
  const toast = useToast()
  const errors = useFormErrors()
  const [currentPassword, setCurrentPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [pending, setPending] = useState(false)
  const length = passwordLength(newPassword)

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (pending) return
    if (!currentPassword) return errors.reject({ currentPassword: ['Bạn nhập mật khẩu đang dùng nhé.'] })
    setPending(true)
    errors.reset()
    try {
      // Chỉ một ô vì chữ đang hiện rõ; API vẫn nhận hai trường.
      await api('/auth/change-password', { body: { currentPassword, newPassword, confirmPassword: newPassword } })
      setCurrentPassword('')
      setNewPassword('')
      toast('Đã đổi mật khẩu, các máy khác đã đăng xuất')
      onChanged()
    } catch (caught) {
      errors.fail(caught, 'Tụi mình chưa đổi được mật khẩu, bạn thử lại giúp nhé.')
    } finally {
      setPending(false)
    }
  }

  return (
    <section aria-labelledby="change-password" className={cardClass}>
      <h2 id="change-password" className={`${H2} mb-3`}>
        Đổi mật khẩu
      </h2>
      <form {...errors.form} onSubmit={submit} noValidate aria-busy={pending} className="grid gap-3.5">
        {/* Cho trình quản lý mật khẩu biết mật khẩu mới thuộc tài khoản nào. */}
        <input type="text" name="email" autoComplete="username" value={user?.email ?? ''} readOnly hidden />
        <PasswordField label="Mật khẩu hiện tại" name="currentPassword" autoComplete="current-password" value={currentPassword} onChange={setCurrentPassword} errors={errors.fields.currentPassword} />
        <div>
          <PasswordField
            label="Mật khẩu mới"
            name="newPassword"
            autoComplete="new-password"
            shownAtFirst
            describedBy="password-hint"
            value={newPassword}
            onChange={setNewPassword}
            errors={errors.fields.newPassword}
          />
          {newPassword && (
            <p className={`mt-2.5 flex items-center gap-2 font-extrabold ${length.enough ? 'text-apc-blue' : 'text-muted'}`}>
              <Icon name={length.enough ? 'check_circle' : 'edit'} className={`text-[22px] ${length.enough ? "[font-variation-settings:'FILL'_1]" : ''}`} />
              {length.text}
            </p>
          )}
          <p id="password-hint" className="mt-1 text-[15px] text-muted">
            Mật khẩu cần từ {PASSWORD_MIN} ký tự trở lên. Bạn có thể dùng một câu dài dễ nhớ, sẽ tốt hơn mật khẩu rắc rối.
          </p>
        </div>
        {errors.message && Object.keys(errors.fields).length === 0 && (
          <p role="alert" className="rounded-xl bg-apc-red-pale px-3.5 py-2.5 font-bold text-apc-red-deep">
            {errors.message}
          </p>
        )}
        <div>
          <Button type="submit" disabled={pending} className="w-full !min-h-[50px] !rounded-xl !text-[17px] !shadow-[0_4px_0_#9A2A16]">
            {pending ? 'Đang đổi…' : 'Đổi mật khẩu'}
          </Button>
          <p className="mt-2.5 text-center text-[15px] text-muted">Khi bạn đổi mật khẩu, các máy khác sẽ tự động đăng xuất, còn máy này vẫn giữ đăng nhập.</p>
        </div>
      </form>
    </section>
  )
}

/** "02/11", khác năm nay thì có cả năm. */
const sinceDay = (value: string) => (vnParts(value).year === vnParts(new Date()).year ? formatDate(value).slice(0, 5) : formatDate(value))

function TwoFactorCard() {
  const { data, loading, error, reload } = useApi<{ enabledAt: string | null; unusedRecoveryCodes: number }>('/auth/two-factor/status')
  return (
    <section aria-labelledby="two-factor" className={cardClass}>
      <div className="mb-2.5 flex items-center justify-between gap-3">
        <h2 id="two-factor" className={H2}>
          Xác minh 2 bước
        </h2>
        <span className="shrink-0 rounded-[7px] bg-apc-blue-pale px-2 py-0.5 text-[14px] font-extrabold text-[#0B4A94]">Đang bật</span>
      </div>
      <p className="mb-4 flex items-start gap-3 lg:max-w-prose">
        <Icon name="verified_user" className="text-[36px] text-apc-blue" />
        Mỗi lần đăng nhập, bạn sẽ nhập thêm mã 6 số từ ứng dụng xác thực trên điện thoại. Nhờ vậy, dù có người biết mật khẩu cũng không vào được tài khoản của bạn.
      </p>
      <AsyncState loading={loading} error={error} empty={!data} onRetry={reload}>
        {data && (
          <dl>
            <Fact icon="phone_iphone" label="Ứng dụng xác thực">
              {data.enabledAt && `Đã kết nối từ ${sinceDay(data.enabledAt)}`}
            </Fact>
            <Fact icon="key" label="Mã dự phòng">
              Còn {data.unusedRecoveryCodes} mã chưa dùng
            </Fact>
          </dl>
        )}
      </AsyncState>
      <Link to={RECOVERY_CODES_PATH} className={buttonClass('outline', 'mt-3')}>
        <Icon name="key" className="text-[20px]" />
        Tạo mã dự phòng mới
      </Link>
    </section>
  )
}

const Fact = ({ icon, label, children }: { icon: string; label: string; children: ReactNode }) => (
  <div className={`${lineClass} flex min-h-[45px] items-center gap-3 py-2`}>
    <Icon name={icon} className="text-[24px] text-apc-blue" />
    <dt className="min-w-0 flex-1 font-extrabold">{label}</dt>
    <dd className="text-right text-muted">{children}</dd>
  </div>
)

function Sessions({ sessions }: { sessions: ReturnType<typeof useApi<{ items: Session[] }>> }) {
  const { data, loading, error, reload } = sessions
  const toast = useToast()
  const heading = useRef<HTMLHeadingElement>(null)
  const [confirming, setConfirming] = useState(false)
  const [pending, setPending] = useState<string | null>(null)
  const items = data?.items ?? []
  const others = items.filter((item) => !item.current).length

  /** Dòng vừa bấm sắp mất, nên đưa con trỏ về tiêu đề khối. */
  function done(message: string) {
    toast(message)
    heading.current?.focus()
    reload()
  }

  async function signOut({ id, userAgent }: Session) {
    if (pending) return
    setPending(id)
    try {
      await api(`/auth/sessions/${id}/revoke`, { method: 'POST' })
      done(`Đã đăng xuất ${deviceOf(userAgent).name}`)
    } catch (caught) {
      // 404: máy đó vừa tự đăng xuất, tải lại danh sách là đúng.
      if (caught instanceof ApiError && caught.status === 404) done(caught.message)
      else toast(caught instanceof ApiError ? caught.message : 'Tụi mình chưa đăng xuất được máy này, bạn thử lại giúp nhé.')
    } finally {
      setPending(null)
    }
  }

  return (
    <section aria-labelledby="sessions" className={cardClass}>
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
        <h2 id="sessions" ref={heading} tabIndex={-1} className={`${H2} outline-none`}>
          Máy đang đăng nhập
        </h2>
        {others > 0 && (
          <Button type="button" variant="danger" className="max-sm:w-full" onClick={() => setConfirming(true)}>
            <Icon name="logout" className="text-[20px]" />
            Đăng xuất mọi máy khác
          </Button>
        )}
      </div>
      <p className="mb-3 mt-1.5 text-muted">Nếu bạn thấy máy lạ, bạn hãy đăng xuất máy đó ngay rồi đổi mật khẩu nhé.</p>
      <AsyncState loading={loading} error={error} empty={!data} onRetry={reload}>
        <ul>
          {items.map((item) => {
            const device = deviceOf(item.userAgent)
            return (
              <li key={item.id} className={`${lineClass} flex items-center gap-[13px] py-3`}>
                <span className={`grid h-[46px] w-[46px] shrink-0 place-items-center rounded-xl ${item.current ? 'bg-apc-blue-pale text-[#0B4A94]' : 'bg-soft'}`}>
                  <Icon name={device.icon} className="text-[25px]" />
                </span>
                <p className="min-w-0 flex-1 leading-snug">
                  <b className="font-extrabold">{device.name}</b>{' '}
                  {item.current && <span className="ml-1 inline-block whitespace-nowrap rounded-[7px] bg-apc-gold-pale px-2 py-px text-[14px] font-extrabold text-[#6B4700]">Máy này</span>}
                  <span className="block text-[15px] text-muted">{item.current ? 'Đang dùng' : lastSeen(item.lastActiveAt)}</span>
                </p>
                {!item.current && (
                  <Button type="button" variant="outline" disabled={pending !== null} aria-label={`Đăng xuất ${device.name}, ${lastSeen(item.lastActiveAt)}`} onClick={() => void signOut(item)}>
                    <Icon name="logout" className="text-[20px]" />
                    {pending === item.id ? 'Đang xử lý…' : 'Đăng xuất'}
                  </Button>
                )}
              </li>
            )
          })}
        </ul>
      </AsyncState>
      <ConfirmDialog
        open={confirming}
        danger
        title="Đăng xuất mọi máy khác?"
        description={<p>{others} máy khác sẽ phải đăng nhập lại, còn máy bạn đang dùng thì vẫn giữ nguyên.</p>}
        reason="none"
        confirmLabel={`Đăng xuất ${others} máy`}
        onConfirm={async () => {
          await api('/auth/sessions/revoke-others', { method: 'POST' })
          done('Đã đăng xuất mọi máy khác')
        }}
        onClose={() => setConfirming(false)}
      />
    </section>
  )
}
