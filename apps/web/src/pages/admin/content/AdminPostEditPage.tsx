import { Link, useParams } from 'react-router-dom'

import { AsyncState } from '../../../components/AsyncState'
import { buttonClass } from '../../../components/buttonClass'
import { MascotState } from '../../../components/MascotState'
import { useApi } from '../../../hooks/useApi'
import { PostEditor } from './PostEditor'
import { type AdminPostDetail, restoreDaysLeft } from './postTypes'

/** PAGE-MGT-CMS-03: viết tiếp, duyệt hoặc sửa một bài. */
export function AdminPostEditPage() {
  const { id } = useParams<{ id: string }>()
  const { data: post, loading, error, reload } = useApi<AdminPostDetail>(id ? `/admin/content/posts/${id}` : null)
  const archived = post?.status === 'ARCHIVED'
  const restorable = archived && post.canPublish && restoreDaysLeft(post.archivedAt) > 0
  return (
    <main>
      <AsyncState loading={loading} skeleton="record" error={error} empty={false} onRetry={reload}>
        {post?.canEdit ? (
          <PostEditor key={post.id} post={post} />
        ) : (
          post && (
            <>
              <h1 className="mb-3 font-display text-[27px] font-extrabold leading-tight">{post.title}</h1>
              <MascotState
                kind="denied"
                title={archived ? 'Bài này đang được cất' : 'Bài này đã lên web rồi'}
                text={restorable ? 'Bạn khôi phục bài ở mục Đã cất rồi sửa tiếp nhé.' : 'Bạn cần sửa gì thì nhắn Ban Chủ nhiệm giúp tụi mình nhé.'}
                action={
                  <Link to={archived ? '/admin/content/posts?view=archived' : `/admin/content/posts/${post.id}/preview`} className={buttonClass('blue')}>
                    {archived ? 'Mở mục Đã cất' : 'Xem bài'}
                  </Link>
                }
              />
            </>
          )
        )}
      </AsyncState>
    </main>
  )
}
