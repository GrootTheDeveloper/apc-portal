import { useState } from 'react'

import { ConfirmDialog } from '../../../components/ConfirmDialog'
import { useToast } from '../../../hooks/useToast'
import { api } from '../../../lib/api'
import { CancelDialog, NoticeDialog, PostponeDialog, RescheduleDialog } from './ChangeDialogs'
import { EditDialog, PublishConfirm, PublishedDialog, RestoreConfirm } from './EventDialogs'
import { RepeatDialog } from './RepeatDialog'
import type { AdminEvent } from './types'

export type EventDialog = 'reschedule' | 'postpone' | 'cancel' | 'notice' | 'repeat' | 'edit' | 'publish' | 'published' | 'restore' | 'archive'

/**
 * Các hộp thoại của một buổi, dùng chung cho mọi tab: `open('reschedule')` mở hộp, `dialogs` đặt ở cuối trang. Đổi giờ, hoãn, hủy
 * xong mà có người đã giữ chỗ thì tự mở tiếp hộp báo cho mọi người. `onChanged` để trang đọc lại dữ liệu.
 */
export function useEventDialogs(event: AdminEvent, onChanged: () => void) {
  const toast = useToast()
  const [dialog, setDialog] = useState<EventDialog | null>(null)
  /** bản vừa lưu, mới hơn bản trang đang có trong lúc chờ tải lại */
  const [latest, setLatest] = useState(event)
  const close = () => setDialog(null)

  function changed(updated: AdminEvent, notice: string) {
    onChanged()
    setLatest(updated)
    if (updated.noticeAt !== event.noticeAt && updated.registeredCount > 0) return setDialog('notice')
    close()
    toast(notice)
  }

  const dialogs = (
    <>
      {dialog === 'reschedule' && <RescheduleDialog event={event} onClose={close} onDone={(updated) => changed(updated, 'Đã lưu thay đổi')} />}
      {dialog === 'postpone' && <PostponeDialog event={event} onClose={close} onDone={(updated) => changed(updated, 'Đã hoãn buổi này')} />}
      {dialog === 'cancel' && <CancelDialog event={event} onClose={close} onDone={(updated) => changed(updated, 'Đã hủy buổi này')} />}
      {dialog === 'edit' && <EditDialog event={event} onClose={close} onDone={(updated) => changed(updated, 'Đã lưu thay đổi')} />}
      {dialog === 'notice' && <NoticeDialog event={latest} onClose={() => (onChanged(), close())} />}
      {dialog === 'repeat' && <RepeatDialog event={event} onClose={close} onDone={() => (onChanged(), close())} />}
      {dialog === 'published' && <PublishedDialog event={latest} onClose={close} />}
      <PublishConfirm
        event={event}
        open={dialog === 'publish'}
        onClose={close}
        onReload={onChanged}
        onDone={(updated) => {
          onChanged()
          setLatest(updated)
          // Hộp hỏi tự đóng sau khi xong, nên mở hộp kế ở nhịp sau.
          setTimeout(() => setDialog('published'))
        }}
      />
      <RestoreConfirm event={dialog === 'restore' ? event : null} onClose={close} onDone={onChanged} />
      <ConfirmDialog
        open={dialog === 'archive'}
        title={`Lưu trữ ${event.title}?`}
        description="Buổi này sẽ rời khỏi trang sự kiện của CLB. Danh sách giữ chỗ và điểm danh vẫn được giữ nguyên."
        confirmLabel="Lưu trữ"
        reason="none"
        onConfirm={async () => {
          await api(`/admin/events/${event.id}/archive`, { method: 'POST' })
          onChanged()
          toast('Đã lưu trữ buổi này')
        }}
        onClose={close}
        onReload={onChanged}
      />
    </>
  )
  return {
    open: (name: EventDialog) => {
      setLatest(event)
      setDialog(name)
    },
    dialogs,
  }
}
