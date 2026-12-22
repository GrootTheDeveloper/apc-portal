import { type ReactNode, type SelectHTMLAttributes, useId } from 'react'

import { FieldError } from '../../components/FieldError'
import { inputClass } from '../../components/formClass'
import { Icon } from '../../components/Icon'

export const boxClass = `${inputClass} min-h-12 !text-[16px] font-semibold`

type FormFieldProps = {
  label: string
  /** thêm chữ (nếu có) sau nhãn */
  optional?: boolean
  /** dòng nhỏ giữa nhãn và ô */
  hint?: string | undefined
  /** dòng nhỏ dưới ô */
  note?: string | false | undefined
  errors?: readonly string[] | undefined
  /** thay cho câu lỗi mặc định, vd câu bấm được để sửa */
  problem?: ReactNode
  children: (field: { id: string; 'aria-describedby': string | undefined; 'aria-invalid': boolean }) => ReactNode
}

/** Một ô của biểu mẫu tuyển: nhãn đậm, câu gợi ý, ô nhập, lỗi nằm dưới và được đọc cùng ô. */
export function FormField({ label, optional = false, hint, note, errors, problem, children }: FormFieldProps) {
  const id = useId()
  const describedBy = [hint && `${id}-hint`, errors && `${id}-error`, note && `${id}-note`].filter(Boolean).join(' ') || undefined
  return (
    <div className="min-w-0">
      <label htmlFor={id} className="mb-[5px] block font-extrabold">
        {label}
        {optional && <span className="text-[14.5px] font-semibold text-muted"> (nếu có)</span>}
      </label>
      {hint && (
        <p id={`${id}-hint`} className="mb-1.5 text-[14.5px] text-muted">
          {hint}
        </p>
      )}
      {children({ id, 'aria-describedby': describedBy, 'aria-invalid': !!errors })}
      {errors && (
        <Problem id={`${id}-error`} icon={!!problem}>
          {problem ?? <FieldError messages={errors} />}
        </Problem>
      )}
      {note && (
        <p id={`${id}-note`} className="mt-[5px] text-[14.5px] text-muted">
          {note}
        </p>
      )}
    </div>
  )
}

/** `icon={false}` khi nội dung đã tự có biểu tượng (FieldError). */
export function Problem({ id, icon = true, children }: { id?: string; icon?: boolean; children: ReactNode }) {
  return (
    <div id={id} className="mt-1.5 flex items-center gap-[5px] text-[15px] font-bold leading-snug text-apc-red">
      {icon && <Icon name="error" className="text-[18px]" />}
      <span className="min-w-0">{children}</span>
    </div>
  )
}

export function SelectBox({ options, ...rest }: { options: readonly string[] } & SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <div className="relative">
      <select {...rest} className={`${boxClass} appearance-none truncate !pr-11`}>
        <option value="">Chọn</option>
        {options.map((option) => (
          <option key={option}>{option}</option>
        ))}
      </select>
      <Icon name="expand_more" className="pointer-events-none absolute right-[11px] top-3 text-[24px]" />
    </div>
  )
}
