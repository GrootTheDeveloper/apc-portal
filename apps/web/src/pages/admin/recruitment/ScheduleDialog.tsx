import { ConfirmDialog } from '../../../components/ConfirmDialog'
import { useToast } from '../../../hooks/useToast'
import { moveApplications, type MoveDialogProps } from './applicationMoves'

/** Mời một hoặc nhiều bạn phỏng vấn. */
export function ScheduleDialog({ roundId, applications, onDone, onClose, onReload }: MoveDialogProps) {
  const toast = useToast()
  const count = applications.length
  const who = count === 1 ? applications[0]!.applicantName : `${count} bạn`
  return (
    <ConfirmDialog
      open
      title={`Mời ${who} phỏng vấn?`}
      description={`${count === 1 ? 'Bạn ấy' : 'Các bạn ấy'} sẽ nhận email báo được mời phỏng vấn. Bạn nhắn thêm giờ hẹn giúp tụi mình nhé.`}
      confirmLabel={count === 1 ? 'Mời phỏng vấn' : `Mời ${count} bạn`}
      reason="none"
      onConfirm={async () => {
        const failed = await moveApplications(roundId, applications, 'INTERVIEW')
        toast(failed.length === 0 ? `Đã mời ${who} phỏng vấn` : `Đã mời ${count - failed.length} bạn, còn ${failed.length} đơn chưa mời được`)
        onDone(failed)
      }}
      onClose={onClose}
      onReload={onReload}
    />
  )
}
