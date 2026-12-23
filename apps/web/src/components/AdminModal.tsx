import { createContext, type FormEvent, type MouseEvent, type ReactNode, useContext, useEffect, useLayoutEffect, useRef, useState } from 'react'

import { useSheetDrag } from '../hooks/useSheetDrag'
import { anyUnsaved, draftSaver, leaveText, UnsavedContext, type LeaveText, type SaveDraft, type UnsavedScope, useUnsavedCheck } from '../hooks/useUnsaved'
import { writeCount } from '../lib/api'
import { Button } from './Button'
import type { ButtonVariant } from './buttonClass'
import { LeaveDialog } from './UnsavedGuard'

type AdminModalProps = { title: string; onClose: () => void; children: ReactNode; narrow?: boolean; /** hộp nhỏ cho một việc ngắn: hỏi lại, đổi vài ô */ small?: boolean; /** hộp nhỏ, trên điện thoại trượt lên từ đáy thay vì phủ kín màn */ sheet?: boolean }

type Head = { title: string; note?: string | undefined }

const CloseContext = createContext<() => void>(() => {})
const HeadContext = createContext<(head: Head | null) => void>(() => {})

/** Đổi tên hộp theo bản ghi hay bước đang mở, vd tên ứng viên, "Đã thêm 5 bạn"; `note` là một dòng ghi chú dưới tên. */
export function ModalTitle({ children, note }: { children: string; note?: string }) {
  const setHead = useContext(HeadContext)
  useLayoutEffect(() => {
    setHead({ title: children, note })
    return () => setHead(null)
  }, [children, note, setHead])
  return null
}

/** Nút Quay lại, Đóng đặt trong form của modal: đi cùng đường với ×, nên cũng hỏi khi còn dữ liệu chưa lưu. */
export function ModalCloseButton({ disabled = false, variant = 'outline', className = '', children }: { disabled?: boolean; variant?: ButtonVariant; className?: string; children: ReactNode }) {
  return (
    <Button type="button" variant={variant} className={className} disabled={disabled} onClick={useContext(CloseContext)}>
      {children}
    </Button>
  )
}

/**
 * Modal rộng của khu quản trị: chi tiết, tạo, sửa đều mở ở đây, danh sách vẫn nằm phía sau. Đóng bằng ×, Esc, bấm ra
 * ngoài hoặc `ModalCloseButton`. Đã nhập dở mà chưa lưu thì mọi cách đóng đều hỏi lại (STATE-08), kể cả link và nút Lùi
 * (UnsavedGuard); lưu thành công (API ghi dữ liệu) thì thôi hỏi. Là form thì con trỏ vào sẵn ô đầu tiên.
 */
