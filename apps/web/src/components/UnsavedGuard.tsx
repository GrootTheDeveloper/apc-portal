import { useEffect, useRef, useState } from 'react'
import { useBlocker } from 'react-router-dom'

import { anyUnsaved, draftSaver, leaveText, type LeaveText, type SaveDraft } from '../hooks/useUnsaved'
import { ConfirmDialog } from './ConfirmDialog'

type LeaveDialogProps = { open: boolean; onLeave: () => void; onStay: () => void; onSaveDraft?: SaveDraft | undefined; ask?: LeaveText | undefined }

/** Hộp hỏi trước khi bỏ phần đang nhập dở (STATE-08). Có `onSaveDraft` thì lưu nháp là nút chính, lưu xong mới rời đi. */
export function LeaveDialog({ open, onLeave, onStay, onSaveDraft, ask }: LeaveDialogProps) {
  const left = useRef(false)
  const leave = () => {
    left.current = true
    onLeave()
  }
  return (
    <ConfirmDialog
      open={open}
      title={ask?.title ?? (onSaveDraft ? 'Bạn chưa lưu bài này' : 'Bạn chưa lưu phần này')}
      description={ask?.text ?? (onSaveDraft ? 'Bạn lưu nháp lại để lần sau viết tiếp nhé.' : 'Nếu bạn rời đi bây giờ, những gì vừa nhập sẽ mất.')}
      confirmLabel={onSaveDraft ? 'Lưu nháp' : (ask?.leave ?? 'Bỏ đi')}
      cancelLabel={ask?.stay ?? 'Viết tiếp'}
      danger={!onSaveDraft}
      other={onSaveDraft && { label: 'Bỏ đi', onClick: leave }}
      reason="none"
      onConfirm={async () => {
        await onSaveDraft?.()
        leave()
      }}
      onClose={() => {
        if (!left.current) onStay()
        left.current = false
      }}
    />
  )
}

/** Đặt một lần ở RootLayout: nút Lùi, bấm link, đóng tab khi còn dữ liệu chưa lưu (useUnsaved, AdminModal) đều hỏi lại. */
export function UnsavedGuard() {
  // Số thứ tự của lần hỏi đang mở, 0 là không hỏi. Tự giữ thay vì đọc `blocker.state`: router cập nhật nó chậm một nhịp,
  // nên chọn ở lại rồi bấm Lùi ngay thì hộp hỏi không mở lại.
  const [asking, setAsking] = useState(0)
  const count = useRef(0)
  const [saveDraft, setSaveDraft] = useState<SaveDraft>()
  const [ask, setAsk] = useState<LeaveText>()
  const blocker = useBlocker(({ currentLocation, nextLocation }) => {
    // Đổi bộ lọc, đổi tab trên cùng đường dẫn không bỏ mất form nên không hỏi, trừ khi đang mở hộp: nút Lùi sẽ đóng hộp đó.
    const samePage = currentLocation.pathname === nextLocation.pathname && !document.querySelector('.admin-modal[open]')
    if (samePage || !anyUnsaved()) return false
    count.current += 1
    setSaveDraft(() => draftSaver())
    setAsk(leaveText())
    setAsking(count.current)
    return true
  })
  useEffect(() => {
    const handler = (event: BeforeUnloadEvent) => {
      if (anyUnsaved()) event.preventDefault()
    }
    window.addEventListener('beforeunload', handler)
    return () => window.removeEventListener('beforeunload', handler)
  }, [])
  return (
    <LeaveDialog
      key={asking}
      open={asking > 0}
      onSaveDraft={saveDraft}
      ask={ask}
      onLeave={() => {
        setAsking(0)
        blocker.proceed?.()
      }}
      onStay={() => {
        setAsking(0)
        blocker.reset?.()
      }}
    />
  )
}
