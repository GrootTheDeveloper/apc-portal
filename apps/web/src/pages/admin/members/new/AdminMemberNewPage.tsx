import { type FormEvent, type ReactNode, useState } from 'react'

import { ModalCloseButton, ModalTitle } from '../../../../components/AdminModal'
import { Button } from '../../../../components/Button'
import { pillClass } from '../../../../components/buttonClass'
import { FieldError } from '../../../../components/FieldError'
import { inputClass, labelClass } from '../../../../components/formClass'
import { Icon } from '../../../../components/Icon'
import { type NewPassword, TemporaryPasswords } from '../../../../components/TemporaryPasswords'
import { useApi } from '../../../../hooks/useApi'
import { useFormErrors } from '../../../../hooks/useFormErrors'
import { api } from '../../../../lib/api'
import { DepartmentPills } from '../DepartmentPills'
import { ImportForm } from './ImportForm'

type Department = { id: string; name: string }
type FormProps = { hidden: boolean; departments: readonly Department[]; modes: ReactNode; onDone: (title: string, people: NewPassword[]) => void }

const MODES = [
  { value: 'one', label: 'Một bạn' },
  { value: 'many', label: 'Nhiều bạn từ Excel' },
] as const

const FIELDS = [
  { name: 'fullName', label: 'Họ và tên', type: 'text' },
  { name: 'studentId', label: 'MSSV', type: 'text' },
  { name: 'className', label: 'Lớp', type: 'text' },
  { name: 'cohort', label: 'Khóa', type: 'text' },
  { name: 'major', label: 'Ngành', type: 'text' },
  { name: 'phoneNumber', label: 'Số Zalo', type: 'tel' },
  { name: 'email', label: 'Email', type: 'email' },
] as const
type Values = Record<(typeof FIELDS)[number]['name'], string>

function OneForm({ hidden, departments, modes, onDone }: FormProps) {
  const [departmentId, setDepartmentId] = useState('')
  const [pending, setPending] = useState(false)
  const errors = useFormErrors()

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending) return
    const { departmentId: _chosen, ...values } = Object.fromEntries(new FormData(event.currentTarget)) as Values & { departmentId?: string }
    if (!departmentId) return errors.reject({ departmentId: ['Bạn chọn ban cho bạn ấy nhé.'] })
    setPending(true)
    try {
      const { user, temporaryPassword } = await api<{ user: { id: string }; temporaryPassword: string }>('/admin/accounts', { body: { ...values, departmentId } })
      const fullName = values.fullName.trim()
      const department = departments.find(({ id }) => id === departmentId)?.name ?? null
      onDone(`Đã thêm ${fullName}`, [{ id: user.id, fullName, email: values.email.trim(), phoneNumber: values.phoneNumber, department, temporaryPassword }])
    } catch (caught) {
      errors.fail(caught, 'Tụi mình chưa thêm được. Bạn thử lại giúp nhé.')
      setPending(false)
    }
  }

  return (
    <form {...errors.form} hidden={hidden} onSubmit={handleSubmit} noValidate>
      {!hidden && <ModalTitle note="Bạn ghi đúng thông tin như trên thẻ sinh viên nhé.">Thêm thành viên</ModalTitle>}
      <div className="grid gap-3.5 px-2 pb-4">
        {modes}
        {errors.message && (
          <p role="alert" className="admin-note admin-note-red !mb-0">
            {errors.message}
          </p>
        )}
        <div className="admin-form">
          {FIELDS.map(({ name, label, type }) => (
            <label key={name} className={`${labelClass} ${name === 'fullName' ? 'admin-wide' : ''}`}>
              {label}
              <input name={name} type={type} autoComplete="off" className={inputClass} aria-invalid={!!errors.fields[name]} readOnly={pending} />
              <FieldError messages={errors.fields[name]} />
            </label>
          ))}
          <DepartmentPills departments={departments} value={departmentId} onChange={setDepartmentId} messages={errors.fields.departmentId} disabled={pending} />
        </div>
        <p className="admin-note admin-note-gold !mb-0 flex items-start gap-2.5">
          <Icon name="key" className="text-[20px]" />
          Khi bạn bấm Thêm bạn này, tụi mình sẽ tạo sẵn mật khẩu tạm cho bạn ấy.
        </p>
      </div>
      <div className="admin-actions">
        <ModalCloseButton disabled={pending}>Quay lại</ModalCloseButton>
        <Button type="submit" disabled={pending}>
          <Icon name="person_add" className="text-[20px]" />
          {pending ? 'Đang thêm…' : 'Thêm bạn này'}
        </Button>
      </div>
    </form>
  )
}

/** Thêm một bạn, hoặc nhiều bạn từ Excel; xong thì hiện mật khẩu tạm để nhắn riêng từng người. */
export function AdminMemberNewPage() {
  const [mode, setMode] = useState<(typeof MODES)[number]['value']>('one')
  const [done, setDone] = useState<{ title: string; people: NewPassword[] } | null>(null)
  const departments = useApi<Department[]>('/admin/accounts/departments')
  if (done) return <TemporaryPasswords {...done} />

  const modes = (
    <>
      <div role="group" aria-label="Cách thêm" className="flex flex-wrap gap-1.5">
        {MODES.map(({ value, label }) => (
          <button key={value} type="button" className={pillClass(mode === value)} aria-pressed={mode === value} onClick={() => setMode(value)}>
            {label}
          </button>
        ))}
      </div>
      {departments.error && (
        <div role="alert" className="admin-note admin-note-red !mb-0 flex flex-wrap items-center justify-between gap-2">
          Tụi mình chưa tải được danh sách ban.
          <Button variant="outline" onClick={departments.reload}>
            Thử lại
          </Button>
        </div>
      )}
    </>
  )
  // Cả hai form cùng nằm trên trang để đổi qua lại không mất chữ đã nhập.
  const common = { departments: departments.data ?? [], modes, onDone: (title: string, people: NewPassword[]) => setDone({ title, people }) }
  return (
    <>
      <OneForm {...common} hidden={mode !== 'one'} />
      <ImportForm {...common} hidden={mode !== 'many'} />
    </>
  )
}
