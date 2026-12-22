import { Link, useSearchParams } from 'react-router-dom'

import { AdminPanel } from '../../../components/AdminPanel'
import { AsyncState } from '../../../components/AsyncState'
import { Button } from '../../../components/Button'
import { buttonClass } from '../../../components/buttonClass'
import { inputClass, labelClass } from '../../../components/formClass'
import { Pagination } from '../../../components/Pagination'
import { useApi } from '../../../hooks/useApi'
import { useAuth } from '../../../hooks/useAuth'
import type { Page } from '../../../lib/api'
import { hasRole } from '../../../lib/auth'
import { NEWS_CATEGORIES } from '../../../lib/content'
import { formatDateTime } from '../../../lib/format'
import type { AboutData } from '../../about/types'
import {
  type AdminPostRow,
  type ContentScope,
  type ContentStatus,
  SCOPE_LABEL,
  STATUS_LABEL,
  departmentLabel,
  scopeBadgeClass,
  statusBadgeClass,
} from './postTypes'

const PAGE_SIZE = 20
const STATUSES = Object.keys(STATUS_LABEL) as ContentStatus[]
const SCOPES = Object.keys(SCOPE_LABEL) as ContentScope[]

// Bộ lọc nằm trên URL (status, scope, category, departmentId, page) để tải lại trang hay chia sẻ link vẫn giữ
// nguyên kết quả; khớp query mà `adminPostListQuery` chấp nhận.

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

/** PAGE-MGT-CMS-01 — danh sách bài viết quản trị (C3): lọc trạng thái, phạm vi, chuyên mục, ban; phân trang. */
export function AdminPostListPage() {
  const { user } = useAuth()
  const board = hasRole(user, 'BOARD')
  const [searchParams, setSearchParams] = useSearchParams()
  const page = Math.max(1, Number(searchParams.get('page')) || 1)
  const status = searchParams.get('status') ?? ''
  const scope = searchParams.get('scope') ?? ''
  const category = searchParams.get('category') ?? ''
  const departmentId = searchParams.get('departmentId') ?? ''

  // Danh sách ban lấy từ API công khai để quản lý ban cũng lọc được (route /admin/accounts/departments chỉ BOARD).
  const about = useApi<AboutData>('/public/about')
  const departments = about.data?.departments ?? []

  const query = new URLSearchParams({ page: String(page), pageSize: String(PAGE_SIZE) })
  if (status) query.set('status', status)
  if (scope) query.set('scope', scope)
  if (category) query.set('category', category)
  if (departmentId) query.set('departmentId', departmentId)
  const posts = useApi<Page<AdminPostRow>>(`/admin/content/posts?${query}`, undefined, { keepPrevious: true })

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

  const filtered = !!status || !!scope || !!category || !!departmentId
  const items = posts.data?.items ?? []
  const totalPages = Math.ceil((posts.data?.total ?? 0) / PAGE_SIZE)

  return (
    <main>
      <h1 className="sr-only">Bài viết và thông báo</h1>
      <AdminPanel
        filters={
          <>
            <FilterSelect
              id="post-status"
              label="trạng thái"
              value={status}
              options={STATUSES.map((value) => ({ value, label: STATUS_LABEL[value] }))}
              onChange={(value) => update({ status: value })}
            />
            <FilterSelect
              id="post-scope"
              label="phạm vi"
              value={scope}
              options={SCOPES.map((value) => ({ value, label: SCOPE_LABEL[value] }))}
              onChange={(value) => update({ scope: value })}
            />
            <FilterSelect
              id="post-category"
              label="chuyên mục"
              value={category}
              options={NEWS_CATEGORIES.map((value) => ({ value, label: value }))}
              onChange={(value) => update({ category: value })}
            />
            <FilterSelect
              id="post-department"
              label="ban"
              value={departmentId}
              options={departments.map((department) => ({ value: department.id, label: department.name }))}
              onChange={(value) => update({ departmentId: value })}
            />
            {filtered && (
              <Button variant="outline" onClick={() => setSearchParams(new URLSearchParams())}>
                Xóa bộ lọc
              </Button>
            )}
          </>
        }
        actions={
          <Link to="/admin/content/posts/new" className={buttonClass('primary')}>
            + Viết bài mới
          </Link>
        }
      >
        <AsyncState
          loading={posts.loading}
          error={posts.error}
          refreshing={posts.refreshing}
          empty={items.length === 0}
          emptyText={filtered ? 'Không có bài viết khớp bộ lọc.' : 'Chưa có bài viết nào.'}
          onRetry={posts.reload}
        >
          <div className="admin-scroll">
            <table className="admin-table">
              <caption className="sr-only">Danh sách bài viết, sắp theo ngày tạo mới nhất</caption>
              <thead>
                <tr>
                  <th scope="col">
                    Bài viết
                  </th>
                  <th scope="col">
                    Trạng thái
                  </th>
                  <th scope="col">
                    Phạm vi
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
                {items.map((post) => (
                  <tr key={post.id}>
                    <td>
                      <Link
                        to={`/admin/content/posts/${post.id}`}
                       
                      >
                        {post.title}
                      </Link>
                      <span className="block truncate text-[13px] text-muted">/{post.slug}</span>
                      <span className="block text-[13px] text-muted">{post.category}</span>
                    </td>
                    <td>
                      <span className={statusBadgeClass(post.status)}>{STATUS_LABEL[post.status]}</span>
                    </td>
                    <td>
                      <span className={scopeBadgeClass(post.scope)}>{SCOPE_LABEL[post.scope]}</span>
                    </td>
                    <td>{departmentLabel(departments, post.departmentId)}</td>
                    <td>
                      <span className="block">{formatDateTime(post.updatedAt)}</span>
                      {post.publishedAt ? (
                        <span className="block text-[13px] text-muted">công bố {formatDateTime(post.publishedAt)}</span>
                      ) : null}
                    </td>
                    <td className="text-right">
                      <span className="whitespace-nowrap">
                        <Link to={`/admin/content/posts/${post.id}/preview`}>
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
