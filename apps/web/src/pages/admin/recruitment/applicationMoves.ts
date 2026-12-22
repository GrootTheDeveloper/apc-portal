import { api } from '../../../lib/api'
import type { ApplicationListItem, ApplicationStatus } from '../../recruitment/types'

/** Phần của đơn mà các hộp hẹn, chốt cần; `updatedAt` để máy chủ biết đơn vừa có người khác sửa. */
export type MovableApplication = Pick<ApplicationListItem, 'id' | 'applicantName' | 'updatedAt' | 'desiredDepartmentId' | 'desiredDepartment' | 'replyDueAt'>

export type MoveDialogProps = {
  roundId: string
  applications: readonly MovableApplication[]
  /** `failed`: id các đơn chưa chuyển được */
  onDone: (failed: string[]) => void
  onClose: () => void
  /** đơn vừa có người khác sửa: tải lại */
  onReload: () => void
}

/** Chuyển từng đơn một, trả về id các đơn chưa chuyển được để giữ dấu chọn. Không đơn nào chuyển được thì ném lỗi. */
export async function moveApplications(roundId: string, applications: readonly MovableApplication[], status: ApplicationStatus): Promise<string[]> {
  const failed: string[] = []
  let failure: unknown
  for (const { id, updatedAt } of applications) {
    try {
      await api(`/admin/recruitment/${roundId}/applications/${id}/status`, { body: { status, updatedAt } })
    } catch (error) {
      failed.push(id)
      failure = error
    }
  }
  if (failed.length === applications.length) throw failure
  return failed
}
