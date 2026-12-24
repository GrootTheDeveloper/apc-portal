import { ExportStatus } from '../../../components/ExportStatus'
import { useAuth } from '../../../hooks/useAuth'
import type { DataRequest } from '../../../lib/dataRequests'
import { formatDate } from '../../../lib/format'
import { dueText, requestTitle, stepsOf } from './requests'

const BADGE = {
  NEW: { label: 'Đã gửi', className: 'bg-apc-blue-pale text-[#0B4A94]' },
  PROCESSING: { label: 'Đang xử lý', className: 'bg-apc-gold-pale text-[#6B4700]' },
  COMPLETED: { label: 'Đã xong', className: 'bg-apc-blue-pale text-[#0B4A94]' },
  REJECTED: { label: 'Chưa làm được', className: 'bg-apc-red-pale text-apc-red-deep' },
}
const TAG = 'shrink-0 rounded-[7px] px-2 py-0.5 text-[14px] font-extrabold'

/** Một yêu cầu về dữ liệu của mình: ba bước, hạn hẹn và kết quả. */
export function RequestCard({ request }: { request: DataRequest }) {
  const { user } = useAuth()
  const badge = BADGE[request.status]
  const due = dueText(request)
  const { steps, reached } = stepsOf(request)
  const note =
    request.status === 'COMPLETED'
      ? request.result
      : request.status === 'REJECTED'
        ? request.rejectReason
        : `Ban Chủ nhiệm sẽ xác minh rồi ${request.type === 'CORRECTION' ? 'sửa lại cho bạn' : 'làm giúp bạn'}. ${user?.alumni ? 'Bạn theo dõi kết quả ngay ở đây nhé.' : 'Khi hoàn tất, tụi mình sẽ báo qua chuông thông báo.'}`

  return (
    <article className="rounded-2xl px-[18px] py-3.5 max-lg:shadow-[inset_0_0_0_1px_#D5DDE8] lg:bg-soft">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="min-w-0 flex-1 font-display text-[19px] font-bold leading-[1.15] [overflow-wrap:anywhere]">{requestTitle(request)}</h3>
        <span className={`${TAG} ${badge.className}`}>{badge.label}</span>
        {due && <span className={`${TAG} bg-soft lg:bg-paper`}>{due}</span>}
      </div>
      <ol className="mt-3 grid grid-cols-3 gap-2">
        {steps.map((step, index) => {
          const done = index < reached
          return (
            <li key={step} aria-current={index === reached - 1 ? 'step' : undefined} className={`text-center text-[14px] font-extrabold leading-tight ${done ? 'text-apc-blue' : 'text-muted'}`}>
              <span aria-hidden className={`mb-2 block h-[7px] rounded-full ${done ? 'bg-apc-blue' : 'bg-[#DDE4ED]'}`} />
              {step}
            </li>
          )
        })}
      </ol>
      {note && <p className="mt-2.5 whitespace-pre-line text-[15px] text-muted [overflow-wrap:anywhere] lg:max-w-prose">{note}</p>}
      {request.closedAt && <p className="mt-1 text-[14.5px] text-muted">Đóng ngày {formatDate(request.closedAt)}.</p>}
      {request.exportFile && request.status === 'COMPLETED' && (
        <div className="mt-2.5">
          <ExportStatus {...request.exportFile} />
        </div>
      )}
    </article>
  )
}
