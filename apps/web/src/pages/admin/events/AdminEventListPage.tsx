import { Link, useSearchParams } from 'react-router-dom'

import { AsyncState } from '../../../components/AsyncState'
import { AdminPanel } from '../../../components/AdminPanel'
import { buttonClass } from '../../../components/buttonClass'
import { Pagination } from '../../../components/Pagination'
import { useApi } from '../../../hooks/useApi'
import type { Page } from '../../../lib/api'
import { formatDateTime } from '../../../lib/format'
import { inputClass, labelClass } from '../../../components/formClass'
import {
  ADMIN_EVENT_STATUS_LABELS,
  AUDIENCE_LABELS,
  type AdminEvent,
  type AdminEventStatus,
  type EventAudience,
} from './types'

const PAGE_SIZE = 20

const STATUS_OPTIONS: { value: AdminEventStatus | ''; label: string }[] = [
  { value: '', label: 'Mọi trạng thái' },
  { value: 'DRAFT', label: 'Bản nháp' },
  { value: 'PUBLISHED', label: 'Đang công bố' },
  { value: 'CANCELLED', label: 'Đã hủy' },
  { value: 'ENDED', label: 'Đã kết thúc' },
  { value: 'ARCHIVED', label: 'Lưu trữ' },
]

const AUDIENCE_OPTIONS: { value: EventAudience | ''; label: string }[] = [
  { value: '', label: 'Mọi đối tượng' },
  { value: 'PUBLIC', label: 'Công khai' },
  { value: 'CLUB', label: 'Toàn CLB' },
  { value: 'DEPARTMENT', label: 'Nội bộ ban' },
]

type AboutData = {
  departments: { id: string; name: string }[]
}

/** PAGE-ADM-EVT-01 — danh sách sự kiện cho quản trị (E4): lọc trạng thái, ban, đối tượng; phân trang.
 * BOARD thấy toàn CLB, quản lý ban chỉ thấy ban mình (API tự thu hẹp phạm vi, docs/02 mục 12.2). */
export function AdminEventListPage() {
  const [searchParams, setSearchParams] = useSearchParams()

  const status = searchParams.get('status') ?? ''
  const audience = searchParams.get('audience') ?? ''
  const departmentId = searchParams.get('departmentId') ?? ''
  const page = Math.max(1, Number(searchParams.get('page')) || 1)

  const query = new URLSearchParams({ page: String(page), pageSize: String(PAGE_SIZE) })
  if (status) query.set('status', status)
  if (audience) query.set('audience', audience)
  if (departmentId) query.set('departmentId', departmentId)
  const { data, loading, error, reload } = useApi<Page<AdminEvent>>(`/admin/events?${query}`)

  // Danh sách ban cho bộ lọc — nguồn công khai như trang tạo đợt tuyển.
  const { data: aboutData } = useApi<AboutData>('/public/about')
  const departments = aboutData?.departments ?? []

  function handleFilterChange(key: 'status' | 'audience' | 'departmentId', value: string) {
    const next = new URLSearchParams(searchParams)
    if (value) next.set(key, value)
    else next.delete(key)
    next.set('page', '1')
    setSearchParams(next)
  }

  function handlePageChange(newPage: number) {
    const next = new URLSearchParams(searchParams)
    next.set('page', String(newPage))
    setSearchParams(next)
  }

  const events = data?.items ?? []
  const filtered = !!status || !!audience || !!departmentId

  return (
    <main>
      <h1 className="sr-only">Sự kiện của CLB</h1>
      <AdminPanel
        filters={
          <>
            <label className={labelClass}>
              Trạng thái
              <select className={inputClass} value={status} onChange={(event) => handleFilterChange('status', event.target.value)}>
                {STATUS_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </label>
            <label className={labelClass}>
              Ban quản lý
              <select className={inputClass} value={departmentId} onChange={(event) => handleFilterChange('departmentId', event.target.value)}>
                <option value="">Mọi ban</option>
                {departments.map((department) => (
                  <option key={department.id} value={department.id}>
                    {department.name}
                  </option>
                ))}
              </select>
            </label>
            <label className={labelClass}>
              Đối tượng
              <select className={inputClass} value={audience} onChange={(event) => handleFilterChange('audience', event.target.value)}>
                {AUDIENCE_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </label>
          </>
        }
        // API cho phép cả quản lý ban lẫn BOARD tạo sự kiện (E4), nên không chặn nút theo vai trò.
        actions={
          <Link to="/admin/events/new" className={buttonClass('primary')}>
            + Tạo sự kiện
          </Link>
        }
      >
        <AsyncState
          loading={loading}
          error={error}
          empty={events.length === 0}
          emptyText={filtered ? 'Không có sự kiện khớp bộ lọc.' : 'Chưa có sự kiện nào.'}
          onRetry={reload}
        >
          <div className="admin-scroll">
            <table className="admin-table">
              <thead>
                <tr>
                  <th>Sự kiện</th>
                  <th>Trạng thái</th>
                  <th>Đối tượng</th>
                  <th>Ban quản lý</th>
                  <th>Thời gian diễn ra</th>
                  <th className="text-right">Đăng ký</th>
                </tr>
              </thead>
              <tbody>
                {events.map((event) => {
                  const badge = ADMIN_EVENT_STATUS_LABELS[event.status]
                  return (
                    <tr key={event.id}>
                      <td>
                        <Link
                          to={`/admin/events/${event.id}`}
                        >
                          {event.title}
                        </Link>
                        <p className="font-code text-xs text-muted">/{event.slug} · {event.eventType}</p>
                      </td>
                      <td>
                        <span className={`inline-block rounded-md px-2.5 py-1 font-code text-xs ${badge.className}`}>
                          {badge.label}
                        </span>
                      </td>
                      <td>{AUDIENCE_LABELS[event.audience]}</td>
                      <td>
                        {event.department ? (
                          <span className="rounded bg-soft px-2 py-0.5 text-xs font-semibold text-ink">
                            {event.department.name}
                          </span>
                        ) : (
                          <span className="text-xs text-muted">Toàn CLB</span>
                        )}
                      </td>
                      <td className="whitespace-nowrap text-muted">
                        <div>{formatDateTime(event.startAt)}</div>
                        <div>{formatDateTime(event.endAt)}</div>
                      </td>
                      <td className="whitespace-nowrap text-right">
                        {event.registeredCount}
                        {event.capacity !== null && <span className="text-xs font-normal text-muted"> / {event.capacity}</span>}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>

          {data && data.total > PAGE_SIZE && (
            <div className="admin-body">
              <Pagination
                currentPage={page}
                totalPages={Math.ceil(data.total / PAGE_SIZE)}
                onPageChange={handlePageChange}
              />
            </div>
          )}
        </AsyncState>
      </AdminPanel>
    </main>
  )
}
