import { useId } from 'react'

import { CsvDropZone } from './CsvDropZone'
import { inputClass, labelClass } from './formClass'
import { Icon } from './Icon'

type TableDropProps = {
  /** đang gửi bảng lên để đọc */
  busy: boolean
  /** bảng cần những cột nào, đứng dưới nhãn ô dán */
  hint: string
  onTable: (name: string, text: string) => void
  onError: (message: string) => void
}

/** Chỗ đưa một bảng vào web: thả hoặc chọn tệp CSV UTF-8, hoặc dán thẳng từ Excel. */
export function TableDrop({ busy, hint, onTable, onError }: TableDropProps) {
  const id = useId()

  return (
    <>
      <CsvDropZone busy={busy} onText={onTable} onError={onError} />
      <div className={labelClass}>
        <label htmlFor={id}>Hoặc dán bảng từ Excel</label>
        <span id={`${id}-hint`} className="text-[14.5px] font-normal text-muted">
          {hint}
        </span>
        <textarea
          id={id}
          aria-describedby={`${id}-hint`}
          className={`${inputClass} min-h-28 resize-y`}
          placeholder="Bạn bấm vào đây rồi dán nhé"
          onChange={(event) => {
            // Có từ hai dòng là đã dán cả bảng, đọc luôn không cần bấm thêm.
            if (event.target.value.trim().includes('\n')) onTable('Bảng dán từ Excel', event.target.value)
          }}
        />
      </div>
    </>
  )
}

/** Thẻ tên bảng vừa đọc, kèm nút chọn bảng khác. */
export function TableCard({ name, note, disabled, onChange }: { name: string; note: string; disabled: boolean; onChange: () => void }) {
  return (
    <div className="flex items-center gap-3 rounded-xl bg-apc-blue-pale px-4 py-2.5">
      <Icon name="table_view" className="text-[34px] text-apc-blue" />
      <div className="min-w-0 flex-1 leading-snug">
        <p className="font-extrabold [overflow-wrap:anywhere]">{name}</p>
        <p className="text-[14.5px] text-muted">{note}</p>
      </div>
      <button type="button" className="min-h-11 font-extrabold text-apc-blue underline" onClick={onChange} disabled={disabled}>
        Đổi tệp
      </button>
    </div>
  )
}
