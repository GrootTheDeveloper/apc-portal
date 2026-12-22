import { useMemo, useState } from 'react'
import { useParams, useSearchParams } from 'react-router-dom'

import { AdminPanel } from '../../../../components/AdminPanel'
import { AsyncState } from '../../../../components/AsyncState'
import { buttonClass, pillClass } from '../../../../components/buttonClass'
import { ExportStatus, type ExportStatusValue } from '../../../../components/ExportStatus'
import { inputClass } from '../../../../components/formClass'
import { Pagination } from '../../../../components/Pagination'
import { useApi } from '../../../../hooks/useApi'
import { api, ApiError } from '../../../../lib/api'
import { formatDateTime } from '../../../../lib/format'
import {
  ATTENDANCE_LABELS,
  ATTENDANCE_STYLES,
} from '../attendanceState'
import { EventTabHead } from '../EventHeader'
import type {
  AdminEvent,
  EventRegistrationItem,
  EventRegistrationStatus,
  ExportCreated,
  RegistrationSearchResult,
} from '../types'

/** Nhãn + màu trạng thái đăng ký (REGISTERED/CANCELLED — EVT-13, khác nhóm điểm danh). */
const REGISTRATION_STATUS: Record<EventRegistrationStatus, { label: string; badgeClass: string }> = {
  REGISTERED: { label: 'Đã đăng ký', badgeClass: 'bg-soft text-ink font-bold' },
  CANCELLED: { label: 'Đã hủy', badgeClass: 'bg-apc-red-pale text-apc-red' },
}

const STATUS_TABS: { value: string; label: string }[] = [
  { value: 'ALL', label: 'Tất cả' },
  { value: 'REGISTERED', label: 'Đã đăng ký' },
  { value: 'CANCELLED', label: 'Đã hủy' },
]

/**
 * PAGE-ADM-EVT-05 — danh sách đăng ký của một sự kiện (E6, FLOW-16 bước 1-2, EVT-06).
 * Tìm theo tên/email và lọc trạng thái lưu trên URL (?search=&status=&page=) để chia sẻ được liên kết;
 * ô tìm kiếm gửi qua body POST (OPS-11 — email không đặt trên URL query). "Xuất CSV" gọi
 * POST .../registrations/export (createExport của D6): file chỉ người tạo tải được, tự kích hoạt tải
 * qua route tải bảo vệ /api/portal/exports/:id/download và hiện khối ExportStatus (STATE-06).
 */
