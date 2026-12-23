import { type ReactNode, useState } from 'react'

import { readCsvFile } from '../lib/csvFile'
import { Icon } from './Icon'

type CsvDropZoneProps = {
  busy: boolean
  icon?: string
  onText: (name: string, text: string) => void
  onError: (message: string) => void
  /** link tải tệp mẫu đặt trong khung */
  children?: ReactNode
}

/** Khung thả hoặc chọn một tệp CSV, trả nội dung chữ của tệp. */
export function CsvDropZone({ busy, icon = 'table_view', onText, onError, children }: CsvDropZoneProps) {
  const [over, setOver] = useState(false)

  async function read(file: File | undefined) {
    if (!file || busy) return
    try {
      onText(file.name, await readCsvFile(file))
    } catch (caught) {
      onError((caught as Error).message)
    }
  }

  return (
    <div
      className={`drop-zone relative ${over ? 'drop-zone-over' : ''}`}
      onDragOver={(event) => {
        event.preventDefault()
        setOver(true)
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(event) => {
        event.preventDefault()
        setOver(false)
        void read(event.dataTransfer.files[0])
      }}
    >
      <label className="grid cursor-pointer justify-items-center gap-1 after:absolute after:inset-0">
        <Icon name={icon} className="text-[34px] text-apc-blue" />
        <span className="font-extrabold">{busy ? 'Tụi mình đang đọc tệp…' : 'Kéo tệp CSV vào đây'}</span>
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
            void read(file)
          }}
        />
      </label>
      {children && <div className="relative z-10">{children}</div>}
    </div>
  )
}
