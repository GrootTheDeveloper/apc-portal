import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'

import { AdminModal, ModalTitle } from '../../../../components/AdminModal'
import { buttonClass } from '../../../../components/buttonClass'
import { Icon } from '../../../../components/Icon'
import { formatDayMonth } from '../../../../lib/format'
import type { InterviewItem } from '../../../recruitment/types'
import { cohortLabel, departmentLabel } from '../board'
import { sheetsSummary } from './interviewText'
import { Sheets } from './Sheets'

type SheetsDialogProps = {
  roundId: string
  interview: InterviewItem
  viewerId: string | undefined
  /** nút chốt, chỉ Ban Chủ nhiệm có */
  decide: ReactNode
  onClose: () => void
}

/** Phiếu của một bạn đã phỏng vấn. */
export function SheetsDialog({ roundId, interview, viewerId, decide, onClose }: SheetsDialogProps) {
  const { application, assessments } = interview
  const waiting = assessments.some(({ interviewerId, submittedAt }) => interviewerId === viewerId && !submittedAt)
  const path = `/admin/recruitment/${roundId}/applications/${application.id}`
  return (
    <AdminModal narrow title={application.applicantName} onClose={onClose}>
      <ModalTitle note={[cohortLabel(application.cohort), application.desiredDepartment ? `ban ${departmentLabel(application.desiredDepartment)}` : 'chưa chọn ban', `gặp ngày ${formatDayMonth(interview.startAt)}`].filter(Boolean).join(', ')}>{application.applicantName}</ModalTitle>
      <div className="grid gap-3.5 px-1 pb-4 sm:px-2">
        {assessments.length > 0 && <Sheets sheets={assessments} className={assessments.length > 1 ? 'sm:grid-cols-2' : ''} />}
        <p>{sheetsSummary(assessments, viewerId)}</p>
      </div>
      <div className="admin-actions">
        <Link to={path} className={buttonClass(waiting ? 'primary' : 'outline')}>
          <Icon name={waiting ? 'edit_note' : 'description'} className="text-[20px]" />
          {waiting ? 'Ghi phiếu' : 'Xem đơn'}
        </Link>
        {!waiting && decide}
      </div>
    </AdminModal>
  )
}
