import { useState } from 'react'

import { AdminModal } from '../../../components/AdminModal'
import { Button } from '../../../components/Button'
import { buttonClass } from '../../../components/buttonClass'
import { ConfirmDialog } from '../../../components/ConfirmDialog'
import { CopyMessage } from '../../../components/CopyMessage'
import { Icon } from '../../../components/Icon'
import { useAuth } from '../../../hooks/useAuth'
import { useToast } from '../../../hooks/useToast'
import { api } from '../../../lib/api'
import { hasRole } from '../../../lib/auth'
import { affectsRegisteredUsers, changesSchedule, type EventFormValues, isPast, needsNoSeat, toEventForm, toEventPayload } from './eventForm'
import { EventForm } from './EventMainForm'
import { inviteText } from './eventText'
import type { AdminEvent, EventAudience } from './types'
import { useFormConfirm } from './useFormConfirm'

const SEEN_BY = {
  PUBLIC: 'Buổi này sẽ hiện ở Lịch và trang chủ, ai cũng giữ chỗ được.',
  CLUB: 'Cả CLB sẽ thấy buổi này trong khu thành viên.',
  DEPARTMENT: 'Các bạn trong ban sẽ thấy buổi này trong khu thành viên.',
}

/** Buổi mở cho sinh viên cần tờ trình. Chưa được duyệt thì nhắc một câu ngay trong hộp hỏi, vẫn công bố được. */
export function ProposalNote({ event: { audience, proposalStatus } }: { event: { audience: EventAudience; proposalStatus?: AdminEvent['proposalStatus'] } }) {
  if (audience !== 'PUBLIC' || proposalStatus === 'APPROVED') return null
  return (
    <p className="mt-2 flex items-center gap-2.5 rounded-xl bg-apc-gold-pale px-3.5 py-2.5 font-bold">
      <Icon name="description" className="text-[22px] text-[#8A5B00]" />
      Tờ trình của buổi này chưa được trường duyệt. Bạn vẫn muốn công bố chứ?
    </p>
  )
}

export const PastNote = ({ startAt }: { startAt: string }) =>
  isPast(startAt) && <p className="mt-2 font-bold text-apc-red-deep">Giờ bắt đầu của buổi này đã qua. Bạn xem lại ngày trước khi công bố nhé.</p>

export function PublishConfirm({ event, open, onClose, onDone, onReload }: { event: AdminEvent; open: boolean; onClose: () => void; onDone: (event: AdminEvent) => void; onReload: () => void }) {
  return (
    <ConfirmDialog
      open={open}
      title={`Công bố ${event.title}?`}
      description={
        <>
          <p>{SEEN_BY[event.audience]}</p>
          <ProposalNote event={event} />
          <PastNote startAt={event.startAt} />
          {event.registeredCount > 0 && <p className="mt-2">Có {event.registeredCount} bạn đã giữ chỗ từ trước. Tụi mình không tự báo lại, bạn nhắn mọi người giúp nhé.</p>}
        </>
      }
      confirmLabel="Công bố"
      cancelLabel="Quay lại"
      reason="none"
      onConfirm={async () => onDone(await api<AdminEvent>(`/admin/events/${event.id}/publish`, { body: { updatedAt: event.updatedAt } }))}
      onClose={onClose}
      onReload={onReload}
    />
  )
}

type Restorable = Pick<AdminEvent, 'id' | 'title' | 'registeredCount'>

/** Hỏi lại trước khi khôi phục buổi đã hủy: về bản nháp và không tự báo ai. */
export function RestoreConfirm({ event, onClose, onDone }: { event: Restorable | null; onClose: () => void; onDone: () => void }) {
  const toast = useToast()
  return (
    <ConfirmDialog
      open={event !== null}
      title={`Khôi phục ${event?.title ?? 'buổi này'}?`}
      description={
        <>
          <p>Buổi này sẽ về lại Bản nháp để bạn xem lại ngày giờ, rồi công bố khi sẵn sàng.</p>
          {!!event?.registeredCount && (
            <p className="mt-2">
              <b>{event.registeredCount} bạn đã giữ chỗ</b> vẫn còn chỗ, nhưng tụi mình không tự báo lại. Bạn nhắn mọi người sau khi công bố nhé.
            </p>
          )}
        </>
      }
      confirmLabel="Khôi phục"
      reason="none"
      onConfirm={async () => {
        await api(`/admin/events/${event!.id}/restore`, { method: 'POST' })
        toast('Đã đưa buổi này về Bản nháp')
        onDone()
      }}
      onClose={onClose}
      onReload={onDone}
    />
  )
}

