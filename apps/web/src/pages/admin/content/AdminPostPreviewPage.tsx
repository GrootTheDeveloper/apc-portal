import { Link, useParams } from 'react-router-dom'

import { AsyncState } from '../../../components/AsyncState'
import { buttonClass } from '../../../components/buttonClass'
import { Seo } from '../../../components/Seo'
import { useApi } from '../../../hooks/useApi'
import { NewsArticle } from '../../news/detail/NewsArticle'
import type { AdminPostDetail } from './postTypes'

/** PAGE-MGT-CMS-04: xem bài như khách sẽ thấy, kể cả phần đang sửa chưa đưa lên web. */
export function AdminPostPreviewPage() {
  const { id } = useParams<{ id: string }>()
  const { data: post, loading, error, reload } = useApi<AdminPostDetail>(id ? `/admin/content/posts/${id}` : null)
  return (
    <main>
      <AsyncState loading={loading} skeleton="record" error={error} empty={false} onRetry={reload}>
        {post && (
          <>
            <Seo title={`Xem trước: ${post.title}`} path={`/admin/content/posts/${post.id}/preview`} robots="noindex, nofollow" />
            <div className="admin-note admin-note-gold flex flex-wrap items-center justify-between gap-3">
              <p>{post.scope === 'INTERNAL' ? 'Đây là bản xem trước. Thông báo này chỉ thành viên đọc được.' : 'Đây là bản xem trước, khách đọc bài sẽ thấy như dưới đây.'}</p>
              {post.canEdit && (
                <Link to={`/admin/content/posts/${post.id}`} className={buttonClass('outline')}>
                  Sửa bài
                </Link>
              )}
            </div>
            <div className="-mx-4 lg:-mr-5">
              <NewsArticle item={post} />
            </div>
          </>
        )}
      </AsyncState>
    </main>
  )
}
