import { pillClass } from '../../../components/buttonClass'
import { FieldError } from '../../../components/FieldError'

type Props = {
  departments: readonly { id: string; name: string }[]
  value: string
  onChange: (id: string) => void
  messages?: readonly string[] | undefined
  disabled?: boolean
}

/** Chọn ban bằng viên tròn. Là nút chọn một thật của trình duyệt nên dùng được bằng phím mũi tên. */
export function DepartmentPills({ departments, value, onChange, messages, disabled = false }: Props) {
  return (
    <fieldset disabled={disabled} aria-describedby="member-department-error" className="admin-wide min-w-0">
      <legend className="mb-[5px] text-[15.5px] font-extrabold">Ban</legend>
      <div className="flex flex-wrap gap-1.5">
        {departments.map((department) => (
          <label
            key={department.id}
            className={`${pillClass(value === department.id)} relative cursor-pointer has-[:focus-visible]:outline has-[:focus-visible]:outline-[3px] has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-apc-blue`}
          >
            <input type="radio" name="departmentId" className="sr-only" checked={value === department.id} aria-invalid={!!messages} onChange={() => onChange(department.id)} />
            {department.name}
          </label>
        ))}
      </div>
      <FieldError id="member-department-error" messages={messages} />
    </fieldset>
  )
}
