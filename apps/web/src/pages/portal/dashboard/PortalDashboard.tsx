import { useState } from 'react'
import { Link } from 'react-router-dom'

import { AdminPanel } from '../../../components/AdminPanel'
import { AsyncState } from '../../../components/AsyncState'
import { useApi } from '../../../hooks/useApi'
import { useAuth } from '../../../hooks/useAuth'
import type { Page } from '../../../lib/api'
import { formatDate } from '../../../lib/format'
import type { PortalEventListItem } from '../events/types'

type ActivityResponse = {
  items: Array<{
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
  }>
  total: number
}

const ATTENDANCE_BADGES: Record<string, { label: string; className: string }> = {
  PRESENT: { label: 'Có mặt', className: 'admin-badge-blue' },
  EXCUSED: { label: 'Có phép', className: 'admin-badge-gold' },
  ABSENT: { label: 'Vắng mặt', className: 'admin-badge-red' },
  NOT_MARKED: { label: 'Chưa điểm danh', className: '' },
}

export function PortalDashboard() {
  const { user } = useAuth()

  // STATE-12: Mỗi khối gọi API riêng, lỗi khối nào hiện nút Thử lại ở khối đó
  const eventsApi = useApi<Page<PortalEventListItem>>('/portal/events?pageSize=12')
  const activityApi = useApi<ActivityResponse>('/portal/me/activity?page=1&pageSize=4')

  // API xếp sự kiện sắp tới lên đầu; bỏ các sự kiện đã qua hoặc đã hủy đi kèm phía sau.
  const [now] = useState(() => Date.now())
  const upcoming = (eventsApi.data?.items ?? []).filter((event) => event.status === 'PUBLISHED' && Date.parse(event.endAt) > now).slice(0, 4)

  return (
    <main>
      <h1 className="sr-only">Xin chào, {user?.fullName ?? 'Thành viên'}!</h1>

      <div className="grid items-start gap-2 xl:grid-cols-2">
        <div className="min-w-0">
          <AdminPanel
            filters={<h2 className="text-[16px] font-extrabold">Sự kiện sắp tới</h2>}
            actions={
              <Link to="/portal/events" className="font-bold text-apc-blue hover:underline">
                Xem tất cả
              </Link>
            }
          >
            <AsyncState
              loading={eventsApi.loading}
              error={eventsApi.error}
              empty={upcoming.length === 0}
              emptyText="Hiện chưa có sự kiện nào sắp diễn ra."
              onRetry={eventsApi.reload}
            >
              <div className="admin-scroll">
                <table className="admin-table">
                  <thead>
                    <tr>
                      <th>Sự kiện</th>
                      <th>Ngày</th>
                      <th>Địa điểm</th>
                      <th>Loại</th>
                    </tr>
                  </thead>
                  <tbody>
                    {upcoming.map((event) => (
                      <tr key={event.id}>
                        <td>
                          <Link to={`/portal/events/${event.id}`}>{event.title}</Link>
                        </td>
                        <td className="whitespace-nowrap">{formatDate(event.startAt)}</td>
                        <td>{event.location || (event.onlineUrl ? 'Trực tuyến' : 'Chưa cập nhật')}</td>
                        <td>
                          <span className="admin-badge">{event.eventType}</span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </AsyncState>
          </AdminPanel>
        </div>

        <div className="min-w-0">
          <AdminPanel
            filters={<h2 className="text-[16px] font-extrabold">Đăng ký gần đây của tôi</h2>}
            actions={
              <Link to="/portal/activity-history" className="font-bold text-apc-blue hover:underline">
                Xem tất cả
              </Link>
            }
          >
            <AsyncState
              loading={activityApi.loading}
              error={activityApi.error}
              empty={!activityApi.data || activityApi.data.items.length === 0}
              emptyText="Bạn chưa đăng ký tham gia sự kiện nào."
              onRetry={activityApi.reload}
            >
              <div className="admin-scroll">
                <table className="admin-table">
                  <thead>
                    <tr>
                      <th>Sự kiện</th>
                      <th>Ngày đăng ký</th>
                      <th>Trạng thái</th>
                    </tr>
                  </thead>
                  <tbody>
                    {activityApi.data?.items.map((item) => {
                      const badge =
                        item.status === 'CANCELLED'
                          ? { label: 'Đã hủy', className: 'admin-badge-red' }
                          : ATTENDANCE_BADGES[item.attendanceStatus] ?? { label: item.attendanceStatus, className: '' }
                      return (
                        <tr key={item.id}>
                          <td>
                            <Link to={`/portal/events/${item.event.id}`}>{item.event.title}</Link>
                          </td>
                          <td className="whitespace-nowrap">{formatDate(item.registeredAt)}</td>
                          <td>
                            <span className={`admin-badge ${badge.className}`}>{badge.label}</span>
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            </AsyncState>
          </AdminPanel>
        </div>
      </div>
    </main>
  )
}
