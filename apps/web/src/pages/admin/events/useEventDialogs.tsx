import { useState } from 'react'

import { ConfirmDialog } from '../../../components/ConfirmDialog'
import { useToast } from '../../../hooks/useToast'
import { api } from '../../../lib/api'
import { ArchiveNote, CancelDialog, NoticeDialog, PostponeDialog, RescheduleDialog } from './ChangeDialogs'
import { needsNoSeat } from './eventForm'
import { EditDialog, PublishConfirm, PublishedDialog, RestoreConfirm } from './EventDialogs'
import { RepeatDialog } from './RepeatDialog'
import type { AdminEvent } from './types'

export type EventDialog = 'reschedule' | 'postpone' | 'cancel' | 'notice' | 'repeat' | 'edit' | 'publish' | 'published' | 'restore' | 'archive'

/**
 * Các hộp thoại của một buổi, dùng chung cho mọi tab: `open('reschedule')` mở hộp, `dialogs` đặt ở cuối trang. Đổi giờ, hoãn, hủy
 * xong mà có người đã giữ chỗ, hoặc buổi khỏi giữ chỗ, thì tự mở tiếp hộp báo cho mọi người. `onChanged` để trang đọc lại dữ liệu.
 * Trả về `event` mới nhất: vừa lưu xong là trang hiện ngay bản API trả, lần sửa kế tiếp cũng gửi đúng `updatedAt` mới.
 */
export function useEventDialogs<T extends AdminEvent>(loaded: T, onChanged: () => void) {
  const toast = useToast()
  const [dialog, setDialog] = useState<EventDialog | null>(null)
  const [latest, setLatest] = useState<AdminEvent>(loaded)
  const event: T = latest.updatedAt > loaded.updatedAt ? { ...loaded, ...latest } : loaded
  const close = () => setDialog(null)

  function saved(updated: AdminEvent) {
    setLatest(updated)
    onChanged()
  }
  function changed(updated: AdminEvent, notice: string) {
    saved(updated)
    if (updated.noticeAt !== event.noticeAt && (updated.registeredCount > 0 || needsNoSeat(updated))) return setDialog('notice')
    close()
    toast(notice)
  }
  const reloadAndClose = () => (onChanged(), close())

  const dialogs = (
    <>
      {dialog === 'reschedule' && <RescheduleDialog event={event} onClose={close} onReload={onChanged} onDone={(updated) => changed(updated, 'Đã lưu thay đổi')} />}
      {dialog === 'postpone' && <PostponeDialog event={event} onClose={close} onReload={reloadAndClose} onDone={(updated) => changed(updated, 'Đã hoãn buổi này')} />}
      {dialog === 'cancel' && <CancelDialog event={event} onClose={close} onReload={reloadAndClose} onDone={(updated) => changed(updated, 'Đã hủy buổi này')} />}
      {dialog === 'edit' && <EditDialog event={event} onClose={close} onDone={(updated) => changed(updated, 'Đã lưu thay đổi')} />}
      {dialog === 'notice' && <NoticeDialog event={event} onReload={onChanged} onClose={reloadAndClose} />}
      {dialog === 'repeat' && <RepeatDialog event={event} onClose={close} onDone={reloadAndClose} />}
      {dialog === 'published' && <PublishedDialog event={event} onClose={close} />}
      <PublishConfirm
        event={event}
        open={dialog === 'publish'}
        onClose={close}
        onReload={onChanged}
        onDone={(updated) => {
          saved(updated)
          // Hộp hỏi tự đóng sau khi xong, nên mở hộp kế ở nhịp sau.
          setTimeout(() => setDialog('published'))
        }}
      />
      <RestoreConfirm event={dialog === 'restore' ? event : null} onClose={close} onDone={onChanged} />
      <ConfirmDialog
        open={dialog === 'archive'}
        title={`Lưu trữ ${event.title}?`}
        description={<ArchiveNote event={event} />}
        confirmLabel="Lưu trữ"
        reason="none"
        onConfirm={async () => {
          saved(await api<AdminEvent>(`/admin/events/${event.id}/archive`, { method: 'POST' }))
          toast('Đã lưu trữ buổi này')
        }}
        onClose={close}
        onReload={onChanged}
      />
    </>
  )
  return { event, saved, open: setDialog as (name: EventDialog) => void, dialogs }
}
