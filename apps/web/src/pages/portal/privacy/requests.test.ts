import { describe, expect, it } from 'vitest'

import { dueText, requestTitle, stepsOf } from './requests'

describe('yêu cầu về dữ liệu của mình', () => {
  it('tên yêu cầu nêu mục cần sửa', () => {
    const title = (reason: string) => requestTitle({ type: 'CORRECTION', reason })
    expect(title('Mục cần sửa: MSSV\nThông tin đúng: 20230112')).toBe('Yêu cầu sửa MSSV')
    expect(title('Mục cần sửa: Họ tên\nThông tin đúng: A')).toBe('Yêu cầu sửa họ tên')
    expect(title('Mục cần sửa: Thông tin khác\nThông tin đúng: A')).toBe('Yêu cầu sửa thông tin')
    expect(title('viết tự do từ trước')).toBe('Yêu cầu sửa thông tin')
  })

  it('hạn còn lại theo ngày Việt Nam, trễ thì nói thật', () => {
    const now = new Date('2026-12-22T10:00:00Z')
    const due = (dueAt: string, status: 'NEW' | 'COMPLETED' = 'NEW') => dueText({ status, dueAt }, now)
    expect(due('2026-12-30T01:00:00Z')).toBe('Còn 8 ngày')
    expect(due('2026-12-22T16:00:00Z')).toBe('Hẹn xong hôm nay')
    expect(due('2026-12-20T16:00:00Z')).toBe('Tụi mình đang trễ hẹn')
    expect(due('2026-12-30T01:00:00Z', 'COMPLETED')).toBeNull()
  })

  it('số bước đã qua theo trạng thái', () => {
    const at = (status: 'NEW' | 'PROCESSING' | 'COMPLETED' | 'REJECTED') => stepsOf({ status, createdAt: '2026-12-20T05:00:00Z' })
    expect(at('PROCESSING')).toEqual({ steps: ['Đã gửi 20/12', 'Đang xác minh', 'Đã xong'], reached: 2 })
    expect([at('NEW').reached, at('COMPLETED').reached, at('REJECTED').steps[2]]).toEqual([1, 3, 'Chưa làm được'])
  })
})
