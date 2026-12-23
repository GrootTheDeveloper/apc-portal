import { Link, useSearchParams } from 'react-router-dom'

import { AdminPanel } from '../../../../components/AdminPanel'
import { AsyncState } from '../../../../components/AsyncState'
import { Icon } from '../../../../components/Icon'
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
      <Seo title="Thông báo nội bộ" robots="noindex, nofollow" path="/portal/announcements" />
      <Link data-back to="/portal/notifications" className="mb-1 inline-flex min-h-11 items-center gap-1.5 font-extrabold text-apc-blue hover:underline">
        <Icon name="arrow_back" className="text-[20px]" />
        Thông báo
      </Link>
      <h1 className="portal-title">Thông báo nội bộ</h1>
      <AdminPanel>
        <AsyncState
          loading={announcements.loading}
          error={announcements.error}
          refreshing={announcements.refreshing}
          empty={listEmpty}
          emptyText={page > 1 && total > 0 ? 'Trang này không còn thông báo nào, bạn xem các trang trước nhé.' : 'CLB chưa có thông báo nào. Khi có, thông báo sẽ hiện ở đây.'}
          onRetry={announcements.reload}
        >
          <ul className="divide-y divide-[var(--line)]">
            {items.map((item) => (
              <li key={item.id}>
                <Link to={`/portal/announcements/${item.id}`} className="block px-4 py-3 text-ink no-underline hover:bg-soft hover:text-ink">
                  <b className="block font-extrabold text-apc-blue [overflow-wrap:anywhere]">{item.title}</b>
                  <span className="line-clamp-2">{item.summary}</span>
                  <span className="block text-[14.5px] text-muted">{[item.category, item.publishedAt && formatDate(item.publishedAt)].filter(Boolean).join(', ')}</span>
                </Link>
              </li>
            ))}
          </ul>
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