export function AdminEventRegistrationsPage() {
  const { id } = useParams<{ id: string }>()

  const [searchParams, setSearchParams] = useSearchParams()
  const page = Number(searchParams.get('page') || '1')
  const statusParam = searchParams.get('status') || 'ALL'
  const searchParam = searchParams.get('search') || ''

  const [searchInput, setSearchInput] = useState(searchParam)
  const [exporting, setExporting] = useState(false)
  const [exportError, setExportError] = useState<string | null>(null)
  const [exportResult, setExportResult] = useState<ExportCreated | null>(null)

  // Tiêu đề + số đăng ký còn hiệu lực cho đầu trang; 404 (sai id hoặc ngoài ban) AsyncState tự hiện.
  const { data: event, loading: loadingEvent, error: eventError, reload: reloadEvent } = useApi<AdminEvent>(
    id ? `/admin/events/${id}` : null,
  )

  // Tìm kiếm gửi qua body POST (OPS-11): tên/email không nằm trên URL.
  const searchOptions = useMemo(
    () => ({
      method: 'POST' as const,
      body: {
        page,
        pageSize: 20,
        status: statusParam !== 'ALL' ? statusParam : undefined,
        search: searchParam || undefined,
      },
    }),
    [page, statusParam, searchParam],
  )
  const {
    data,
    loading,
    refreshing,
    error,
    reload,
  } = useApi<RegistrationSearchResult>(id ? `/admin/events/${id}/registrations/search` : null, searchOptions, { keepPrevious: true })

  function updateQuery(updates: Record<string, string | null>) {
    const next = new URLSearchParams(searchParams)
    for (const [key, value] of Object.entries(updates)) {
      if (value === null || value === '' || value === 'ALL') next.delete(key)
      else next.set(key, value)
    }
    next.set('page', '1')
    setSearchParams(next)
  }

  function handleSearchSubmit(e: React.FormEvent) {
    e.preventDefault()
    updateQuery({ search: searchInput.trim() })
  }

  async function handleExportCsv() {
    if (!id) return
    setExporting(true)
    setExportError(null)
    try {
      // Gửi đúng bộ lọc đang bật trên màn hình: file xuất khớp danh sách đang xem (FLOW-16 bước 2).
      const result = await api<ExportCreated>(`/admin/events/${id}/registrations/export`, {
        method: 'POST',
        body: {
          status: statusParam !== 'ALL' ? statusParam : undefined,
          search: searchParam || undefined,
        },
      })
      setExportResult(result)
      // Tự kích hoạt tải qua route tải bảo vệ D6 (RP-17) — giống danh sách hồ sơ ứng tuyển.
      const a = document.createElement('a')
      a.href = `/api/portal/exports/${encodeURIComponent(result.id)}/download`
      a.download = result.filename
      document.body.appendChild(a)
      a.click()
      document.body.removeChild(a)
    } catch (err) {
      setExportError(err instanceof ApiError ? err.message : 'Không thể xuất file CSV. Vui lòng thử lại.')
    } finally {
      setExporting(false)
    }
  }

  const registrations = data?.items ?? []

  return (
    <div>
      <main>
        <EventTabHead id={id} />
        {exportError && (
          <div role="alert" className="mb-2 rounded-md bg-apc-red-pale px-3 py-2 font-bold text-apc-red-deep">
            {exportError}
          </div>
        )}

        {exportResult && (
          <div className="mb-2">
            <ExportStatus
              id={exportResult.id}
              status={exportResult.status as ExportStatusValue}
              filename={exportResult.filename}
              expiresAt={exportResult.expiresAt}
            />
          </div>
        )}

        <h1 className="sr-only">Danh sách đăng ký</h1>
        <AdminPanel
          filters={
            <>
              <form role="search" onSubmit={handleSearchSubmit} className="flex flex-wrap items-center gap-2">
                <input type="text" placeholder="Họ tên, email" value={searchInput} onChange={(e) => setSearchInput(e.target.value)} className={inputClass} aria-label="Tìm đăng ký theo họ tên hoặc email" />
                <button type="submit" className={buttonClass('outline')}>
                  Tìm
                </button>
                {searchParam && (
                  <button
                    type="button"
                    onClick={() => {
                      setSearchInput('')
                      updateQuery({ search: null })
                    }}
                    className={buttonClass('outline')}
                  >
                    Xóa tìm
                  </button>
                )}
              </form>
              {STATUS_TABS.map((tab) => (
                <button key={tab.value} type="button" aria-pressed={statusParam === tab.value} onClick={() => updateQuery({ status: tab.value })} className={pillClass(statusParam === tab.value)}>
                  {tab.label}
                </button>
              ))}
            </>
          }
          actions={
            <>
              {event && (
                <span className="text-[14px] text-muted">
                  <b className="text-ink">{event.registeredCount}</b> còn hiệu lực{event.attendanceFinalizedAt && ' · điểm danh đã chốt'}
                </span>
              )}
              <button type="button" onClick={handleExportCsv} disabled={exporting || loading} className={buttonClass('outline')}>
                {exporting ? 'Đang xuất CSV...' : 'Xuất CSV'}
              </button>
            </>
          }
        >
          <AsyncState
            loading={loading || loadingEvent}
            error={error ?? eventError}
            refreshing={refreshing}
            empty={registrations.length === 0}
            emptyText="Không có đăng ký nào phù hợp với bộ lọc."
            onRetry={() => {
              reload()
              reloadEvent()
            }}
          >
            <div className="admin-scroll">
              <table className="admin-table">
                <thead>
                  <tr>
                    <th>Người đăng ký</th>
                    <th>Loại</th>
                    <th>Đăng ký</th>
                    <th>Điểm danh</th>
                    <th>Thời gian đăng ký</th>
                  </tr>
                </thead>
                <tbody>
                  {registrations.map((item: EventRegistrationItem) => {
                    const statusInfo = REGISTRATION_STATUS[item.status]
                    return (
                      <tr key={item.id}>
                        <td>
                          <div className="font-bold text-ink">{item.fullName ?? '—'}</div>
                          <div className="text-[13px] text-muted">{item.email ?? '—'}</div>
                          {item.studentId && <div className="text-[13px] text-muted">MSSV: {item.studentId}</div>}
                        </td>
                        <td>
                          <span className="admin-badge">
                            {item.attendeeType === 'MEMBER' ? 'Thành viên' : 'Khách'}
                          </span>
                        </td>
                        <td>
                          <span className={`admin-badge ${statusInfo.badgeClass}`}>
                            {statusInfo.label}
                          </span>
                        </td>
                        <td>
                          <span
                            className={`admin-badge ${ATTENDANCE_STYLES[item.attendanceStatus]}`}
                          >
                            {ATTENDANCE_LABELS[item.attendanceStatus]}
                          </span>
                        </td>
                        <td>
                          {formatDateTime(item.registeredAt)}
                          {item.cancelledAt && <div>Đã hủy: {formatDateTime(item.cancelledAt)}</div>}
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>

            {data && data.total > data.pageSize && (
              <div className="admin-body">
                <Pagination
                  currentPage={data.page}
                  totalPages={Math.ceil(data.total / data.pageSize)}
                  onPageChange={(newPage) => {
                    const next = new URLSearchParams(searchParams)
                    next.set('page', String(newPage))
                    setSearchParams(next)
                  }}
                />
              </div>
            )}
          </AsyncState>
        </AdminPanel>
      </main>
    </div>
  )
}
