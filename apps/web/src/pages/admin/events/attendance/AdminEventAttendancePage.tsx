import { useParams } from 'react-router-dom'

import { AsyncState } from '../../../../components/AsyncState'
import { useAuth } from '../../../../hooks/useAuth'
import { EventTabHead } from '../EventHeader'
import { FinalAttendance } from './FinalAttendance'
import { LiveAttendance } from './LiveAttendance'
import { useAttendance } from './useAttendance'

/** Tab Điểm danh của một buổi (FLOW-16): trước khi chốt thì chạm để ghi, sau khi chốt thì xem và sửa kèm lý do. */
export function AdminEventAttendancePage() {
  const { id = '' } = useParams<{ id: string }>()
  const { user } = useAuth()
  const attendance = useAttendance(id, user?.id ?? '')
  const { data, error, loading, lost } = attendance
  const live = data && !data.event.finalizedAt

  return (
    <main>
      {/* Đang điểm danh bằng điện thoại thì đầu trang là khối đếm của LiveAttendance. */}
      <div className={live ? 'max-md:hidden' : ''}>
        <EventTabHead id={id} onChanged={attendance.reload} />
      </div>
      {lost && (
        <div role="alert" className="admin-note admin-note-red flex flex-wrap items-center gap-x-3 gap-y-1">
          <p className="min-w-0 flex-1 basis-[240px]">
            {lost.message}
            {lost.names.length > 0 && ` Các lượt chưa kịp ghi: ${lost.names.join(', ')}.`}
          </p>
          <button type="button" className="min-h-11 font-extrabold underline" onClick={attendance.dismissLost}>
            Đã hiểu
          </button>
        </div>
      )}
      {/* Đang có lượt chờ gửi thì trang đã báo mạng yếu rồi, không báo thêm lần nữa. */}
      <AsyncState loading={loading} error={live && attendance.stuck ? undefined : error} empty={false} onRetry={attendance.reload}>
        {data && (live ? <LiveAttendance eventId={id} event={data.event} attendance={attendance} /> : <FinalAttendance eventId={id} data={data} onChanged={attendance.reload} />)}
      </AsyncState>
    </main>
  )
}
