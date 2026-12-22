import { type FormEvent, useState } from 'react'

import { Button } from '../../../components/Button'
import { Icon } from '../../../components/Icon'
import { PasswordField } from '../../../components/PasswordField'
import { useAuth } from '../../../hooks/useAuth'
import { useLogout } from '../../../layouts/useLogout'
import { api, ApiError } from '../../../lib/api'
import { type Me, needsActivation } from '../../../lib/auth'
import { authTitleClass, logoutClass } from '../../auth/authClass'
import { AuthScreen } from '../../auth/AuthScreen'
import { Continue } from '../../auth/Continue'
import { useAuthErrors } from '../../auth/useAuthErrors'
import { useReturnTo } from '../../auth/useReturnTo'

// Khớp PASSWORD_MIN của API (password-policy.ts); đếm theo ký tự sau khi chuẩn hóa để chữ có dấu không bị tính thành hai.
const PASSWORD_MIN = 15
const countCharacters = (value: string) => [...value.normalize('NFC')].length

/**
 * PAGE-AUTH-02 — FLOW-09: đổi mật khẩu tạm thành mật khẩu riêng. Đây là trang duy nhất (cùng Đăng xuất) tài khoản đó được mở;
 * xong thì vào Bảng tin, ai giữ vai bắt buộc 2 lớp thì route guard đưa sang Xác minh 2 bước trước.
 */
export function ActivatePage() {
  const { user, setMe, refresh } = useAuth()
  const { logout } = useLogout()
  const returnTo = useReturnTo()
  const errors = useAuthErrors()
  const [newPassword, setNewPassword] = useState('')
  const [submitting, setSubmitting] = useState(false)

  if (user && !needsActivation(user)) return <Continue returnTo={returnTo} />

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (submitting) return
    setSubmitting(true)
    errors.reset()
    try {
      // Chỉ một ô vì chữ đang hiện rõ; API vẫn nhận hai trường.
      setMe(await api<Me>('/auth/activate', { body: { newPassword, confirmPassword: newPassword } }))
    } catch (caught) {
      errors.fail(caught)
      setSubmitting(false)
      // Mật khẩu đã đặt xong ở lần gửi trước hoặc ở tab khác: hỏi lại rồi đi tiếp.
      if (caught instanceof ApiError && caught.status === 409) void refresh()
    }
  }

  const length = countCharacters(newPassword)
  const enough = length >= PASSWORD_MIN
  const name = user?.fullName.trim().split(/\s+/).at(-1)
  /** thành viên cũ quên mật khẩu, vừa được cấp mật khẩu tạm */
  const returning = user?.status === 'ACTIVE'

  return (
    <AuthScreen>
      <img src="/assets/mascot/lua_chao.webp" alt="" width={165} height={182} className="mx-auto mb-3" />
      <h1 className={`${authTitleClass} text-[34px]`}>
        Chào {name}, {returning ? 'bạn đặt mật khẩu mới nhé!' : 'mừng bạn đến với CLB!'}
      </h1>
      <p className="mb-5 mt-1.5">
        Mật khẩu tạm chỉ dùng được một lần. {returning ? 'Đặt xong, bạn vẫn đăng nhập bằng' : 'Bạn đặt mật khẩu riêng của mình nhé, từ giờ bạn sẽ đăng nhập bằng'} <b className="break-words">{user?.email}</b>.
      </p>

      <form className="flex flex-col" onSubmit={handleSubmit} {...errors.form} noValidate aria-busy={submitting}>
        {/* Cho trình quản lý mật khẩu biết mật khẩu mới thuộc tài khoản nào. */}
        <input type="text" name="email" autoComplete="username" value={user?.email ?? ''} readOnly hidden />
        <PasswordField
          label="Đặt mật khẩu"
          name="newPassword"
          autoComplete="new-password"
          shownAtFirst
          describedBy="password-hint"
          value={newPassword}
          onChange={setNewPassword}
          errors={errors.fields.newPassword}
        />
        <p className="mt-3 flex items-center gap-2 font-bold">
          <span className={`grid size-[26px] shrink-0 place-items-center rounded-full ${enough ? 'bg-apc-blue text-paper' : 'bg-soft text-muted'}`}>
            <Icon name={enough ? 'check' : 'edit'} className="text-[18px]" />
          </span>
          {length === 0 ? 'Bạn nhập thử một câu nhé' : enough ? `Đủ dài rồi, ${length} ký tự` : `Được ${length} ký tự, bạn thêm ${PASSWORD_MIN - length} ký tự nữa nhé`}
        </p>
        <p id="password-hint" className="mb-4 mt-1 text-muted">
          Mật khẩu cần có từ {PASSWORD_MIN} ký tự trở lên. Bạn chọn một câu dễ nhớ là tốt nhất.
        </p>
        {errors.expired}
        {errors.alert}
        <Button type="submit" className="mt-1 w-full" disabled={submitting}>
          {submitting ? 'Đang lưu…' : 'Lưu và vào Portal'}
        </Button>
      </form>
      <p className="mt-4 text-center">
        <button type="button" disabled={submitting} onClick={logout} className={logoutClass}>
          Đăng xuất
        </button>
      </p>
    </AuthScreen>
  )
}
