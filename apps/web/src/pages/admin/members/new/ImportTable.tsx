import { inputClass } from '../../../../components/formClass'
import { Icon } from '../../../../components/Icon'
import { type Column, EXTRA, LABELS, type Line, type RowError } from './importLines'

type Props = {
  lines: Line[]
  errors: RowError[]
  departments: readonly { id: string; name: string }[]
  disabled: boolean
  onChange: (lines: Line[], errors: RowError[]) => void
}

/** Bảng xem trước danh sách sắp nhập; dòng sai tô đỏ, sửa ngay tại chỗ hoặc bỏ hẳn dòng đó. */
export function ImportTable({ lines, errors, departments, disabled, onChange }: Props) {
  return (
    <div className="overflow-hidden rounded-[10px] border border-[#d5dde8]">
      <table className="import-table">
        <thead>
          <tr>
            <th>#</th>
            <th>Họ và tên</th>
            <th>MSSV</th>
            <th>Lớp</th>
            <th>Ban</th>
          </tr>
        </thead>
        {lines.map((line, index) => {
          const problems = errors.filter(({ row }) => row === index)
          const extra = EXTRA.filter((column) => line.fix.includes(column))
          const update = (column: Column, value: string) =>
            onChange(
              lines.map((other) => (other === line ? { ...line, values: { ...line.values, [column]: value } } : other)),
              errors.filter((problem) => problem.row !== index || problem.column !== column),
            )
          const remove = () =>
            onChange(
              lines.filter((other) => other !== line),
              errors.filter(({ row }) => row !== index).map((problem) => ({ ...problem, row: problem.row > index ? problem.row - 1 : problem.row })),
            )
          const cell = (column: Column) => {
            const value = line.values[column]
            if (!line.fix.includes(column)) return value
            const common = { 'aria-label': `${LABELS[column]}, dòng ${index + 1}`, 'aria-invalid': problems.some((problem) => problem.column === column), className: inputClass, disabled }
            if (column !== 'department') return <input {...common} placeholder={LABELS[column]} maxLength={200} autoComplete="off" value={value} onChange={(event) => update(column, event.target.value)} />
            return (
              <select {...common} value={departments.some(({ name }) => name === value) ? value : ''} onChange={(event) => update(column, event.target.value)}>
                <option value="">Chọn ban</option>
                {departments.map((department) => (
                  <option key={department.id}>{department.name}</option>
                ))}
              </select>
            )
          }
          return (
            <tbody key={line.key} className={problems.length > 0 ? 'bg-apc-red-pale' : ''}>
              <tr>
                <td className="font-bold text-muted">{index + 1}</td>
                <td className="font-extrabold">
                  {cell('fullName')}
                  <span className="block text-[14px] font-normal text-muted sm:hidden">{line.values.department}</span>
                </td>
                <td>{cell('studentId')}</td>
                <td>{cell('className')}</td>
                <td>{line.values.department}</td>
              </tr>
              {(problems.length > 0 || extra.length > 0) && (
                <tr>
                  <td colSpan={5}>
                    {extra.length > 0 && (
                      <div className="mb-1.5 grid gap-2 sm:grid-cols-2">
                        {extra.map((column) => (
                          <div key={column}>
                            <span aria-hidden className="text-[14px] font-bold">
                              {LABELS[column]}
                            </span>
                            {cell(column)}
                          </div>
                        ))}
                      </div>
                    )}
                    {problems.length > 0 && (
                      <div className="flex flex-wrap items-center gap-x-3 text-[14.5px] font-bold text-apc-red-deep">
                        <ul className="min-w-0 flex-1">
                          {problems.map((problem) => (
                            <li key={problem.column} className="flex items-center gap-1.5">
                              <Icon name="error" className="text-[17px]" />
                              {problem.message}
                            </li>
                          ))}
                        </ul>
                        <button type="button" className="min-h-8 underline" aria-label={`Bỏ dòng ${index + 1}`} disabled={disabled} onClick={remove}>
                          Bỏ dòng này
                        </button>
                      </div>
                    )}
                  </td>
                </tr>
              )}
            </tbody>
          )
        })}
      </table>
    </div>
  )
}
