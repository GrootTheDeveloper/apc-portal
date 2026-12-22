import { useId, useState } from 'react'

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
  const [over, setOver] = useState(false)

  async function readFile(file: File | undefined) {
    if (!file) return
    if (/\.xlsx?$/i.test(file.name)) return onError('Tụi mình chưa đọc được tệp Excel gốc. Bạn lưu lại với kiểu CSV UTF-8, hoặc chép bảng rồi dán vào ô bên dưới nhé.')
    if (file.size > 1_000_000) return onError('Tệp này lớn quá. Bạn chia ra nhập vài lần giúp nhé.')
    let text: string
    try {
      text = new TextDecoder('utf-8', { fatal: true }).decode(await file.arrayBuffer())
    } catch {
      return onError('Tệp này chưa ở dạng UTF-8 nên chữ có dấu bị sai. Bạn lưu lại với kiểu CSV UTF-8 giúp nhé.')
    }
    onTable(file.name, text)
  }

  return (
    <>
      <label
        className={`drop-zone relative cursor-pointer ${over ? 'drop-zone-over' : ''}`}
        onDragOver={(event) => {
          event.preventDefault()
          setOver(true)
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(event) => {
          event.preventDefault()
          setOver(false)
          void readFile(event.dataTransfer.files[0])
        }}
      >
        <Icon name="table_view" className="text-[34px] text-apc-blue" />
        <span className="font-extrabold">{busy ? 'Tụi mình đang đọc danh sách…' : 'Kéo tệp CSV vào đây'}</span>
        <span className="text-[14.5px] text-muted">hoặc bấm để chọn tệp</span>
        <input
          type="file"
          accept=".csv,text/csv"
          aria-label="Chọn tệp CSV"
          className="sr-only"
          onChange={(event) => {
            const file = event.target.files?.[0]
            // Xóa để chọn lại đúng tệp vừa sửa vẫn nhận.
            event.target.value = ''
            void readFile(file)
          }}
        />
      </label>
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
