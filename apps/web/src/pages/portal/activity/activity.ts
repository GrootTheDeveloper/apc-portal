// Dữ liệu lịch sử hoạt động của thành viên (GET /portal/me/activity), dùng ở Hồ sơ của tôi.

import { schoolYearOf } from '../../../lib/clubYear'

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
    isOnline: boolean
  }
}

export type ActivityResponse = {
  items: ActivityItem[]
  total: number
  page: number
  pageSize: number
}

/** Số buổi mình có mặt trong năm học đang chạy. */
export const presentThisYear = (items: readonly ActivityItem[], now = new Date()) =>
  items.filter((item) => item.status === 'REGISTERED' && item.attendanceStatus === 'PRESENT' && schoolYearOf(item.event.startAt) === schoolYearOf(now)).length
