import { Link, useSearchParams } from 'react-router-dom'

import { AdminPanel } from '../../../../components/AdminPanel'
import { AsyncState } from '../../../../components/AsyncState'
import { Pagination } from '../../../../components/Pagination'
import { Seo } from '../../../../components/Seo'
import { useApi } from '../../../../hooks/useApi'
import type { Page } from '../../../../lib/api'
import { formatDate } from '../../../../lib/format'
import type { PortalAnnouncementItem } from '../types'

const PAGE_SIZE = 12

/** PAGE-MEM-06 — danh sách thông báo nội bộ thành viên được xem (C5): chỉ bài PUBLISHED + INTERNAL khớp đối tượng nhận. */
export function PortalAnnouncementsListPage() {
  const [searchParams, setSearchParams] = useSearchParams()
  const page = Math.max(1, Number(searchParams.get('page')) || 1)

  const updateParams = (changes: Record<string, string | null>) => {
    const next = new URLSearchParams(searchParams)
    for (const [key, value] of Object.entries(changes)) {
      if (value === null || value === '') next.delete(key)
      else next.set(key, value)
    }
    setSearchParams(next)
  }

  const query = new URLSearchParams()
  query.set('page', String(page))
  query.set('pageSize', String(PAGE_SIZE))
  const announcements = useApi<Page<PortalAnnouncementItem>>(`/portal/announcements?${query}`, undefined, { keepPrevious: true })

  const items = announcements.data?.items ?? []
  const total = announcements.data?.total ?? 0
  const listEmpty = !announcements.loading && !announcements.error && items.length === 0
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE))

  return (
    <main>
      <Seo title="Thông báo nội bộ — APC Portal" robots="noindex, nofollow" path="/portal/announcements" />
      <h1 className="portal-title">Thông báo nội bộ</h1>
      <AdminPanel>
        <AsyncState
          loading={announcements.loading}
          error={announcements.error}
          refreshing={announcements.refreshing}
          empty={listEmpty}
          emptyText={page > 1 && total > 0 ? 'Trang này không có thông báo.' : 'Chưa có thông báo nào.'}
          onRetry={announcements.reload}
        >
          <div className="admin-scroll">
            <table className="admin-table">
              <thead>
                <tr>
                  <th>Thông báo</th>
                  <th>Chuyên mục</th>
                  <th>Ngày đăng</th>
                </tr>
              </thead>
              <tbody>
                {items.map((item) => (
                  <tr key={item.id}>
                    <td>
                      <Link to={`/portal/announcements/${item.id}`}>{item.title}</Link>
                      <div className="line-clamp-2 text-[14px] text-muted">{item.summary}</div>
                    </td>
                    <td>
                      <span className="admin-badge">{item.category}</span>
                    </td>
                    <td className="whitespace-nowrap">{item.publishedAt ? formatDate(item.publishedAt) : '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {total > PAGE_SIZE && (
            <div className="admin-body">
              <Pagination
                currentPage={page}
                totalPages={totalPages}
                onPageChange={(nextPage) => updateParams({ page: nextPage <= 1 ? null : String(nextPage) })}
              />
            </div>
          )}
        </AsyncState>
      </AdminPanel>
    </main>
  )
}
