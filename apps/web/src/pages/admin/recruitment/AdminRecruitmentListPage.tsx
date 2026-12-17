import { Link, useSearchParams } from 'react-router-dom'
import { AdminPanel } from '../../../components/AdminPanel'
import { AsyncState } from '../../../components/AsyncState'
import { buttonClass, pillClass } from '../../../components/buttonClass'
import { Pagination } from '../../../components/Pagination'
import { useApi } from '../../../hooks/useApi'
import { useAuth } from '../../../hooks/useAuth'
import type { Page } from '../../../lib/api'
import { hasRole } from '../../../lib/auth'
import { formatDateTime } from '../../../lib/format'
import type { RecruitmentRound, RecruitmentRoundStatus } from '../../recruitment/types'

const STATUS_LABELS: Record<RecruitmentRoundStatus, { label: string; className: string }> = {
  DRAFT: { label: 'Bản nháp', className: 'admin-badge-gold' },
  OPEN: { label: 'Đang mở', className: 'admin-badge-blue' },
  CLOSED: { label: 'Đã đóng', className: '' },
  ARCHIVED: { label: 'Lưu trữ', className: '' },
}

const FILTER_TABS: { value: string; label: string }[] = [
  { value: 'ALL', label: 'Tất cả' },
  { value: 'DRAFT', label: 'Bản nháp' },
  { value: 'OPEN', label: 'Đang mở' },
  { value: 'CLOSED', label: 'Đã đóng' },
  { value: 'ARCHIVED', label: 'Lưu trữ' },
]

export function AdminRecruitmentListPage() {
  const { user } = useAuth()
  const isBoard = hasRole(user, 'BOARD')

  const [searchParams, setSearchParams] = useSearchParams()
  const page = Number(searchParams.get('page') || '1')
  const statusParam = searchParams.get('status') || 'ALL'

  const apiPath = `/admin/recruitment?page=${page}&pageSize=20${
    statusParam !== 'ALL' ? `&status=${statusParam}` : ''
  }`
  const { data, loading, error, reload } = useApi<Page<RecruitmentRound>>(apiPath)

  function handleFilterChange(newStatus: string) {
    const next = new URLSearchParams(searchParams)
    if (newStatus === 'ALL') {
      next.delete('status')
    } else {
      next.set('status', newStatus)
    }
    next.set('page', '1')
    setSearchParams(next)
  }

  function handlePageChange(newPage: number) {
    const next = new URLSearchParams(searchParams)
    next.set('page', String(newPage))
    setSearchParams(next)
  }

  const rounds = data?.items ?? []

  return (
    <main>

      <h1 className="sr-only">Đợt tuyển thành viên</h1>
      <AdminPanel
        filters={FILTER_TABS.map((tab) => (
          <button key={tab.value} type="button" aria-pressed={statusParam === tab.value} onClick={() => handleFilterChange(tab.value)} className={pillClass(statusParam === tab.value)}>
            {tab.label}
          </button>
        ))}
        actions={
          isBoard && (
            <Link to="/admin/recruitment/new" className={buttonClass('primary')}>
              + Tạo đợt tuyển mới
            </Link>
          )
        }
      >
        <AsyncState loading={loading} error={error} empty={rounds.length === 0} emptyText="Chưa có đợt tuyển nào phù hợp với bộ lọc." onRetry={reload}>
          <div className="admin-scroll">
            <table className="admin-table">
              <thead>
                <tr>
                  <th>Đợt tuyển</th>
                  <th>Trạng thái</th>
                  <th>Ban tuyển</th>
                  <th>Thời gian nhận đơn</th>
                  <th className="text-right">Số hồ sơ</th>
                </tr>
              </thead>
              <tbody>
                {rounds.map((round) => {
                  const badge = STATUS_LABELS[round.status]
                  return (
                    <tr key={round.id}>
                      <td>
                        <Link
                          to={`/admin/recruitment/${round.id}`}
                        >
                          {round.title}
                        </Link>
                        <p className="text-[13px] text-muted">/{round.slug}</p>
                      </td>
                      <td>
                        <span className={`admin-badge ${badge.className}`}>
                          {badge.label}
                        </span>
                      </td>
                      <td>
                        <div className="flex flex-wrap gap-1">
                          {round.departments.map((d) => (
                            <span key={d.id} className="admin-badge">
                              {d.name}
                            </span>
                          ))}
                        </div>
                      </td>
                      <td>
                        <div className="whitespace-nowrap">Mở: {formatDateTime(round.opensAt)}</div>
                        <div className="whitespace-nowrap">Đóng: {formatDateTime(round.closesAt)}</div>
                      </td>
                      <td className="text-right">
                        {round._count?.applications ?? 0}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>

          {/* Phân trang */}
          {data && data.total > 20 && (
            <div className="admin-body">
              <Pagination
                currentPage={page}
                totalPages={Math.ceil(data.total / 20)}
                onPageChange={handlePageChange}
              />
            </div>
          )}
        </AsyncState>
      </AdminPanel>
    </main>
  )
}