import { useContext, useState } from 'react'

import { AsyncState } from '../../../components/AsyncState'
import { Pagination } from '../../../components/Pagination'
import { RefreshContext, useApi } from '../../../hooks/useApi'
import { useKept } from '../../../hooks/useKept'
import type { Page } from '../../../lib/api'
import { PostCard } from './PostCard'
import type { FeedPost } from './types'

const PAGE_SIZE = 10

/**
 * Danh sách bài Bảng tin có phân trang, dùng ở Bảng tin, tab Bài viết của hồ sơ và trang ban.
 * `query`: lọc thêm, ví dụ `authorId=…` hoặc `departmentId=…`. `skipId`: bài đã hiện ở chỗ khác trên trang.
 */
export function PostList({
  query,
  skipId,
  onChanged,
  emptyText = 'Chưa có bài nào. Khi Ban Chủ nhiệm hoặc trưởng ban đăng, bài sẽ hiện ở đây.',
}: {
  query?: string
  skipId?: string | undefined
  /** ghim, ẩn, xóa, sửa một bài xong; mặc định tải lại danh sách này */
  onChanged?: () => void
  emptyText?: string
}) {
  const [page, setPage] = useKept('bài', 1)
  // Vừa đăng bài (Bảng tin đổi RefreshContext): về trang 1 để thấy bài mới.
  const refresh = useContext(RefreshContext)
  const [seen, setSeen] = useState(refresh)
  if (seen !== refresh) {
    setSeen(refresh)
    setPage(1)
  }
  const feed = useApi<Page<FeedPost>>(`/portal/feed?${query ? `${query}&` : ''}page=${page}&pageSize=${PAGE_SIZE}`, undefined, { keepPrevious: true })
  const items = feed.data?.items ?? []
  const total = feed.data?.total ?? 0
  return (
    // Giữ chỗ lúc chờ bài đầu tiên: khối bên dưới (điện thoại) không bị đẩy xuống khi bài về.
    <div className={feed.loading ? 'min-h-[100svh]' : ''}>
      <AsyncState loading={feed.loading} error={feed.error} refreshing={feed.refreshing} empty={items.length === 0} emptyText={emptyText} onRetry={feed.reload}>
        <div className="grid gap-3.5 max-sm:gap-0">
          {items
            .filter((post) => post.id !== skipId)
            .map((post) => (
              <PostCard key={post.id} post={post} onChanged={onChanged ?? feed.reload} />
            ))}
          <Pagination currentPage={page} totalPages={Math.max(1, Math.ceil(total / PAGE_SIZE))} onPageChange={setPage} />
        </div>
      </AsyncState>
    </div>
  )
}
