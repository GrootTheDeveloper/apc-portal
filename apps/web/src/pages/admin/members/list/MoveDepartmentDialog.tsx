import { useState } from 'react'

import { ConfirmDialog } from '../../../../components/ConfirmDialog'
import { inputClass, labelClass } from '../../../../components/formClass'
import { api, ApiError } from '../../../../lib/api'
import type { MemberListItem } from '../members.types'
import { moveMembers, type MoveResult } from './moveMembers'

type MoveDepartmentDialogProps = {
  /** các bạn lúc mở hộp: giữ nguyên `updatedAt` đã thấy, để ai vừa được người khác sửa thì API báo 409 thay vì ghi đè */
  members: readonly MemberListItem[]
  departments: readonly { id: string; name: string }[]
  /** sau mỗi lượt chạy, kể cả lượt dừng giữa chừng */
  onMoved: (result: MoveResult<MemberListItem>) => void
  onClose: () => void
}

/** Hộp đổi ban cho nhiều bạn. Chỉ vẽ khi mở. Lượt chạy bị dừng (mất mạng, sai lý do) thì bấm lại chỉ chạy tiếp các bạn còn lại. */
export function MoveDepartmentDialog({ members, departments, onMoved, onClose }: MoveDepartmentDialogProps) {
  const [queue, setQueue] = useState(members)
  const [departmentId, setDepartmentId] = useState('')
  const [progress, setProgress] = useState(0)
  const leaders = queue.filter((member) => member.roles.some(({ role, departmentId: managed }) => role === 'DEPARTMENT_MANAGER' && managed === member.department?.id))

  async function run(reason: string) {
    if (!departmentId) throw new ApiError(0, 'missing', 'Bạn chọn ban mới trước nhé.')
    setProgress(0)
    const result = await moveMembers(queue, departmentId, (member) => api(`/admin/members/${member.id}`, { method: 'PATCH', body: { departmentId, reason, updatedAt: member.updatedAt } }), setProgress)
    onMoved(result)
    if (!result.stopped) return
    setQueue(result.left)
    // Sai ô (422) thì để hộp gắn lỗi vào ô Lý do.
    if (result.stopped.status === 422) throw result.stopped
    throw new ApiError(result.stopped.status, result.stopped.code, `${result.stopped.message} Tụi mình đã đổi xong ${result.done} bạn, bạn bấm lại để đổi tiếp ${result.left.length} bạn còn lại nhé.`)
  }

  return (
    <ConfirmDialog
      open
      title={`Đổi ban cho ${queue.length} bạn?`}
      description={
        <>
          {leaders.length > 0 ? (
            <p>{new Intl.ListFormat('vi').format(leaders.map((member) => member.fullName))} đang là trưởng ban, nên khi đổi sang ban khác sẽ thôi vai này. Nếu cần vai ở ban mới, bạn giao lại sau nhé.</p>
          ) : (
            <p>Các bạn này sẽ chuyển sang ban mới ngay sau khi bạn bấm đổi.</p>
          )}
          <label className={`${labelClass} mt-3`}>
            Ban mới
            <select className={inputClass} value={departmentId} onChange={(event) => setDepartmentId(event.target.value)}>
              <option value="">Bạn chọn ban giúp nhé</option>
              {departments.map((department) => (
                <option key={department.id} value={department.id}>
                  {department.name}
                </option>
              ))}
            </select>
          </label>
          <p role="status" className="mt-2 font-bold empty:hidden">
            {progress > 0 && `Đã đổi ${progress} trên ${queue.length} bạn`}
          </p>
        </>
      }
      confirmLabel={`Đổi ban cho ${queue.length} bạn`}
      onConfirm={({ reason }) => run(reason)}
      onClose={onClose}
    />
  )
}
