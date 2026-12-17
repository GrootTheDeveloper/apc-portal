import { useState } from 'react'
import { Link } from 'react-router-dom'

import { AdminPanel } from '../../../components/AdminPanel'
import { AsyncState } from '../../../components/AsyncState'
import { Pagination } from '../../../components/Pagination'
import { useApi } from '../../../hooks/useApi'
import { formatDate } from '../../../lib/format'

type ActivityItem = {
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

type ActivityResponse = {
  items: ActivityItem[]
  total: number
  page: number
  pageSize: number
}

const ATTENDANCE_BADGES: Record<string, { label: string; className: string }> = {
  PRESENT: { label: 'Có mặt', className: 'admin-badge-blue' },
  EXCUSED: { label: 'Có phép', className: 'admin-badge-gold' },
  ABSENT: { label: 'Vắng mặt', className: 'admin-badge-red' },
  NOT_MARKED: { label: 'Chưa điểm danh', className: '' },
}

export function ActivityHistoryPage() {
  const [page, setPage] = useState(1)
  const pageSize = 10
  const { data, loading, error, reload } = useApi<ActivityResponse>(
    `/portal/me/activity?page=${page}&pageSize=${pageSize}`,
  )

  const totalPages = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1

  return (
    <main>
      <h1 className="sr-only">Lịch sử hoạt động</h1>
      <AdminPanel>
        <AsyncState
          loading={loading}
          error={error}
          empty={!data || data.items.length === 0}
          emptyText="Bạn chưa đăng ký tham gia sự kiện nào."
          onRetry={reload}
        >
          <div className="admin-scroll">
            <table className="admin-table">
              <thead>
                <tr>
                  <th>Sự kiện</th>
                  <th>Mã đăng ký</th>
                  <th>Ngày đăng ký</th>
                  <th>Ngày diễn ra</th>
                  <th>Địa điểm</th>
                  <th>Điểm danh</th>
                </tr>
              </thead>
              <tbody>
                {data?.items.map((item) => {
                  const badge =
                    item.status === 'CANCELLED'
                      ? { label: 'Đã hủy đăng ký', className: 'admin-badge-red' }
                      : ATTENDANCE_BADGES[item.attendanceStatus] ?? { label: item.attendanceStatus, className: '' }
                  return (
                    <tr key={item.id}>
                      <td>
                        <Link to={`/portal/events/${item.event.id}`}>{item.event.title}</Link>
                      </td>
                      <td className="whitespace-nowrap">{item.registrationCode}</td>
                      <td className="whitespace-nowrap">{formatDate(item.registeredAt)}</td>
                      <td className="whitespace-nowrap">{formatDate(item.event.startAt)}</td>
                      <td>{item.event.location || (item.event.onlineUrl ? 'Trực tuyến' : '—')}</td>
                      <td>
                        <span className={`admin-badge ${badge.className}`}>{badge.label}</span>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
          {totalPages > 1 && (
            <div className="admin-body">
              <Pagination currentPage={page} totalPages={totalPages} onPageChange={setPage} />
            </div>
          )}
        </AsyncState>
      </AdminPanel>
    </main>
  )
}
