import { MascotState } from '../../../components/MascotState'
import { RecruitmentHead } from './RecruitmentHead'
import type { RecruitmentTabProps } from './recruitmentPath'

/** Tab Phỏng vấn: lịch hẹn của đợt. */
export function InterviewsTab(_props: RecruitmentTabProps) {
  return (
    <>
      <RecruitmentHead />
      <MascotState kind="updating" title="Lịch phỏng vấn sẽ nằm ở đây" text="Tụi mình đang làm phần này. Trong lúc chờ, bạn mời phỏng vấn ở tab Xét đơn nhé." />
    </>
  )
}
