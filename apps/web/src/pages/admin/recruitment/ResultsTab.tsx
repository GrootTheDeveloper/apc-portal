import { MascotState } from '../../../components/MascotState'
import { RecruitmentHead } from './RecruitmentHead'
import type { RecruitmentTabProps } from './recruitmentPath'

/** Tab Báo kết quả: các bạn đã chốt, đã báo hay chưa, trả lời thế nào. */
export function ResultsTab(_props: RecruitmentTabProps) {
  return (
    <>
      <RecruitmentHead />
      <MascotState kind="updating" title="Phần báo kết quả sẽ nằm ở đây" text="Tụi mình đang làm phần này. Trong lúc chờ, bạn chốt và báo kết quả ngay trong từng đơn nhé." />
    </>
  )
}
