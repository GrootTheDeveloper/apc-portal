import { type DeliveryStatus, STATUS_LABEL } from './types'

const TONE: Record<DeliveryStatus, string> = {
  PENDING: 'admin-badge-gold',
  SENDING: 'admin-badge-gold',
  RETRY: 'admin-badge-gold',
  SENT: 'admin-badge-blue',
  FAILED: 'admin-badge-red',
}

export function StatusBadge({ status }: { status: DeliveryStatus }) {
  return <span className={`admin-badge ${TONE[status]}`}>{STATUS_LABEL[status]}</span>
}
