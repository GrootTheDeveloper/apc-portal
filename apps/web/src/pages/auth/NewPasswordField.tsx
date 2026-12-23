import { Icon } from '../../components/Icon'
import { PasswordField } from '../../components/PasswordField'
import { PASSWORD_MIN, passwordLength } from '../../lib/passwordLength'

type NewPasswordFieldProps = { label: string; value: string; onChange: (value: string) => void; errors?: string[] | undefined; email: string }

/** Ô đặt mật khẩu mới: chỉ một ô vì chữ hiện rõ, kèm số ký tự và lời gợi ý. */
export function NewPasswordField({ label, value, onChange, errors, email }: NewPasswordFieldProps) {
  const { enough, text } = passwordLength(value)
  return (
    <>
      {/* Cho trình quản lý mật khẩu biết mật khẩu mới thuộc tài khoản nào. */}
      <input type="text" name="email" autoComplete="username" value={email} readOnly hidden />
      <PasswordField label={label} name="newPassword" autoComplete="new-password" shownAtFirst describedBy="password-hint" value={value} onChange={onChange} errors={errors} />
      <p className="mt-3 flex items-center gap-2 font-bold">
        <span className={`grid size-[26px] shrink-0 place-items-center rounded-full ${enough ? 'bg-apc-blue text-paper' : 'bg-soft text-muted'}`}>
          <Icon name={enough ? 'check' : 'edit'} className="text-[18px]" />
        </span>
        {text}
      </p>
      <p id="password-hint" className="mb-4 mt-1 text-muted">
        Mật khẩu cần có từ {PASSWORD_MIN} ký tự trở lên. Bạn chọn một câu dễ nhớ là tốt nhất.
      </p>
    </>
  )
}
