import type { ReactNode } from 'react'

import { Icon } from './Icon'

type FilterSelectProps = {
  label: string
  value: string
  onChange: (value: string) => void
  icon?: string
  children: ReactNode
  /** đổi màu nền khi đứng trong dòng của bảng */
  className?: string
  disabled?: boolean
  invalid?: boolean
}

/** Ô chọn làm bộ lọc, dùng khi có hơn bốn lựa chọn (ít hơn thì dùng viên lọc `pillClass`). `children` là các `<option>`. */
export function FilterSelect({ label, value, onChange, icon, children, className = '', disabled = false, invalid = false }: FilterSelectProps) {
  return (
    <label className={`select-pale ${className}`}>
      {icon && <Icon name={icon} className="text-[20px]" />}
      <span className="sr-only">{label}</span>
      <select value={value} disabled={disabled} aria-invalid={invalid} onChange={(event) => onChange(event.target.value)}>
        {children}
      </select>
      <Icon name="arrow_drop_down" className="text-[22px]" />
    </label>
  )
}
