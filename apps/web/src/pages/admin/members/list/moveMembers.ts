import { ApiError } from '../../../../lib/api'
import type { MemberListItem } from '../members.types'

type Member = Pick<MemberListItem, 'id' | 'fullName' | 'department'>

export type MoveResult<T> = {
  /** số bạn vừa đổi xong */
  done: number
  /** các bạn API từ chối (người khác vừa sửa, đã có vai không đổi được…): phải xem lại rồi mới chọn lại, không tự chạy tiếp */
  refused: { member: T; message: string }[]
  /** các bạn chưa chạy tới, khi `stopped` làm cả lượt dừng lại */
  left: T[]
  stopped?: ApiError
}

/**
 * Đổi ban lần lượt từng bạn. Bạn nào đã ở ban đích thì bỏ qua, không gửi và không đếm. Lỗi của riêng một người (403, 404, 409)
 * thì ghi lại rồi đi tiếp; lỗi chung của cả lượt (sai lý do, hết phiên, mất mạng, máy chủ hỏng) thì dừng ngay.
 */
export async function moveMembers<T extends Member>(members: readonly T[], departmentId: string, move: (member: T) => Promise<unknown>, onProgress: (done: number) => void = () => {}): Promise<MoveResult<T>> {
  const queue = members.filter((member) => member.department?.id !== departmentId)
  const result: MoveResult<T> = { done: 0, refused: [], left: [] }
  for (const [index, member] of queue.entries()) {
    try {
      await move(member)
      result.done += 1
      onProgress(result.done)
    } catch (caught) {
      const error = caught instanceof ApiError ? caught : new ApiError(0, 'unknown', 'Tụi mình chưa đổi được. Bạn thử lại giúp nhé.')
      if (![403, 404, 409].includes(error.status)) return { ...result, left: queue.slice(index), stopped: error }
      result.refused.push({ member, message: error.message })
    }
  }
  return result
}
