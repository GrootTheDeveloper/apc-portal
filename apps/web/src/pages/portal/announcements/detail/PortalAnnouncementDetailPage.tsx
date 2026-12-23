import { Link, useParams } from 'react-router-dom'

import { AdminPanel } from '../../../../components/AdminPanel'
import { AsyncState } from '../../../../components/AsyncState'
import { Icon } from '../../../../components/Icon'
import { PostContent } from '../../../../components/PostContent'
import { Seo } from '../../../../components/Seo'
import { useApi } from '../../../../hooks/useApi'
import { formatDate } from '../../../../lib/format'
import { uploadedImage } from '../../../../lib/image'
import { NotFound } from '../../../NotFound'
import { fileSrc, type PortalAnnouncementDetail } from '../types'

/** Chi tiết thông báo nội bộ trong portal (C5). Bài không thuộc phạm vi người dùng thì API trả 404 (docs/02 §12). */
export function PortalAnnouncementDetailPage() {
  const { id } = useParams<{ id: string }>()
  const { data: item, loading, error, reload } = useApi<PortalAnnouncementDetail>(
    id ? `/portal/announcements/${id}` : null,
  )

  if (!id || error?.status === 404) {
    return <NotFound compact home="/portal/announcements" />
  }

  const thumbnail = fileSrc(item?.thumbnailUrl ?? null)

  return (
    <main>
      <Link to="/portal/announcements" className="mb-1 inline-flex min-h-11 items-center gap-1.5 font-extrabold text-apc-blue">
        <Icon name="arrow_back" className="text-[20px]" />
        Thông báo nội bộ
      </Link>
      <AsyncState loading={loading} error={error} empty={false} onRetry={reload}>
        {item && (
          <article>
            <Seo title={item.title} robots="noindex, nofollow" path={`/portal/announcements/${id}`} />
            <AdminPanel
              filters={
                <>
                  <h1 className="admin-title">{item.title}</h1>
                  <span className="admin-badge self-center">{item.category}</span>
                  {item.publishedAt && <span className="self-center text-muted">{formatDate(item.publishedAt)}</span>}
                </>
              }
            >
              <div className="admin-body flex flex-col gap-3 leading-relaxed">
                <p className="font-bold">{item.summary}</p>
                {thumbnail && <img alt="" width={426} height={240} className="aspect-video w-full max-w-[426px] rounded-md object-contain object-left" {...uploadedImage(thumbnail, '426px')} />}
                <PostContent content={item.content} />
              </div>
            </AdminPanel>
          </article>
        )}
      </AsyncState>
    </main>
  )
}
