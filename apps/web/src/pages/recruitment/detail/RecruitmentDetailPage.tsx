import { Link, Navigate, useParams } from 'react-router-dom'

import { AsyncState } from '../../../components/AsyncState'
import { Icon } from '../../../components/Icon'
import { Seo } from '../../../components/Seo'
import { useApi } from '../../../hooks/useApi'
import { useSiteContext } from '../../../layouts/siteData'
import { roundPhase } from '../roundPhase'
import type { RecruitmentRound } from '../types'
import { RecruitmentDetailContent } from './RecruitmentDetailContent'

/** Trang của một đợt tuyển, cùng nội dung với trang Gia nhập APC nhưng theo đúng đợt đó. */
export function RecruitmentDetailPage() {
  const { slug } = useParams<{ slug: string }>()
  const { data: round, loading, error, reload } = useApi<RecruitmentRound>(slug ? `/public/recruitment-rounds/${slug}` : null)
  const { round: open, about } = useSiteContext()
  // Link của đợt đã cất, hoặc đợt cũ trong khi có đợt đang nhận đơn: đưa về trang Gia nhập APC.
  if (error?.status === 404 || (round && open && open.id !== round.id && roundPhase(round) === 'closed')) return <Navigate to="/recruitment" replace />

  return (
    <AsyncState loading={loading} error={error} empty={!round} onRetry={reload}>
      {round && (
        <>
          <Seo title={round.title} description={round.description} path={`/recruitment/${round.slug}`} />
          <RecruitmentDetailContent
            round={round}
            about={about}
            back={
              <Link data-back to="/recruitment" className="mb-1 inline-flex min-h-11 items-center gap-1.5 font-extrabold text-paper hover:text-apc-gold-soft">
                <Icon name="arrow_back" className="text-[20px]" />
                Gia nhập APC
              </Link>
            }
          />
        </>
      )}
    </AsyncState>
  )
}
