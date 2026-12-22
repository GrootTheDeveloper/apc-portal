import { Button } from '../../../components/Button'
import { pillClass } from '../../../components/buttonClass'
import { FieldError } from '../../../components/FieldError'
import { FileUpload } from '../../../components/FileUpload'
import { type Audience, type AudienceValue, departmentLabel, fileKind, fileSize } from '../../../lib/documents'
import { FileTile } from './FileTile'

export type Uploaded = { id: string; name: string; size: number; type: string }

/** Thả tệp vào; tải xong thì thành một thẻ có nút Đổi tệp. */
export function FileField({ value, onChange, error }: { value: Uploaded | null; onChange: (file: Uploaded | null) => void; error?: string[] | undefined }) {
  // Khung ngoài nhận con trỏ khi thiếu tệp.
  return (
    <div tabIndex={-1} aria-invalid={!!error} className="flex flex-col gap-1.5">
      {value ? (
        <div className="flex items-center gap-3 rounded-xl bg-apc-blue-pale px-3.5 py-3">
          <FileTile plain="" kind={fileKind(value.type || 'file')} />
          <div className="min-w-0 flex-1">
            <p className="font-extrabold [overflow-wrap:anywhere]">{value.name}</p>
            <p className="text-[14.5px] text-muted">{fileSize(value.size)}, đã tải xong</p>
          </div>
          <Button type="button" variant="text" onClick={() => onChange(null)}>
            Đổi tệp
          </Button>
        </div>
      ) : (
        <FileUpload purpose="DOCUMENT" label="Thả tệp vào đây" onUploaded={(id, file) => onChange({ id, name: file.name, size: file.size, type: file.type })} />
      )}
      <FieldError messages={error} />
    </div>
  )
}

const AUDIENCES: { value: Audience; label: string }[] = [
  { value: 'club', label: 'Cả CLB' },
  { value: 'department', label: 'Một ban' },
  { value: 'board', label: 'Chỉ Ban Chủ nhiệm' },
]

/** Ai xem được. Trưởng ban chỉ chọn được ban mình. */
export function AudienceField({
  value,
  onChange,
  board,
  departments,
  hint,
  error,
}: {
  value: AudienceValue
  onChange: (value: AudienceValue) => void
  board: boolean
  departments: readonly { id: string; name: string }[]
  hint?: string
  error?: string[] | undefined
}) {
  const onlyDepartment = departments.length === 1 ? departments[0]!.id : ''
  return (
    <fieldset tabIndex={-1} aria-invalid={!!error} className="flex flex-col gap-2">
      <legend className="mb-2 font-extrabold">Ai xem được</legend>
      <div className="flex flex-wrap gap-2">
        {AUDIENCES.filter((option) => board || option.value === 'department').map((option) => (
          <button
            key={option.value}
            type="button"
            aria-pressed={value.audience === option.value}
            className={pillClass(value.audience === option.value)}
            onClick={() => onChange({ audience: option.value, departmentId: value.departmentId || onlyDepartment })}
          >
            {option.label}
          </button>
        ))}
      </div>
      {value.audience === 'department' ? (
        <div role="group" aria-label="Ban nào" className="flex flex-wrap gap-2 border-l-4 border-apc-blue-pale pl-3">
          {departments.map((department) => (
            <button
              key={department.id}
              type="button"
              aria-pressed={value.departmentId === department.id}
              className={pillClass(value.departmentId === department.id)}
              onClick={() => onChange({ audience: 'department', departmentId: department.id })}
            >
              {departmentLabel(department.name)}
            </button>
          ))}
        </div>
      ) : (
        hint && board && <p className="text-[14.5px] text-muted">{hint}</p>
      )}
      <FieldError messages={error} />
    </fieldset>
  )
}
