import { useState } from 'react'

import { Button } from '../../../components/Button'
import { Icon } from '../../../components/Icon'
import { type RecordAction, RecordHead } from '../../../components/Record'
import { PageTitle } from '../../../components/Seo'
import { useApi } from '../../../hooks/useApi'
import { useAuth } from '../../../hooks/useAuth'
import { useToast } from '../../../hooks/useToast'
import { api, ApiError } from '../../../lib/api'
import { eventIcon } from '../../../lib/eventVisual'
import { formatDayMonth } from '../../../lib/format'
import { canDecide, momentLabel, restoreDaysLeft, sublineText } from './eventText'
import { type AdminEvent, CONTEST_TYPE } from './types'
import { type EventDialog, useEventDialogs } from './useEventDialogs'

type HeaderProps = { event: AdminEvent; open: (dialog: EventDialog) => void; onSaved: (event: AdminEvent) => void; /** thay nhãn thời điểm, vd "Chưa có điểm" */ moment?: string | undefined }

/** Đầu trang của một buổi, giống nhau ở mọi tab: hình theo loại, tên, ngày giờ, còn bao lâu và nút Thao tác. */
export function EventHeader({ event, open, onSaved, moment: ownMoment }: HeaderProps) {
  const { user } = useAuth()
  const icon = eventIcon(event.eventType)
  const moment = ownMoment ? { text: ownMoment, tone: 'blue' } : momentLabel(event)
  // Vàng chỉ dành cho buổi còn vướng: bản nháp, chờ duyệt, đang hoãn.
  const stuck = event.status === 'DRAFT' || event.postponedAt !== null
  const momentColor = moment.tone === 'red' ? 'text-apc-red-deep' : moment.tone === 'gold' && stuck ? 'text-[#6B4700]' : 'text-apc-blue-deep'
  const editable = event.status === 'DRAFT' || event.status === 'PUBLISHED'
  const upcoming = event.status === 'PUBLISHED' && new Date(event.endAt) > new Date()
  const ownDecision = canDecide(user, event)
  const closesAt = event.eventType === CONTEST_TYPE && event.registrationClosesAt && moment.text === 'Đang nhận đăng ký' ? `, nhận đăng ký tới ${formatDayMonth(event.registrationClosesAt)}` : ''

  const item = (label: string, iconName: string, dialog: EventDialog, danger = false): RecordAction => ({ group: 'Buổi', label, icon: iconName, danger, onClick: () => open(dialog) })
  const actions: RecordAction[] = [
    ...(editable ? [item('Đổi giờ hoặc phòng', 'schedule', 'reschedule')] : []),
    ...(upcoming && !event.postponedAt ? [item('Hoãn buổi', 'pause', 'postpone')] : []),
    ...(editable ? [item('Sửa đầy đủ', 'tune', 'edit')] : []),
    ...(event.status !== 'CANCELLED' && event.status !== 'ARCHIVED' ? [item('Lặp lại buổi này', 'event_repeat', 'repeat')] : []),
    ...(ownDecision && restoreDaysLeft(event) !== null ? [item('Khôi phục buổi', 'restore', 'restore')] : []),
    ...(event.status === 'CANCELLED' || event.status === 'ENDED' ? [item('Lưu trữ', 'archive', 'archive')] : []),
    ...(event.status === 'PUBLISHED' ? [item('Hủy buổi', 'event_busy', 'cancel', true)] : []),
  ]

  return (
    <>
      <PageTitle title={event.title} />
      <RecordHead
        media={
          <span aria-hidden className={`grid h-[68px] w-[68px] shrink-0 place-items-center rounded-[14px] ${icon.tone}`}>
            <img src={icon.src} alt="" className="h-[54px] max-w-[58px] object-contain" />
          </span>
        }
        title={event.title}
        sub={
          <span className="font-bold">
            {sublineText(event)}
            {closesAt} <b className={`ml-2 whitespace-nowrap max-sm:ml-0 text-[15px] ${momentColor}`}>{moment.text}</b>
          </span>
        }
        actions={actions}
      >
        {event.status === 'DRAFT' &&
          (ownDecision ? (
            <Button type="button" onClick={() => open('publish')}>
              <Icon name="campaign" className="text-[20px]" />
              Công bố
            </Button>
          ) : (
            <RequestPublish event={event} onDone={onSaved} />
          ))}
      </RecordHead>
    </>
  )
}

type TabHeadProps = {
  id: string | undefined
  /** đọc thêm phần dữ liệu riêng của tab */
  onChanged?: () => void
  /** trang đã tự đọc buổi thì đưa cả `event` lẫn `reload`, để không gọi API lần nữa; đang tải thì `event` để trống */
  event?: AdminEvent | undefined
  reload?: () => void
} & Pick<HeaderProps, 'moment'>

/** Đầu trang cho các tab ngoài Thông tin (Giữ chỗ, Điểm danh...): chỉ cần mã buổi, tự đọc buổi, tự có đủ hộp thoại. */
export function EventTabHead({ id, onChanged, event, reload, moment }: TabHeadProps) {
  const own = useApi<AdminEvent>(id && !reload ? `/admin/events/${id}` : null)
  const shown = reload ? event : own.data
  return shown ? <LoadedTabHead key={shown.id} event={shown} moment={moment} onChanged={() => ((reload ?? own.reload)(), onChanged?.())} /> : null
}

function LoadedTabHead({ event: loaded, onChanged, moment }: { event: AdminEvent; onChanged: () => void } & Pick<HeaderProps, 'moment'>) {
  const { event, saved, open, dialogs } = useEventDialogs(loaded, onChanged)
  return (
    <>
      <EventHeader event={event} open={open} onSaved={saved} moment={moment} />
      {dialogs}
    </>
  )
}

/** Buổi mở cho sinh viên hoặc cả CLB: quản lý ban gửi Ban Chủ nhiệm duyệt. */
function RequestPublish({ event, onDone }: { event: AdminEvent; onDone: (event: AdminEvent) => void }) {
  const toast = useToast()
  const [pending, setPending] = useState(false)
  if (event.publishRequestedAt)
    return (
      <p className="flex min-h-11 items-center gap-2 font-bold text-[#6B4700]">
        <Icon name="hourglass_top" className="text-[20px]" />
        Đang chờ Ban Chủ nhiệm duyệt
      </p>
    )
  return (
    <Button
      type="button"
      disabled={pending}
      onClick={async () => {
        setPending(true)
        try {
          onDone(await api<AdminEvent>(`/admin/events/${event.id}/request-publish`, { method: 'POST' }))
          toast('Đã gửi Ban Chủ nhiệm duyệt')
        } catch (caught) {
          toast(caught instanceof ApiError ? caught.message : 'Tụi mình chưa gửi được, bạn thử lại nhé.')
        } finally {
          setPending(false)
        }
      }}
    >
      <Icon name="send" className="text-[20px]" />
      {pending ? 'Đang gửi…' : 'Gửi duyệt'}
    </Button>
  )
}