/** Vừa công bố xong: nhắc nhắn cho mọi người, kèm tin soạn sẵn. */
export function PublishedDialog({ event, onClose }: { event: AdminEvent; onClose: () => void }) {
  const path = event.audience === 'PUBLIC' ? `/events/${event.slug}` : `/portal/events/${event.id}`
  return (
    <AdminModal small title="Sự kiện đã lên lịch" onClose={onClose}>
      <div className="grid gap-4 px-1 pb-4 sm:px-2">
        <div className="flex items-center gap-3.5">
          <img src="/assets/mascot/lua_loa.webp" alt="" width={114} height={112} className="h-[96px] w-auto shrink-0 sm:h-[112px]" />
          <p className="text-[17px]">
            {event.title} đã hiện {event.audience === 'PUBLIC' ? 'ở Lịch và trang chủ' : 'trong khu thành viên'}. Bạn nhắn cho mọi người biết nhé.
          </p>
        </div>
        <CopyMessage label="Tin nhắn cho nhóm Zalo" text={inviteText(event, window.location.origin + path, !needsNoSeat(event))} />
      </div>
      <div className="admin-actions">
        <a href={path} target="_blank" rel="noreferrer" className={buttonClass('text')}>
          <Icon name="open_in_new" className="text-[20px]" />
          Xem trang sự kiện
          <span className="sr-only"> (mở tab mới)</span>
        </a>
        <Button type="button" variant="outline" onClick={onClose}>
          Đã xong
        </Button>
      </div>
    </AdminModal>
  )
}

export function EditDialog({ event: opened, onClose, onDone }: { event: AdminEvent; onClose: () => void; onDone: (event: AdminEvent) => void }) {
  const { user } = useAuth()
  const isBoard = hasRole(user, 'BOARD')
  /** bản đang sửa; người khác vừa lưu thì đọc lại rồi sửa tiếp trên bản mới */
  const [event, setEvent] = useState(opened)

  const save = async (values: EventFormValues) => onDone(await api<AdminEvent>(`/admin/events/${event.id}`, { method: 'PATCH', body: { ...toEventPayload(values, { lockAudience: !isBoard }), updatedAt: event.updatedAt } }))
  const { asking, ask, dialog } = useFormConfirm(save)
  // Chỉ buổi đang công bố mà đổi lịch mới có thư báo.
  const quiet = asking && !(event.status === 'PUBLISHED' && changesSchedule(asking))
  const reload = async () => setEvent(await api<AdminEvent>(`/admin/events/${event.id}`))

  return (
    <AdminModal narrow title="Sửa đầy đủ" onClose={onClose}>
      <EventForm
        key={event.updatedAt}
        initial={toEventForm(event)}
        lockAudience={!isBoard}
        registeredCount={event.registeredCount}
        leave
        onReload={reload}
        actions={() => [
          {
            key: 'save',
            label: 'Lưu',
            variant: 'primary',
            run: async (values) => (event.registeredCount > 0 && affectsRegisteredUsers(values) ? ask(values) : save(values)),
          },
        ]}
      />
      <ConfirmDialog
        {...dialog}
        title={quiet ? 'Lưu thay đổi này?' : `Báo thay đổi này cho ${event.registeredCount} bạn?`}
        description={
          event.audience === 'PUBLIC' && asking && asking.audience !== 'PUBLIC' ? (
            <p>
              Buổi này sẽ rời khỏi trang sự kiện công khai. Nếu đã kết nối hộp thư, <b>{event.registeredCount} bạn đã giữ chỗ</b> sẽ nhận email báo hủy.
            </p>
          ) : quiet ? (
            <p>
              <b>{event.registeredCount} bạn đã giữ chỗ</b> vẫn còn chỗ như cũ, và tụi mình không gửi thư báo.
            </p>
          ) : (
            <p>
              <b>{event.registeredCount} bạn đã giữ chỗ</b> sẽ thấy lịch mới trên vé. Nếu đã kết nối hộp thư, web cũng gửi email báo mọi người ngay khi bạn lưu.
            </p>
          )
        }
        confirmLabel="Lưu thay đổi"
      />
    </AdminModal>
  )
}
