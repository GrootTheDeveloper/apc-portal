import { PillChoice } from './PillChoice'

type Props = {
  departments: readonly { id: string; name: string }[]
  value: string
  onChange: (id: string) => void
  messages?: readonly string[] | undefined
  disabled?: boolean
}

export function DepartmentPills({ departments, ...choice }: Props) {
  return <PillChoice legend="Ban" name="departmentId" options={departments.map(({ id, name }) => ({ value: id, label: name }))} {...choice} />
}
