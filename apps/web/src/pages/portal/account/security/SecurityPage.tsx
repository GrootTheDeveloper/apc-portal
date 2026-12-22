import { type FormEvent, useState } from 'react'

import { AdminPanel } from '../../../../components/AdminPanel'
import { Button } from '../../../../components/Button'
import { PasswordField } from '../../../../components/PasswordField'
import { api, ApiError } from '../../../../lib/api'
import { fieldErrors } from '../../../../lib/formErrors'
import { PasswordRules } from '../../../account/PasswordRules'

type Submit =
  | { phase: 'idle' | 'submitting' | 'done' }
  | { phase: 'error'; message: string; fields: Record<string, string[]> }

/** PAGE-MEM-16 — FLOW-10: đổi mật khẩu. Xong thì mọi thiết bị khác bị đăng xuất, thiết bị này giữ phiên. */
export function SecurityPage() {
  const [currentPassword, setCurrentPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [submit, setSubmit] = useState<Submit>({ phase: 'idle' })

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setSubmit({ phase: 'submitting' })
    try {
      await api('/auth/change-password', { body: { currentPassword, newPassword, confirmPassword } })
      setCurrentPassword('')
      setNewPassword('')
      setConfirmPassword('')
      setSubmit({ phase: 'done' })
    } catch (error) {
      const message =
        error instanceof ApiError && error.status !== 422 ? error.message : 'Chưa đổi được mật khẩu. Xem lỗi ở từng ô.'
      setSubmit({ phase: 'error', message, fields: fieldErrors(error) })
    }
  }

  const submitting = submit.phase === 'submitting'
  const fields = submit.phase === 'error' ? submit.fields : {}

  return (
    <main>
      <h1 className="portal-title">Bảo mật tài khoản</h1>
      <form onSubmit={handleSubmit} noValidate aria-busy={submitting} aria-labelledby="change-password">
        <AdminPanel>
          <h2 id="change-password" className="admin-h2">
            Đổi mật khẩu
          </h2>
          <div className="admin-body grid items-start gap-4 lg:grid-cols-[minmax(0,420px)_minmax(0,1fr)]">
            <div className="grid gap-3 [&_label]:font-body [&_label]:text-muted">
              <PasswordField
                label="mật khẩu hiện tại"
                name="currentPassword"
                autoComplete="current-password"
                value={currentPassword}
                onChange={setCurrentPassword}
                errors={fields.currentPassword}
                disabled={submitting}
              />
              <PasswordField
                label="mật khẩu mới"
                name="newPassword"
                autoComplete="new-password"
                value={newPassword}
                onChange={setNewPassword}
                errors={fields.newPassword}
                disabled={submitting}
              />
              <PasswordField
                label="nhập lại mật khẩu mới"
                name="confirmPassword"
                autoComplete="new-password"
                value={confirmPassword}
                onChange={setConfirmPassword}
                errors={fields.confirmPassword}
                disabled={submitting}
              />
            </div>
            <div className="[&>ul]:rounded-md [&>ul]:p-3">
              <PasswordRules extra="Khác mật khẩu hiện tại." />
            </div>
          </div>
          <div className="px-3">
            {submit.phase === 'error' && (
              <p role="alert" className="admin-note admin-note-red">
                {submit.message}
              </p>
            )}
            {submit.phase === 'done' && (
              <p role="status" className="admin-note">
                Đã đổi mật khẩu. Các thiết bị khác đã bị đăng xuất.
              </p>
            )}
          </div>
          <div className="admin-actions items-center">
            <p className="mr-auto text-muted">Sau khi đổi, các thiết bị khác đang đăng nhập sẽ bị đăng xuất; thiết bị này vẫn giữ đăng nhập.</p>
            <Button type="submit" disabled={submitting || !currentPassword || !newPassword || !confirmPassword}>
              {submitting ? 'Đang lưu…' : 'Đổi mật khẩu'}
            </Button>
          </div>
        </AdminPanel>
      </form>
    </main>
  )
}
