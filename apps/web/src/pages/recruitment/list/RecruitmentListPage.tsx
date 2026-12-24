import { AsyncState } from '../../../components/AsyncState'
import { Seo } from '../../../components/Seo'
import { useSiteContext } from '../../../layouts/siteData'
import { RecruitmentDetailContent } from '../detail/RecruitmentDetailContent'
import { roundPhase, sortRounds } from '../roundPhase'

/** Trang Gia nhập APC: giới thiệu đợt đang mở, không có thì đợt sắp mở, không có nữa thì nội dung chung. */
export function RecruitmentListPage() {
  const { rounds, about } = useSiteContext()
  const { data, loading, error, reload } = rounds
  const latest = sortRounds(data?.items ?? [])[0]
  const closed = latest && roundPhase(latest) === 'closed'

  return (
    <>
      <Seo title="Gia nhập APC" description="Các mốc của đợt tuyển, những ban nhận người và cách nộp đơn vào APC." path="/recruitment" />
      <AsyncState loading={loading} error={error} empty={false} onRetry={reload}>
        <RecruitmentDetailContent round={(!closed && latest) || null} last={closed ? latest : undefined} about={about} />
      </AsyncState>
    </>
  )
}
