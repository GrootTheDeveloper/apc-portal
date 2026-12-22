import type { ReactNode } from 'react'

import { Button } from '../../../components/Button'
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
    <div className="grid gap-1.5">
      <label className={labelClass}>
        {label}
        {note && <span className="text-[14.5px] font-normal text-muted">{note}</span>}
        <select name="departmentId" className={inputClass} value={value} disabled={loading} aria-invalid={!!error} onChange={(event) => onChange(event.target.value)}>
          {(!isBoard || required) && !value && <option value="">{loading ? 'Đang tải…' : 'Chọn ban'}</option>}
          {isBoard && !required && <option value="">Cả CLB, không thuộc ban nào</option>}
          {/* Chưa tải được tên ban, hoặc ban đã lưu trữ: vẫn nói là đang có ban. */}
          {value && !departments.some((department) => department.id === value) && <option value={value}>{loading ? 'Đang tải…' : 'Ban đang phụ trách'}</option>}
          {departments.map((department) => (
            <option key={department.id} value={department.id}>
              {department.name}
            </option>
          ))}
        </select>
        <FieldError messages={error} />
      </label>
      {options.error && <LoadError text="Tụi mình chưa tải được tên các ban." onRetry={options.reload} />}
    </div>
  )
}

/** Phần phụ của form chưa tải được: một dòng lỗi, bấm để tải lại. */
export const LoadError = ({ text, onRetry }: { text: string; onRetry: () => void }) => (
  <p role="alert" className="flex flex-wrap items-center gap-x-2 text-[14.5px] font-bold text-apc-red-deep">
    {text}
    <button type="button" className="min-h-9 underline max-sm:min-h-11" onClick={onRetry}>
      Thử lại
    </button>
  </p>
)

/** Dòng báo chung của form. Người khác vừa lưu bản mới (409) thì có nút đọc lại dữ liệu. */
export function FormAlert({ errors: { message, stale }, onReload }: { errors: { message?: string | undefined; stale: boolean }; onReload?: (() => void) | undefined }) {
  if (!message) return null
  return (
    <div role="alert" className="admin-note admin-note-red mb-0">
      {message}
      {stale && onReload && (
        <Button type="button" variant="outline" className="mt-2 !flex" onClick={onReload}>
          Tải lại
        </Button>
      )}
    </div>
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
