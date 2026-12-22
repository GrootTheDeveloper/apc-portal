import type { ReactNode } from 'react'

import { FieldError } from '../../../components/FieldError'
import { inputClass, labelClass } from '../../../components/formClass'
import type { EventDepartments } from './useEventDepartments'

// Vài ô nhỏ dùng ở cả form chính lẫn hộp Thêm tùy chọn.

/** Ghi chú nhạt cạnh nhãn: "(nếu có)". */
export const Optional = ({ children = 'nếu có' }: { children?: ReactNode }) => <span className="text-[14.5px] font-normal text-muted">({children})</span>

type DepartmentFieldProps = {
  label: string
  note?: string
  value: string
  /** buổi trong ban thì phải chọn ban, không để cả CLB */
  required: boolean
  options: EventDepartments
  error?: string[] | undefined
  onChange: (id: string) => void
}

export function DepartmentField({ label, note, value, required, options, error, onChange }: DepartmentFieldProps) {
  const { departments, isBoard, loading } = options
  return (
    <label className={labelClass}>
      {label}
      {note && <span className="text-[14.5px] font-normal text-muted">{note}</span>}
      <select name="departmentId" className={inputClass} value={value} disabled={loading} aria-invalid={!!error} onChange={(event) => onChange(event.target.value)}>
        {(!isBoard || required) && !value && <option value="">{loading ? 'Đang tải…' : 'Chọn ban'}</option>}
        {isBoard && !required && <option value="">Cả CLB, không thuộc ban nào</option>}
        {departments.map((department) => (
          <option key={department.id} value={department.id}>
            {department.name}
          </option>
        ))}
      </select>
      <FieldError messages={error} />
    </label>
  )
}

export function CheckField({ checked, onChange, label, note }: { checked: boolean; onChange: (checked: boolean) => void; label: string; note: string }) {
  return (
    <label className="flex cursor-pointer items-start gap-3 py-1">
      <input type="checkbox" className="mt-0.5 h-5 w-5 shrink-0 accent-apc-blue" checked={checked} onChange={(event) => onChange(event.target.checked)} />
      <span>
        <b>{label}</b>
        <span className="block text-[14.5px] text-muted">{note}</span>
      </span>
    </label>
  )
}
