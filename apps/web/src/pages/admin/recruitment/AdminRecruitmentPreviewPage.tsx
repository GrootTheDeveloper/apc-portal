import { Link, useParams } from 'react-router-dom'
import { AsyncState } from '../../../components/AsyncState'
import { buttonClass } from '../../../components/buttonClass'
import { Seo } from '../../../components/Seo'
import { useApi } from '../../../hooks/useApi'
import { RecruitmentDetailContent } from '../../recruitment/detail/RecruitmentDetailPage'
import type { RecruitmentRound, RecruitmentRoundStatus } from '../../recruitment/types'

const STATUS_LABELS: Record<RecruitmentRoundStatus, string> = {
  DRAFT: 'Bản nháp',
  OPEN: 'Đang mở nhận đơn',
  CLOSED: 'Đã đóng nhận đơn',
  ARCHIVED: 'Đã lưu trữ',
}

export function AdminRecruitmentPreviewPage() {
  const { id } = useParams<{ id: string }>()
  // Reviewer item 20: Dùng đúng route preview của API
  const { data: round, loading, error, reload } = useApi<RecruitmentRound>(
    id ? `/admin/recruitment/${id}/preview` : null,
  )

  // Reviewer Item 20: Khi preview đợt DRAFT, giả lập như đang OPEN để admin xem trước được nút Ứng tuyển
  const previewRound = round && round.status === 'DRAFT'
    ? { ...round, status: 'OPEN' as const }
    : round

  // Reviewer Item 20: Không lồng thêm thẻ <main> vì bên trong RecruitmentDetailContent đã có <main>
  return (
    <AsyncState
      loading={loading}
      error={error}
      empty={!round}
      onRetry={reload}
      emptyText="Không tìm thấy đợt tuyển để xem trước."
    >
      {round && previewRound && (
        <>
          <Seo
            title={round.title}
            description={round.description.slice(0, 160)}
            path={`/admin/recruitment/${round.id}/preview`}
            robots="noindex, nofollow"
          />
          <div className="admin-note admin-note-gold flex flex-wrap items-center justify-between gap-2">
            <p>Bản xem trước. Trạng thái thực: {STATUS_LABELS[round.status]}.</p>
            <Link to={`/admin/recruitment/${round.id}/edit`} className={buttonClass('outline')}>
              Chỉnh sửa
            </Link>
          </div>
          <RecruitmentDetailContent round={previewRound} />
        </>
      )}
    </AsyncState>
  )
}
