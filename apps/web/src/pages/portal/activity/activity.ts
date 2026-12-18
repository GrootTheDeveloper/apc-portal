// Dữ liệu lịch sử hoạt động của thành viên (GET /portal/me/activity), dùng ở Hồ sơ của tôi và Lịch sử hoạt động.

export type ActivityItem = {
  id: string
  registrationCode: string
  status: 'REGISTERED' | 'CANCELLED'
  attendanceStatus: 'NOT_MARKED' | 'PRESENT' | 'EXCUSED' | 'ABSENT'
  registeredAt: string
  cancelledAt: string | null
  event: {
    id: string
    title: string
    slug: string
    startAt: string
    endAt: string
    location?: string | null
    onlineUrl?: string | null
  }
}

export type ActivityResponse = {
  items: ActivityItem[]
  total: number
  page: number
  pageSize: number
}

export const ATTENDANCE_BADGES: Record<string, { label: string; className: string }> = {
  PRESENT: { label: 'Có mặt', className: 'admin-badge-blue' },
  EXCUSED: { label: 'Có phép', className: 'admin-badge-gold' },
  ABSENT: { label: 'Vắng mặt', className: 'admin-badge-red' },
  NOT_MARKED: { label: 'Chưa điểm danh', className: '' },
}
