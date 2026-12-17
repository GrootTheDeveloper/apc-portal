import { type FormEvent, type MouseEvent, type ReactNode, useEffect, useRef } from 'react'

import { writeCount } from '../lib/api'

type AdminModalProps = { title: string; onClose: () => void; children: ReactNode; narrow?: boolean }

/**
 * Modal rộng của khu quản trị: chi tiết, tạo, sửa đều mở ở đây, danh sách vẫn nằm phía sau. Đóng bằng ×, Esc hoặc bấm ra
 * ngoài. Đã nhập dở mà chưa lưu thì hỏi lại trước khi đóng (STATE-08); lưu thành công (API ghi dữ liệu) thì thôi hỏi.
 */
export function AdminModal({ title, onClose, children, narrow = false }: AdminModalProps) {
  const ref = useRef<HTMLDialogElement>(null)
  const editedAt = useRef<number | null>(null)

  useEffect(() => {
    const dialog = ref.current
    if (!dialog) return
    if (!dialog.open) dialog.showModal()
    // Trang nền không cuộn khi modal đang mở.
    const { overflow } = document.documentElement.style
    document.documentElement.style.overflow = 'hidden'
    return () => {
      document.documentElement.style.overflow = overflow
      dialog.close()
    }
  }, [])

  function requestClose() {
    const unsaved = editedAt.current !== null && editedAt.current === writeCount()
    if (unsaved && !window.confirm('Thay đổi chưa lưu sẽ mất. Đóng?')) return
    onClose()
  }

  function handleInput(event: FormEvent<HTMLDialogElement>) {
    // Ô tìm, bộ lọc không phải dữ liệu cần lưu.
    if ((event.target as HTMLElement).closest('[role="search"], .admin-toolbar')) return
    editedAt.current = writeCount()
  }

  return (
    <dialog
      ref={ref}
      aria-label={title}
      className={`admin-modal ${narrow ? 'admin-modal-narrow' : ''}`}
      onInput={handleInput}
      onCancel={(event) => {
        if (event.target !== ref.current) return
        event.preventDefault()
        requestClose()
      }}
      onMouseDown={(event: MouseEvent<HTMLDialogElement>) => {
        if (event.target === ref.current) requestClose()
      }}
    >
      <div className="flex max-h-[calc(100dvh-24px)] flex-col">
        <header className="flex items-center justify-between gap-3 border-b border-[#d5dde8] py-2 pl-4 pr-2">
          <p className="min-w-0 truncate text-[18px] font-bold">{title}</p>
          <button type="button" onClick={requestClose} aria-label="Đóng" className="grid h-9 w-9 shrink-0 place-items-center rounded-md text-muted hover:bg-soft hover:text-ink">
            <span aria-hidden className="material-symbols-outlined">close</span>
          </button>
        </header>
        <div className="min-h-0 overflow-y-auto p-3">{children}</div>
      </div>
    </dialog>
  )
}
