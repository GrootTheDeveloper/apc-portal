import type { ReactNode } from 'react'

import { pillClass } from '../../../components/buttonClass'
import { FieldError } from '../../../components/FieldError'

type Props<Value extends string> = {
  legend: ReactNode
  name: string
  options: readonly { value: Value; label: string; disabled?: boolean }[]
  value: Value | ''
  onChange: (value: Value) => void
  messages?: readonly string[] | undefined
  disabled?: boolean
  className?: string
}

/** Chọn một trong vài viên tròn. Là nút chọn một thật của trình duyệt nên dùng được bằng phím mũi tên. */
export function PillChoice<Value extends string>({ legend, name, options, value, onChange, messages, disabled = false, className = '' }: Props<Value>) {
  return (
    <fieldset disabled={disabled} aria-describedby={`${name}-error`} className={`admin-wide min-w-0 ${className}`}>
      <legend className="mb-[5px] text-[15.5px] font-extrabold">{legend}</legend>
      <div className="flex flex-wrap gap-1.5">
        {options.map((option) => (
          <label
            key={option.value}
            className={`${pillClass(value === option.value)} relative cursor-pointer has-[:disabled]:cursor-default has-[:focus-visible]:outline has-[:focus-visible]:outline-[3px] has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-apc-blue ${option.disabled ? 'opacity-50' : ''}`}
          >
            <input type="radio" name={name} className="sr-only" checked={value === option.value} disabled={option.disabled} aria-invalid={!!messages} onChange={() => onChange(option.value)} />
            {option.label}
          </label>
        ))}
      </div>
      <FieldError id={`${name}-error`} messages={messages} />
    </fieldset>
  )
}
