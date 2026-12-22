import { Link, useLocation, useParams } from 'react-router-dom'

import { AsyncState } from '../../../components/AsyncState'
import { Icon } from '../../../components/Icon'
import { JoinStrip } from '../../../components/JoinBand'
import { Seo } from '../../../components/Seo'
import { useApi } from '../../../hooks/useApi'
import { useSiteContext } from '../../../layouts/siteData'
import { projectImage } from '../../../lib/project'
import { NotFound } from '../../NotFound'
import type { ProjectDetail } from '../types'
import { ProjectArticle } from './ProjectArticle'

const BAND = { lead: 'Bạn muốn cùng làm dự án?', mark: 'Gia nhập APC cùng tụi mình.', image: 'nang_chi', width: 620, height: 640 }

/** Trang của một dự án. */
export function ProjectDetailPage() {
  const { slug } = useParams<{ slug: string }>()
  const from = (useLocation().state as { from?: string } | null)?.from
  const { round } = useSiteContext()
  const { data: item, loading, error, reload } = useApi<ProjectDetail>(slug ? `/public/projects/${slug}` : null)

  // Dự án không tồn tại hoặc chưa công bố đều trả 404 (docs/02 §12)
  if (!slug || error?.status === 404) return <NotFound />

  return (
    <>
      <main>
        <AsyncState loading={loading} skeleton="record" error={error} empty={false} onRetry={reload}>
          {item && (
            <>
              <Seo
                title={item.title}
                description={item.summary}
                path={`/projects/${slug}`}
                imageUrl={projectImage(item.thumbnailUrl)}
              />
              <ProjectArticle
                key={slug}
                item={item}
                back={
                  <Link to={from ?? '/projects'} className="inline-flex min-h-11 items-center gap-1.5 font-extrabold hover:underline">
                    <Icon name="arrow_back" className="text-[20px]" />
                    {from ? 'Kết quả tìm kiếm' : 'Dự án'}
                  </Link>
                }
              />
            </>
          )}
        </AsyncState>
      </main>
      {item && <JoinStrip band={BAND} round={round} />}
    </>
  )
}
