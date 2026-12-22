import { useState } from 'react'

import { Button } from '../../../../components/Button'
import type { ApplicationDetail } from '../../../recruitment/types'
import { AssessmentForm } from '../interviews/AssessmentForm'
import { Sheets } from '../interviews/Sheets'
import { sheetsSummary } from '../interviews/interviewText'

type InterviewPanelProps = {
  app: ApplicationDetail
  interview: ApplicationDetail['interviews'][number]
  viewerId: string
  /** đơn chưa có kết quả nên phiếu còn ghi, sửa được */
  open: boolean
  onSaved: () => void
}

/** Cột giữa của đơn đang phỏng vấn: phiếu để ghi, ghi xong thì thấy phiếu của mọi người. Màn hẹp ghi phiếu ở hộp riêng. */
export function InterviewPanel({ app, interview, viewerId, open, onSaved }: InterviewPanelProps) {
  const [editing, setEditing] = useState(false)
  const mine = interview.assessments.find(({ interviewerId }) => interviewerId === viewerId)
  const writing = open && !!mine && !mine.submittedAt
  const summary = open && !writing ? sheetsSummary(interview.assessments, viewerId) : ''

  if (writing || (editing && open)) {
    return (
      <section aria-label="Phiếu của bạn" className={`min-w-0 rounded-xl p-3.5 shadow-[inset_0_0_0_2px_#1568C9] ${writing ? 'max-lg:hidden' : ''}`}>
        <h2 className="font-display text-[18px] font-bold leading-tight">Phiếu của bạn</h2>
        <p className="mb-2 text-[14.5px] text-muted">Bạn ghi lại những gì đã hỏi nhé, câu nào chưa hỏi thì cứ bỏ trống.</p>
        <AssessmentForm
          app={app}
          interview={interview}
          viewerId={viewerId}
          onSaved={() => {
            setEditing(false)
            onSaved()
          }}
        />
        {editing && !writing && (
          <Button type="button" variant="text" onClick={() => setEditing(false)}>
            Quay lại
          </Button>
        )}
      </section>
    )
  }
  return (
    <section aria-label="Phiếu phỏng vấn" className="min-w-0">
      <h2 className="mb-2 font-display text-[18px] font-bold leading-tight">Phiếu phỏng vấn</h2>
      <Sheets sheets={interview.assessments} questions={app.recruitmentRound.interviewQuestions} />
      {summary && <p className="mt-2">{summary}</p>}
      {open && mine && (
        <Button type="button" variant="text" onClick={() => setEditing(true)}>
          Sửa phiếu của bạn
        </Button>
      )}
    </section>
  )
}
