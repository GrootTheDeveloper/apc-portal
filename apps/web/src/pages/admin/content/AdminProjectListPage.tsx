import { Link, useSearchParams } from 'react-router-dom'

import { AdminPanel } from '../../../components/AdminPanel'
import { AsyncState } from '../../../components/AsyncState.js'
import { Button } from '../../../components/Button.js'
import { buttonClass } from '../../../components/buttonClass.js'
import { inputClass, labelClass } from '../../../components/formClass.js'
import { Pagination } from '../../../components/Pagination.js'
import { useApi } from '../../../hooks/useApi.js'
import { useAuth } from '../../../hooks/useAuth.js'
import type { Page } from '../../../lib/api.js'
import { hasRole } from '../../../lib/auth.js'
import { formatDateTime } from '../../../lib/format.js'
import type { AboutData } from '../../about/types.js'
import { departmentLabel } from './postTypes.js'
import {
  type AdminProjectRow,
  type ProjectStatus,
  type ProjectType,
  PROJECT_STATUS_LABEL,
  PROJECT_TYPE_LABEL,
  projectStatusBadgeClass,
  projectTypeBadgeClass,
} from './projectTypes.js'

const PAGE_SIZE = 20
const STATUSES = Object.keys(PROJECT_STATUS_LABEL) as ProjectStatus[]
const TYPES = Object.keys(PROJECT_TYPE_LABEL) as ProjectType[]

// Bộ lọc nằm trên URL (status, type, departmentId, page) để tải lại trang hay chia sẻ link vẫn giữ nguyên kết quả;
// khớp query mà `adminProjectListQuery` chấp nhận.

function FilterSelect({
  id,
  label,
  value,
  options,
  onChange,
}: {
  id: string
  label: string
  value: string
  options: { value: string; label: string }[]
  onChange: (value: string) => void
}) {
  return (
    <label className={labelClass} htmlFor={id}>
      {label}
      <select id={id} className={inputClass} value={value} onChange={(event) => onChange(event.target.value)}>
        <option value="">Tất cả</option>
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </label>
  )
}

/** PAGE-MGT-PRJ-01 — danh sách dự án quản trị (C4): lọc trạng thái, loại và (chỉ BOARD) ban; phân trang. */
export function AdminProjectListPage() {
  const { user } = useAuth()
  const board = hasRole(user, 'BOARD')
  const [searchParams, setSearchParams] = useSearchParams()
  const page = Math.max(1, Number(searchParams.get('page')) || 1)
  const status = searchParams.get('status') ?? ''
  const type = searchParams.get('type') ?? ''
  const departmentId = searchParams.get('departmentId') ?? ''

  // Danh sách ban lấy từ API công khai để bộ lọc ban của BOARD có đủ ban.
  const about = useApi<AboutData>('/public/about')
  const departments = about.data?.departments ?? []

  const query = new URLSearchParams({ page: String(page), pageSize: String(PAGE_SIZE) })
  if (status) query.set('status', status)
  if (type) query.set('type', type)
  if (departmentId) query.set('departmentId', departmentId)
  const projects = useApi<Page<AdminProjectRow>>(`/admin/content/projects?${query}`, undefined, { keepPrevious: true })

  function update(changes: Record<string, string>) {
    const next = new URLSearchParams(searchParams)
    for (const [key, value] of Object.entries(changes)) {
      if (value) next.set(key, value)
      else next.delete(key)
    }
    // Đổi bộ lọc thì về trang 1; chỉ giữ trang khi chính nút phân trang đổi nó.
    if (!('page' in changes)) next.delete('page')
    setSearchParams(next)
  }

  const filtered = !!status || !!type || !!departmentId
  const items = projects.data?.items ?? []
  const totalPages = Math.ceil((projects.data?.total ?? 0) / PAGE_SIZE)

  return (
    <main>
      <h1 className="sr-only">Dự án và sản phẩm</h1>
      <AdminPanel
        filters={
          <>
            <FilterSelect
              id="project-status"
              label="trạng thái"
              value={status}
              options={STATUSES.map((value) => ({ value, label: PROJECT_STATUS_LABEL[value] }))}
              onChange={(value) => update({ status: value })}
            />
            <FilterSelect
              id="project-type"
              label="loại"
              value={type}
              options={TYPES.map((value) => ({ value, label: PROJECT_TYPE_LABEL[value] }))}
              onChange={(value) => update({ type: value })}
            />
            {board && (
              <FilterSelect
                id="project-department"
                label="ban"
                value={departmentId}
                options={departments.map((department) => ({ value: department.id, label: department.name }))}
                onChange={(value) => update({ departmentId: value })}
              />
            )}
            {filtered && (
              <Button variant="outline" onClick={() => setSearchParams(new URLSearchParams())}>
                Xóa bộ lọc
              </Button>
            )}
          </>
        }
        actions={
          <Link to="/admin/content/projects/new" className={buttonClass('primary')}>
            + Thêm dự án
          </Link>
        }
      >
        <AsyncState
          loading={projects.loading}
          error={projects.error}
          refreshing={projects.refreshing}
          empty={items.length === 0}
          filtered={filtered}
          emptyText={filtered ? 'Không có dự án khớp bộ lọc.' : 'Chưa có dự án nào.'}
          onRetry={projects.reload}
        >
          <div className="admin-scroll">
            <table className="admin-table">
              <caption className="sr-only">Danh sách dự án, sắp theo ngày tạo mới nhất</caption>
              <thead>
                <tr>
                  <th scope="col">
                    Dự án
                  </th>
                  <th scope="col">
                    Trạng thái
                  </th>
                  <th scope="col">
                    Ban
                  </th>
                  <th scope="col">
                    Cập nhật
                  </th>
                  <th scope="col" className="text-right">
                    <span className="sr-only">Thao tác</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {items.map((project) => (
                  <tr key={project.id}>
                    <td>
                      <Link
                        to={`/admin/content/projects/${project.id}`}
                       
                      >
                        {project.title}
                      </Link>
                      <span className="block truncate text-[13px] text-muted">/{project.slug}</span>
                      <span className="block">
                        <span className={projectTypeBadgeClass(project.type)}>{PROJECT_TYPE_LABEL[project.type]}</span>
                      </span>
                    </td>
                    <td>
                      <span className={projectStatusBadgeClass(project.status)}>
                        {PROJECT_STATUS_LABEL[project.status]}
                      </span>
                    </td>
                    <td>{departmentLabel(departments, project.departmentId)}</td>
                    <td>
                      <span className="block">{formatDateTime(project.updatedAt)}</span>
                      {project.publishedAt ? (
                        <span className="block text-[13px] text-muted">công bố {formatDateTime(project.publishedAt)}</span>
                      ) : null}
                    </td>
                    <td className="text-right">
                      <span className="whitespace-nowrap">
                        <Link to={`/admin/content/projects/${project.id}/preview`}>
                          Xem trước
                        </Link>
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {totalPages > 1 && (
              <div className="admin-body">
                <Pagination currentPage={page} totalPages={totalPages} onPageChange={(next) => update({ page: String(next) })} />
              </div>
          )}
        </AsyncState>
      </AdminPanel>
      {!board && <p className="mt-2 text-[14px] text-muted">Chỉ gồm nội dung của ban bạn quản lý.</p>}
    </main>
  )
}
