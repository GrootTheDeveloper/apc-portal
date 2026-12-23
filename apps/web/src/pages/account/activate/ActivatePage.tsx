import { type FormEvent, useState } from 'react'

import { Button } from '../../../components/Button'
import { useAuth } from '../../../hooks/useAuth'
import { useLogout } from '../../../layouts/useLogout'
import { api, ApiError } from '../../../lib/api'
import { type Me, needsActivation } from '../../../lib/auth'
import { authTitleClass, logoutClass } from '../../auth/authClass'
import { AuthScreen } from '../../auth/AuthScreen'
import { Continue } from '../../auth/Continue'
import { NewPasswordField } from '../../auth/NewPasswordField'
import { useAuthErrors } from '../../auth/useAuthErrors'
import { useReturnTo } from '../../auth/useReturnTo'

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
      // Rớt mạng lúc nhận trả lời thì mật khẩu có thể đã lưu, bấm lại sẽ bị đưa ra trang đăng nhập.
      const unsure = caught instanceof ApiError && caught.status === 0
      errors.fail(unsure ? new ApiError(0, caught.code, 'Mạng vừa chập chờn nên tụi mình chưa chắc mật khẩu đã lưu. Bạn bấm lại nhé, nếu web đòi đăng nhập thì bạn dùng mật khẩu vừa đặt.') : caught)
      setSubmitting(false)
      // Mật khẩu đã đặt xong ở lần gửi trước hoặc ở tab khác: hỏi lại rồi đi tiếp.
      if (caught instanceof ApiError && caught.status === 409) void refresh()
    }
  }

  const name = user?.fullName.trim().split(/\s+/).at(-1)
  /** thành viên cũ quên mật khẩu, vừa được cấp mật khẩu tạm */
  const returning = user?.status === 'ACTIVE'

  return (
    <AuthScreen>
      <img src="/assets/mascot/lua_chao.webp" alt="" width={165} height={182} className="mx-auto mb-3" />
      <h1 className={`${authTitleClass} text-[34px]`}>
        Chào {name}, {returning ? 'bạn đặt mật khẩu mới nhé!' : 'mừng bạn đến với APC Portal!'}
      </h1>
      <p className="mb-5 mt-1.5">
        {returning ? 'Đặt xong, bạn vẫn đăng nhập bằng' : 'Bạn đặt mật khẩu riêng của mình nhé, từ giờ bạn sẽ đăng nhập bằng'} <b className="break-words">{user?.email}</b>.
        Mật khẩu tạm sẽ không dùng được nữa.
      </p>

      <form className="flex flex-col" onSubmit={handleSubmit} {...errors.form} noValidate aria-busy={submitting}>
        <NewPasswordField label="Đặt mật khẩu" value={newPassword} onChange={setNewPassword} errors={errors.fields.newPassword} email={user?.email ?? ''} />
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
