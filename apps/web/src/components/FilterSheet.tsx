import { type ReactNode, useState } from 'react'

import { AdminModal } from './AdminModal'
import { Button } from './Button'
import { Icon } from './Icon'

/** Điện thoại: nút Lọc đứng ngay sau ô tìm, mở tấm trượt chứa các ô chọn của danh sách. `count` là số ô đang lọc. */
export function FilterSheet({ count, onClear, children }: { count: number; onClear: () => void; children: ReactNode }) {
  const [open, setOpen] = useState(false)
  const close = () => setOpen(false)
  return (
    <>
      <button type="button" aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen(true)} className={`filter-button ${count > 0 ? 'bg-apc-blue text-paper' : 'bg-apc-blue-pale text-[#0B4A94]'}`}>
        <Icon name="filter_list" className="text-[20px] max-[359px]:hidden" />
        Lọc
        {count > 0 && (
          <>
            <span className="sr-only">đang bật</span>
            <span className="grid h-6 min-w-6 place-items-center rounded-full bg-paper text-[14px] text-[#0B4A94]">{count}</span>
          </>
        )}
      </button>
      {open && (
        <AdminModal sheet title="Lọc danh sách" onClose={close}>
          {/* role="search": đổi ô lọc không tính là dữ liệu chưa lưu. */}
          <div role="search" className="grid gap-2.5">
            {children}
          </div>
          <div className="mt-4 flex gap-2.5 pb-1 [&>button]:flex-1">
            {count > 0 && (
              <Button
                variant="outline"
                onClick={() => {
                  onClear()
                  close()
                }}
              >
                Xóa lọc
              </Button>
            )}
            <Button variant="blue" onClick={close}>
              Xem danh sách
            </Button>
          </div>
        </AdminModal>
      )}
    </>
  )
}
