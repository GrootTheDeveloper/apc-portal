import { useState } from 'react'

import { pillClass } from '../../../components/buttonClass'
import { ConfirmDialog } from '../../../components/ConfirmDialog'
import { useToast } from '../../../hooks/useToast'
import { moveApplications, type MoveDialogProps } from './applicationMoves'

export type Decision = 'ACCEPT' | 'WAITLIST' | 'REJECT'

const DECISIONS = {
  ACCEPT: { label: 'Nhận', status: 'ACCEPTED' },
  WAITLIST: { label: 'Dự bị', status: 'WAITLISTED' },
  REJECT: { label: 'Không nhận', status: 'REJECTED' },
} as const

/** Chốt kết quả cho một hoặc nhiều bạn và báo luôn bằng email. Có `decision` thì đã chọn sẵn, không hỏi lại. */
export function DecisionDialog({ decision: preset, roundId, applications, onDone, onClose, onReload }: MoveDialogProps & { decision?: Decision | undefined }) {
  const toast = useToast()
  const [decision, setDecision] = useState<Decision>(preset ?? 'ACCEPT')
  const { label, status } = DECISIONS[decision]
  const count = applications.length
  const who = count === 1 ? applications[0]!.applicantName : `${count} bạn`
  return (
    <ConfirmDialog
      open
      danger={decision === 'REJECT'}
      title={preset ? `${label} ${who}?` : `Chốt kết quả cho ${who}`}
      description={
        <>
          {!preset && (
            <div role="group" aria-label="Kết quả" className="mb-3 flex flex-wrap gap-2">
              {(Object.keys(DECISIONS) as Decision[]).map((key) => (
                <button key={key} type="button" aria-pressed={decision === key} className={pillClass(decision === key)} onClick={() => setDecision(key)}>
                  {DECISIONS[key].label}
                </button>
              ))}
            </div>
          )}
          <p>{count === 1 ? 'Bạn ấy' : 'Các bạn ấy'} sẽ nhận email báo kết quả ngay, nên bạn xem lại giúp tụi mình trước khi bấm nhé.</p>
        </>
      }
      confirmLabel={count === 1 ? `${label} và báo ngay` : `${label} và báo ${count} bạn`}
      reason="none"
      onConfirm={async () => {
        const failed = await moveApplications(roundId, applications, status)
        toast(failed.length === 0 ? `Đã báo kết quả cho ${who}` : `Đã báo ${count - failed.length} bạn, còn ${failed.length} đơn chưa báo được`)
        onDone(failed)
      }}
      onClose={onClose}
      onReload={onReload}
    />
  )
}
