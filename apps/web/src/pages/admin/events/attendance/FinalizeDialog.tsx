import { ConfirmDialog } from '../../../../components/ConfirmDialog'
import { api, ApiError } from '../../../../lib/api'
import { countView } from '../attendanceState'
import type { AttendanceData, AttendanceRow } from '../types'

type FinalizeProps = {
  eventId: string
  event: AttendanceData['event']
  rows: AttendanceRow[]
  /** số lượt bấm còn đang gửi */
  pending: number
  onClose: () => void
  /** thôi chốt, xem lại các bạn chưa tới */
  onReview: () => void
  onDone: () => void
  onReload: () => void
}

/** Hỏi lại trước khi chốt: bao nhiêu bạn có mặt, có phép, và ai sẽ bị ghi vắng. */
export function FinalizeDialog({ eventId, event, rows, pending, onClose, onReview, onDone, onReload }: FinalizeProps) {
  const present = rows.filter((row) => row.attendanceStatus === 'PRESENT')
  const members = present.filter((row) => row.kind === 'MEMBER').length
  const absent = event.noSeat ? countView('absent', rows) : countView('waiting', rows)
  const receivers = event.guestCertificate ? `${present.length} bạn` : `${members} thành viên`
  const hasReceivers = event.autoCertificate && (event.guestCertificate ? present.length > 0 : members > 0)
  const review = absent > 0 && !event.noSeat

  const tiles = [
    { count: present.length, label: 'có mặt', tone: 'bg-apc-blue text-paper' },
    { count: countView('excused', rows), label: 'có phép', tone: 'bg-soft' },
    { count: absent, label: event.noSeat ? 'vắng' : 'sẽ được ghi vắng', tone: 'bg-apc-red-pale text-apc-red-deep' },
  ]
  return (
    <ConfirmDialog
      open
      title={`Chốt điểm danh ${event.title}?`}
      confirmLabel="Chốt buổi"
      cancelLabel={review ? `Xem lại ${absent} bạn chưa tới` : 'Quay lại'}
      reason="none"
      description={
        <>
          <ul className="finalize-tiles mb-3.5 grid grid-cols-3 gap-2">
            {tiles.map(({ count, label, tone }) => (
              <li key={label} className={`rounded-xl px-3 pb-2.5 pt-2 font-extrabold leading-snug ${tone}`}>
                <b className="block font-display text-[32px] font-extrabold leading-tight">{count}</b>
                {label}
              </li>
            ))}
          </ul>
          <p>
            {hasReceivers && `${receivers} có mặt sẽ nhận giấy xác nhận. `}
            {event.noSeat && 'Buổi này không cần giữ chỗ nên tụi mình không ghi vắng các bạn còn lại. '}
            Sau khi chốt, chỉ Ban Chủ nhiệm mới sửa được.
          </p>
        </>
      }
      onConfirm={async () => {
        // Chốt trước khi lượt vừa bấm tới nơi thì bạn ấy bị ghi vắng.
        if (pending > 0) throw new ApiError(0, 'pending', `Còn ${pending} lượt điểm danh đang gửi. Bạn chờ vài giây rồi bấm lại nhé.`)
        await api(`/admin/events/${eventId}/attendance/finalize`, { method: 'POST' })
        onDone()
      }}
      onClose={() => {
        if (review) onReview()
        onClose()
      }}
      onReload={onReload}
    />
  )
}
