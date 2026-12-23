export type Audience =
  | { kind: 'MEMBERS'; who: 'ALL' | 'MANAGERS' | 'BOARD' }
  | { kind: 'DEPARTMENTS'; departmentIds: string[] }
  | { kind: 'APPLICANTS'; roundId: string; group: 'ALL' | 'OPEN' | 'ACCEPTED' | 'WAITLISTED' | 'REJECTED' }
  | { kind: 'EVENT'; eventId: string }

export type AudienceOptions = {
  departments: { id: string; name: string }[]
  rounds: { id: string; title: string }[]
  events: { id: string; title: string; startAt: string }[]
}

export type Mailing = {
  id: string
  subject: string
  body: string
  /** null khi dữ liệu cũ không còn đọc được */
  audience: Audience | null
  status: 'DRAFT' | 'SENT'
  audienceLabel: string | null
  recipientCount: number | null
  sentAt: string | null
  updatedAt: string
  createdBy: { fullName: string } | null
  sentBy: { fullName: string } | null
  progress: { sent: number; failed: number; waiting: number } | null
}

/** Nhãn tình trạng một thư và màu của nó. */
export function mailingStatus({ status, progress, recipientCount }: Mailing) {
  if (status === 'DRAFT' || !progress) return { label: 'Nháp', tone: 'gold' }
  if (progress.waiting > 0) return { label: `Đang gửi ${progress.sent} trên ${recipientCount}`, tone: 'gold' }
  if (progress.failed > 0) return { label: `Có ${progress.failed} thư chưa tới`, tone: 'red' }
  // Dòng giao thư cũ có thể đã được dọn, nên lấy số người lúc bấm gửi.
  return { label: `Đã gửi ${recipientCount} thư`, tone: 'blue' }
}
