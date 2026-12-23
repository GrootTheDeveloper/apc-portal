import type { ReactNode } from 'react'

import { Button } from './Button'

/** Thanh việc cho các dòng đang đánh dấu (`useSelection`), dính đáy cửa sổ. Đặt sau bảng, chỉ vẽ khi có dòng được chọn. */
export function SelectBar({ label, onClear, children }: { label: string; onClear: () => void; children: ReactNode }) {
  return (
    <section aria-label="Việc với các dòng đang chọn" className="select-bar">
      <p role="status">{label}</p>
      {children}
      <Button type="button" variant="outline" onClick={onClear}>
        Bỏ chọn
      </Button>
    </section>
  )
}
