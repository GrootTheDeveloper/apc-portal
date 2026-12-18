import { useMemo, useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'

import { RoundStrip } from '../../../../components/RecordStrips'
import { AdminPanel } from '../../../../components/AdminPanel'
import { AsyncState } from '../../../../components/AsyncState'
import { buttonClass, pillClass } from '../../../../components/buttonClass'
import { ExportStatus, type ExportStatusValue } from '../../../../components/ExportStatus'
import { inputClass } from '../../../../components/formClass'
import { Pagination } from '../../../../components/Pagination'
import { useApi } from '../../../../hooks/useApi'
import { useAuth } from '../../../../hooks/useAuth'
import { api, ApiError, type Page } from '../../../../lib/api'
import { hasRole } from '../../../../lib/auth'
import { formatDateTime } from '../../../../lib/format'
import type {
  ApplicationListItem,
  ApplicationStatus,
  RecruitmentRound,
} from '../../../recruitment/types'

const STATUS_CONFIG: Record<
  ApplicationStatus,
  { label: string; badgeClass: string }
> = {
  NEW: { label: 'Mới nộp', badgeClass: 'admin-badge-gold' },
  REVIEWING: { label: 'Đang xét', badgeClass: 'admin-badge-gold' },
  INTERVIEW: { label: 'Mời phỏng vấn', badgeClass: 'admin-badge-blue' },
  ACCEPTED: { label: 'Đã chấp nhận', badgeClass: 'admin-badge-ink' },
  REJECTED: { label: 'Không chấp nhận', badgeClass: 'admin-badge-red' },
  WITHDRAWN: { label: 'Đã rút', badgeClass: '' },
}

const STATUS_TABS: { value: string; label: string }[] = [
  { value: 'ALL', label: 'Tất cả' },
  { value: 'NEW', label: 'Mới' },
  { value: 'REVIEWING', label: 'Đang xét' },
  { value: 'INTERVIEW', label: 'Phỏng vấn' },
  { value: 'ACCEPTED', label: 'Chấp nhận' },
  { value: 'REJECTED', label: 'Không chấp nhận' },
  { value: 'WITHDRAWN', label: 'Đã rút' },
]

export function AdminApplicationListPage() {
  const { id } = useParams<{ id: string }>()
  const { user } = useAuth()
  const isBoard = hasRole(user, 'BOARD')

  const [searchParams, setSearchParams] = useSearchParams()
  const page = Number(searchParams.get('page') || '1')
  const statusParam = searchParams.get('status') || 'ALL'
  const departmentIdParam = searchParams.get('departmentId') || ''
  const searchParam = searchParams.get('search') || ''

  const [searchInput, setSearchInput] = useState(searchParam)
  const [exporting, setExporting] = useState(false)
  const [exportError, setExportError] = useState<string | null>(null)
  const [exportResult, setExportResult] = useState<{
    id: string
    status: ExportStatusValue
    filename: string
    expiresAt: string
    rowCount: number
  } | null>(null)

  // Tải thông tin đợt tuyển
  const { data: round } = useApi<RecruitmentRound>(
    id ? `/admin/recruitment/${id}` : null,
  )

  // Tìm kiếm danh sách hồ sơ: gửi qua body POST /admin/recruitment/:id/applications/search (OPS-11)
  const apiPath = id ? `/admin/recruitment/${id}/applications/search` : null
  const searchOptions = useMemo(() => ({
    method: 'POST' as const,
    body: {
      page,
      pageSize: 20,
      status: statusParam !== 'ALL' ? statusParam : undefined,
      departmentId: departmentIdParam || undefined,
      search: searchParam || undefined,
    },
  }), [page, statusParam, departmentIdParam, searchParam])

  const { data, loading, error, reload } = useApi<Page<ApplicationListItem>>(apiPath, searchOptions)

  function updateQuery(updates: Record<string, string | null>) {
    const next = new URLSearchParams(searchParams)
    for (const [key, val] of Object.entries(updates)) {
      if (val === null || val === '' || val === 'ALL') {
        next.delete(key)
      } else {
        next.set(key, val)
      }
    }
    next.set('page', '1')
    setSearchParams(next)
  }

  function handleStatusChange(newStatus: string) {
    updateQuery({ status: newStatus })
  }

  function handleDepartmentChange(deptId: string) {
    updateQuery({ departmentId: deptId })
  }

  function handleSearchSubmit(e: React.FormEvent) {
    e.preventDefault()
    updateQuery({ search: searchInput.trim() })
  }

  function handlePageChange(newPage: number) {
    const next = new URLSearchParams(searchParams)
    next.set('page', String(newPage))
    setSearchParams(next)
  }

  async function handleExportCsv() {
    if (!id || !round) return
    setExporting(true)
    setExportError(null)

    try {
      const payload: Record<string, string> = {}
      if (statusParam !== 'ALL') payload.status = statusParam
      if (departmentIdParam) payload.departmentId = departmentIdParam
      if (searchParam) payload.search = searchParam

      const result = await api<{
        id: string
        status: ExportStatusValue
        filename: string
        expiresAt: string
        rowCount: number
      }>(
        `/admin/recruitment/${id}/applications/export`,
        {
          method: 'POST',
          body: payload,
        },
      )

      setExportResult(result)

      // Kích hoạt tải về tự động qua route tải bảo vệ D6 (RP-17)
      const a = document.createElement('a')
      a.href = `/api/portal/exports/${encodeURIComponent(result.id)}/download`
      a.download = result.filename
      document.body.appendChild(a)
      a.click()
      document.body.removeChild(a)
    } catch (err) {
      if (err instanceof ApiError) {
        setExportError(err.message)
      } else {
        setExportError('Không thể xuất file CSV. Vui lòng thử lại.')
      }
    } finally {
      setExporting(false)
    }
  }

  const applications = data?.items ?? []
  const departments = round?.departments ?? []

  return (
    <div>
      <main>
        <RoundStrip id={id} />
        {exportError && (
          <div className="mb-2 rounded-md bg-apc-red-pale px-3 py-2 font-bold text-apc-red-deep">
            {exportError}
          </div>
        )}

        {exportResult && (
          <div className="mb-2">
            <ExportStatus
              id={exportResult.id}
              status={exportResult.status}
              filename={exportResult.filename}
              expiresAt={exportResult.expiresAt}
            />
          </div>
        )}

        <h1 className="sr-only">Hồ sơ ứng tuyển</h1>
        <AdminPanel
          filters={
            <>
              <form role="search" onSubmit={handleSearchSubmit} className="flex flex-wrap items-center gap-2">
                <input type="text" aria-label="Tìm hồ sơ" placeholder="Họ tên, email, MSSV" value={searchInput} onChange={(e) => setSearchInput(e.target.value)} className={inputClass} />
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
              {isBoard && departments.length > 0 && (
                <select aria-label="Ban" value={departmentIdParam} onChange={(e) => handleDepartmentChange(e.target.value)} className={inputClass}>
                  <option value="">Tất cả ban</option>
                  {departments.map((dept) => (
                    <option key={dept.id} value={dept.id}>
                      {dept.name}
                    </option>
                  ))}
                </select>
              )}
              {STATUS_TABS.map((tab) => (
                <button key={tab.value} type="button" aria-pressed={statusParam === tab.value} onClick={() => handleStatusChange(tab.value)} className={pillClass(statusParam === tab.value)}>
                  {tab.label}
                </button>
              ))}
            </>
          }
          actions={
            <button type="button" onClick={handleExportCsv} disabled={exporting || loading} className={buttonClass('outline')}>
              {exporting ? 'Đang xuất CSV...' : 'Xuất danh sách CSV'}
            </button>
          }
        >
          <AsyncState
            loading={loading}
            error={error}
            empty={applications.length === 0}
            emptyText="Không tìm thấy hồ sơ ứng tuyển nào phù hợp với bộ lọc."
            onRetry={reload}
          >
            <div className="admin-scroll">
              <table className="admin-table">
                <thead>
                  <tr>
                    <th>Ứng viên</th>
                    <th>Mã hồ sơ</th>
                    <th>Ban mong muốn</th>
                    <th>Trạng thái</th>
                    <th>Ngày nộp</th>
                    <th>Người duyệt</th>
                  </tr>
                </thead>
                <tbody>
                  {applications.map((app) => {
                    const statusInfo = STATUS_CONFIG[app.status] ?? {
                      label: app.status,
                      badgeClass: 'bg-soft text-ink font-bold',
                    }
                    return (
                      <tr
                        key={app.id}>
                        <td>
                          <Link to={`/admin/recruitment/${id}/applications/${app.id}`}>{app.applicantName}</Link>
                          <div className="text-[13px] text-muted">{app.applicantEmail}</div>
                          <div className="text-[13px] text-muted">MSSV: {app.studentId}</div>
                        </td>
                        <td>
                          {app.profileCode}
                        </td>
                        <td>
                          <span className="admin-badge">
                            {app.desiredDepartment?.name ?? 'Chưa chọn'}
                          </span>
                        </td>
                        <td>
                          <span
                            className={`admin-badge ${statusInfo.badgeClass}`}
                          >
                            {statusInfo.label}
                          </span>
                        </td>
                        <td>
                          {formatDateTime(app.submittedAt)}
                        </td>
                        <td>
                          {app.reviewedBy ? (
                            <span className="">{app.reviewedBy.fullName}</span>
                          ) : (
                            <span className="text-muted">—</span>
                          )}
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>

            {/* Phân trang */}
            {data && data.total > data.pageSize && (
              <div className="admin-body">
                <Pagination
                  currentPage={data.page}
                  totalPages={Math.ceil(data.total / data.pageSize)}
                  onPageChange={handlePageChange}
                />
              </div>
            )}
          </AsyncState>
        </AdminPanel>
      </main>
    </div>
  )
}