export function AdminModal({ title, onClose, children, narrow = false, small = false, sheet = false }: AdminModalProps) {
  const ref = useRef<HTMLDialogElement>(null)
  const closeButton = useRef<HTMLButtonElement>(null)
  /** form vừa gõ và số lần ghi lúc đó: có lần ghi mới (đã lưu) hoặc form đã biến mất thì không còn gì để mất */
  const edited = useRef<{ form: Element; at: number } | null>(null)
  const discarded = useRef(false)
  const [scope] = useState<UnsavedScope>(() => new Set())
  const [asking, setAsking] = useState(false)
  const [saveDraft, setSaveDraft] = useState<SaveDraft>()
  const [ask, setAsk] = useState<LeaveText>()
  const [head, setHead] = useState<Head | null>(null)
  const name = head?.title ?? title

  const isUnsaved = () => !discarded.current && ((!!edited.current?.form.isConnected && edited.current.at === writeCount()) || anyUnsaved(scope))
  useUnsavedCheck(useContext(UnsavedContext), isUnsaved, () => draftSaver(scope), () => leaveText(scope))

  // useLayoutEffect: lúc dọn, hộp còn trên trang nên trình duyệt trả được con trỏ về chỗ đã mở modal.
  useLayoutEffect(() => {
    const dialog = ref.current
    if (!dialog) return
    dialog.showModal()
    // Trang nền không cuộn khi modal đang mở.
    const { overflow } = document.documentElement.style
    document.documentElement.style.overflow = 'hidden'
    return () => {
      document.documentElement.style.overflow = overflow
      dialog.close()
    }
  }, [])

  // Nội dung tải sau nên chờ form hiện ra rồi mới đưa con trỏ vào; người dùng đã bấm chỗ khác thì thôi. Trang xem chi tiết
  // (tên nằm ở h1.admin-title, DESIGN.md) thì để con trỏ ở nút Đóng.
  useEffect(() => {
    const dialog = ref.current
    if (!dialog) return
    const observer = new MutationObserver(focusFirstField)
    function focusFirstField() {
      const active = document.activeElement
      if (active !== closeButton.current && active !== dialog && active !== document.body) return observer.disconnect()
      if (dialog!.querySelector('h1.admin-title')) return
      const fields = dialog!.querySelectorAll<HTMLElement>(
        'form:not([role="search"]) :is(input:not([type="file"], [type="radio"], [type="checkbox"]), select, textarea):enabled',
      )
      const first = [...fields].find((field) => field.closest('dialog') === dialog && field.getClientRects().length > 0)
      if (!first) return
      observer.disconnect()
      first.focus()
    }
    observer.observe(dialog, { childList: true, subtree: true })
    focusFirstField()
    return () => observer.disconnect()
  }, [])

  function requestClose() {
    if (!isUnsaved()) return onClose()
    setSaveDraft(() => draftSaver(scope))
    setAsk(leaveText(scope))
    setAsking(true)
  }

  // Tự bắt Esc: để mặc định thì lần bấm Esc thứ hai trình duyệt đóng thẳng hộp mà không cho hỏi.
  const requestCloseRef = useRef(requestClose)
  useEffect(() => {
    requestCloseRef.current = requestClose
  })
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.key !== 'Escape' || event.defaultPrevented || event.isComposing) return
      // Chỉ hộp trên cùng nhận Esc.
      if ([...document.querySelectorAll('dialog[open]')].at(-1) !== ref.current) return
      event.preventDefault()
      requestCloseRef.current()
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [])

  const drag = useSheetDrag(requestClose)

  function handleInput(event: FormEvent<HTMLDialogElement>) {
    const target = event.target as HTMLElement
    // Ô tìm, bộ lọc, tin để chép không phải dữ liệu cần lưu; ô của hộp chồng bên trên do hộp đó tự lo.
    if (target.closest('[role="search"], .admin-toolbar, .copy-message') || target.closest('dialog') !== ref.current) return
    edited.current = { form: target.closest('form') ?? target, at: writeCount() }
    discarded.current = false
  }

  return (
    <dialog
      ref={ref}
      aria-label={name}
      className={`admin-modal ${sheet ? 'admin-modal-small admin-modal-sheet' : small ? 'admin-modal-small' : narrow ? 'admin-modal-narrow' : ''}`}
      onInput={handleInput}
      onCancel={(event) => {
        if (event.target !== ref.current) return
        event.preventDefault()
        requestClose()
      }}
      onClose={(event) => {
        // Trình duyệt tự đóng hộp (vd cử chỉ Lùi trên Android): mở lại rồi đi đúng đường đóng, không để trang nền bị khóa cuộn.
        if (event.target !== ref.current || ref.current.open || !ref.current.isConnected) return
        ref.current.showModal()
        requestClose()
      }}
      onMouseDown={(event: MouseEvent<HTMLDialogElement>) => {
        if (event.target === ref.current) requestClose()
      }}
    >
      <div className="admin-modal-frame">
        <header {...(sheet ? drag : {})} className="flex items-center justify-between gap-3 border-b border-[#d5dde8] py-2.5 pl-4 pr-2.5">
          <div className="min-w-0">
            <p className="font-display text-[22px] font-bold leading-tight">{name}</p>
            {head?.note && <p className="text-[15px] text-muted">{head.note}</p>}
          </div>
          <button ref={closeButton} type="button" onClick={requestClose} aria-label="Đóng" className="grid h-11 w-11 shrink-0 place-items-center rounded-[9px] bg-soft text-ink hover:bg-apc-blue-pale">
            <span aria-hidden className="material-symbols-outlined">close</span>
          </button>
        </header>
        <div className="admin-modal-body">
          <UnsavedContext.Provider value={scope}>
            <CloseContext.Provider value={requestClose}>
              <HeadContext.Provider value={setHead}>{children}</HeadContext.Provider>
            </CloseContext.Provider>
          </UnsavedContext.Provider>
        </div>
      </div>
      <LeaveDialog
        open={asking}
        onSaveDraft={saveDraft}
        ask={ask}
        onLeave={() => {
          discarded.current = true
          setAsking(false)
          onClose()
        }}
        onStay={() => setAsking(false)}
      />
    </dialog>
  )
}
