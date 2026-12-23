import { describe, expect, it, vi } from 'vitest'

import { ApiError } from '../../../../lib/api'
import { memberNotes } from '../members.types'
import { moveMembers } from './moveMembers'

const member = (id: string, department: string | null = 'cu') => ({ id, fullName: `Bạn ${id}`, department: department ? { id: department, name: department, code: department } : null })
const failFor = (errors: Record<string, ApiError>) =>
  vi.fn(async (target: { id: string }) => {
    if (errors[target.id]) throw errors[target.id]
  })

describe('đổi ban nhiều bạn', () => {
  it('bỏ qua người đã ở ban đích, không gửi và không đếm', async () => {
    const move = failFor({})
    const progress = vi.fn()
    const result = await moveMembers([member('1'), member('2', 'moi'), member('3', null)], 'moi', move, progress)
    expect(result).toEqual({ done: 2, refused: [], left: [] })
    expect(move.mock.calls.map(([target]) => target.id)).toEqual(['1', '3'])
    expect(progress.mock.calls).toEqual([[1], [2]])
  })

  it('409 của một người không chặn người khác, và người đó không nằm trong nhóm chạy tiếp', async () => {
    const result = await moveMembers([member('1'), member('2'), member('3')], 'moi', failFor({ 2: new ApiError(409, 'conflict', 'Vừa có người sửa.') }))
    expect(result.done).toBe(2)
    expect(result.refused).toEqual([{ member: member('2'), message: 'Vừa có người sửa.' }])
    expect(result.left).toEqual([])
    expect(result.stopped).toBeUndefined()
  })

  it('lỗi chung thì dừng ngay ở người đầu tiên, giữ người chưa chạy', async () => {
    for (const error of [new ApiError(422, 'validation', 'Lý do ngắn quá.'), new ApiError(401, 'unauthenticated', 'x'), new ApiError(0, 'network', 'x'), new ApiError(500, 'internal', 'x')]) {
      const move = failFor({ 2: error })
      const result = await moveMembers([member('1'), member('2'), member('3')], 'moi', move)
      expect(result.done).toBe(1)
      expect(result.left.map(({ id }) => id)).toEqual(['2', '3'])
      expect(result.stopped).toBe(error)
      expect(move).toHaveBeenCalledTimes(2)
    }
  })
})

it('cột Tình trạng nói đủ điều cần để ý, bình thường thì trống', () => {
  const texts = (memberStatus: Parameters<typeof memberNotes>[0]['memberStatus'], accountStatus: Parameters<typeof memberNotes>[0]['accountStatus']) => memberNotes({ memberStatus, accountStatus }).map(({ text }) => text)
  expect(texts('ACTIVE', 'ACTIVE')).toEqual([])
  expect(texts('ACTIVE', 'PENDING_ACTIVATION')).toEqual(['Chưa đăng nhập lần nào'])
  expect(texts('ACTIVE', 'INACTIVE')).toEqual(['Tài khoản ngừng hoạt động'])
  expect(texts('PAUSED', 'LOCKED')).toEqual(['Tạm nghỉ', 'Tài khoản bị khóa'])
  // Rời CLB thì tài khoản luôn ngừng theo, nói một lần là đủ.
  expect(texts('LEFT', 'INACTIVE')).toHaveLength(1)
})
