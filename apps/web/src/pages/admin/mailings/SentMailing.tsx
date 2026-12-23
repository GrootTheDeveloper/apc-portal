import { Link } from 'react-router-dom'

import { AdminPanel } from '../../../components/AdminPanel'
import { buttonClass } from '../../../components/buttonClass'
import { Icon } from '../../../components/Icon'
import { useApi } from '../../../hooks/useApi'
import { formatDateTime } from '../../../lib/format'
import { MailPreview } from './MailPreview'
import { type AudienceOptions, type Mailing, mailingStatus } from './types'

/** Thư đã gửi: chỉ đọc. */
export function SentMailing({ mailing }: { mailing: Mailing }) {
  const options = useApi<AudienceOptions>('/admin/mailings/options').data
  const status = mailingStatus(mailing)
  const facts = [
    ['Gửi cho', mailing.audienceLabel ?? 'Nhóm không còn'],
    ['Số người', mailing.recipientCount],
    ['Người gửi', mailing.sentBy?.fullName ?? 'Không rõ'],
    ['Lúc', mailing.sentAt && formatDateTime(mailing.sentAt)],
    ['Đã tới', mailing.progress?.sent],
    ['Đang chờ', mailing.progress?.waiting],
    ['Chưa tới', mailing.progress?.failed],
  ]
  return (
    <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_380px]">
      <div className="min-w-0">
        <AdminPanel>
          <div className="flex flex-wrap items-center gap-2 border-b border-[#d5dde8] p-3">
            <h2 className="admin-title mr-auto min-w-0">{mailing.subject}</h2>
            <span className={`admin-badge admin-badge-${status.tone}`}>{status.label}</span>
          </div>
          <div className="admin-body">
            <dl className="admin-fields">
              {facts.map(([label, value]) => (
                <div key={label}>
                  <dt>{label}</dt>
                  <dd>{value}</dd>
                </div>
              ))}
            </dl>
          </div>
          <div className="admin-actions">
            <Link to="/admin/email-deliveries?type=MAILING" className={buttonClass('outline')}>
              <Icon name="outbox" className="text-[20px]" />
              Xem từng thư đã gửi
            </Link>
          </div>
        </AdminPanel>
      </div>
      <section aria-label="Nội dung đã gửi" className="grid min-w-0 content-start gap-3">
        <h2 className="font-extrabold">Nội dung đã gửi</h2>
        <MailPreview subject={mailing.subject} body={mailing.body} audience={mailing.audience} options={options} />
        <p className="text-[14px] text-muted">Tên mẫu là "Nhi", mỗi người nhận thấy tên của mình.</p>
      </section>
    </div>
  )
}
