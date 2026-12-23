import { type ReactNode, useState } from 'react'

import { FieldErrorList } from './FieldErrorList'
import { inputClass } from './formClass'

type PasswordFieldProps = {
  label: string
  name: string
  value: string
  onChange: (value: string) => void
  autoComplete: 'current-password' | 'new-password'
  errors?: string[] | undefined
  disabled?: boolean
  /** đứng cùng hàng với nhãn, bên phải (vd link "Quên mật khẩu?") */
  action?: ReactNode
  /** hiện chữ ngay từ đầu, cho ô đặt mật khẩu mới chỉ nhập một lần */
  shownAtFirst?: boolean
  /** id của câu hướng dẫn nằm ngoài component */
  describedBy?: string
}

/** Ô mật khẩu có nhãn, nút Hiện/Ẩn và danh sách lỗi riêng của ô (lỗi 422 từ API). */
export function PasswordField({ label, name, value, onChange, autoComplete, errors = [], disabled, action, shownAtFirst = false, describedBy }: PasswordFieldProps) {
  const [shown, setShown] = useState(shownAtFirst)
  const errorId = `${name}-errors`
  return (
    <div className={`relative flex flex-col gap-1.5 ${action ? '-mt-3' : ''}`}>
      <label htmlFor={name} className={`font-extrabold ${action ? 'flex min-h-11 items-end' : ''}`}>
        {label}
      </label>
      <div className="relative">
        <input
          id={name}
          name={name}
          type={shown ? 'text' : 'password'}
          className={`${inputClass} !pr-[74px] font-semibold [&::-ms-reveal]:hidden`}
          autoComplete={autoComplete}
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          maxLength={1024}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          disabled={disabled}
          aria-invalid={errors.length > 0}
          aria-describedby={[describedBy, errors.length > 0 && errorId].filter(Boolean).join(' ') || undefined}
        />
        <button
          type="button"
          aria-label={shown ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
          onClick={() => setShown(!shown)}
          className="absolute inset-y-0 right-1.5 min-w-11 px-2.5 text-[15px] font-extrabold text-apc-blue hover:text-apc-blue-deep"
        >
          {shown ? 'Ẩn' : 'Hiện'}
        </button>
      </div>
      {/* Đứng sau ô trong mã để phím Tab từ ô trước vào thẳng ô mật khẩu. */}
      {action && <div className="absolute right-0 top-0 flex min-h-11 items-end">{action}</div>}
      <FieldErrorList id={errorId} messages={errors} />
    </div>
  )
}
