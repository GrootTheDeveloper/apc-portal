import { useApi } from '../hooks/useApi'
import { formatDateTime } from '../lib/format'
import { ADMIN_EVENT_STATUS_LABELS, type AdminEvent } from '../pages/admin/events/types'
import type { RecruitmentRound, RecruitmentRoundStatus } from '../pages/recruitment/types'

const ROUND_STATUS: Record<RecruitmentRoundStatus, { label: string; className: string }> = {
  DRAFT: { label: 'Bản nháp', className: 'admin-badge-gold' },
  OPEN: { label: 'Đang mở nhận đơn', className: 'admin-badge-blue' },
  CLOSED: { label: 'Đã đóng nhận đơn', className: '' },
  ARCHIVED: { label: 'Đã lưu trữ', className: '' },
}

/** Dải nhận diện phía trên các tab con của hồ sơ (đăng ký, điểm danh, hồ sơ ứng tuyển): tên, trạng thái, mốc chính và số liệu. */
function Strip({ title, badge, sub, figures }: { title: string; badge: { label: string; className: string }; sub: string; figures: [string, string | number][] }) {
  return (
    <div className="record record-brief mb-2">
      <div className="record-strip">
        <div className="min-w-0">
          <p className="flex flex-wrap items-center gap-2 text-[17px] font-bold [overflow-wrap:anywhere]">
            {title}
            <span className={`admin-badge ${badge.className}`}>{badge.label}</span>
          </p>
          <p className="text-muted">{sub}</p>
        </div>
        <dl className="ml-auto flex gap-6 text-center">
          {figures.map(([label, value]) => (
            <div key={label}>
              <dt className="text-[13px] text-muted">{label}</dt>
              <dd className="text-[18px] font-bold">{value}</dd>
            </div>
          ))}
        </dl>
      </div>
    </div>
  )
}

export function EventStrip({ id }: { id: string | undefined }) {
  const { data: event } = useApi<AdminEvent>(id ? `/admin/events/${id}` : null)
  if (!event) return null
  return (
    <Strip
      title={event.title}
      badge={ADMIN_EVENT_STATUS_LABELS[event.status]}
      sub={`${formatDateTime(event.startAt)} · ${event.location ?? (event.onlineUrl ? 'Trực tuyến' : 'Chưa có địa điểm')}`}
      figures={[['Đã đăng ký', event.registeredCount], ['Sức chứa', event.capacity ?? 'Không giới hạn']]}
    />
  )
}

export function RoundStrip({ id }: { id: string | undefined }) {
  const { data: round } = useApi<RecruitmentRound>(id ? `/admin/recruitment/${id}` : null)
  if (!round) return null
  return (
    <Strip
      title={round.title}
      badge={ROUND_STATUS[round.status]}
      sub={`${formatDateTime(round.opensAt)} → ${formatDateTime(round.closesAt)}`}
      figures={[['Hồ sơ đã nộp', round._count?.applications ?? 0]]}
    />
  )
}
