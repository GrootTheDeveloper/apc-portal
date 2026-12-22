import { describe, expect, it } from 'vitest'

import { doneMessage, dueText, requesterLine } from './dataRequests'

const requester = { id: '1', fullName: 'Lê Thử', studentId: null, status: 'ACTIVE', memberStatus: 'ACTIVE' as const, avatarUrl: null, department: { name: 'Ban Truyền thông' } }

describe('requesterLine', () => {
  it('nói người gửi là ai với CLB', () => {
    expect(requesterLine({ requester, outsider: null })).toBe('Thành viên, Truyền thông')
    expect(requesterLine({ requester: { ...requester, memberStatus: 'ALUMNI', department: null }, outsider: null })).toBe('Cựu thành viên')
    expect(requesterLine({ requester: null, outsider: { kind: 'APPLICANT', status: 'REJECTED' } })).toBe('Đơn không nhận')
    expect(requesterLine({ requester: null, outsider: { kind: 'APPLICANT', status: 'NEW' } })).toBe('Đang nộp đơn')
    expect(requesterLine({ requester: null, outsider: { kind: 'GUEST', school: 'UMT' } })).toBe('Khách giữ chỗ, trường UMT')
    expect(requesterLine({ requester: null, outsider: { kind: 'GUEST', school: null } })).toBe('Khách giữ chỗ')
    expect(requesterLine({ requester: null, outsider: null })).toBe('Người ngoài CLB')
  })
})

describe('dueText', () => {
  it('đếm theo ngày Việt Nam, ba ngày cuối là gấp', () => {
    const now = new Date('2026-12-20T18:00:00Z') // 01:00 ngày 21 giờ Việt Nam
    expect(dueText('2026-12-23T01:00:00Z', now)).toEqual({ text: 'Còn 2 ngày', urgent: true })
    expect(dueText('2026-12-29T01:00:00Z', now)).toEqual({ text: 'Còn 8 ngày', urgent: false })
    expect(dueText('2026-12-21T01:00:00Z', now)).toEqual({ text: 'Hạn hôm nay', urgent: true })
    expect(dueText('2026-12-19T01:00:00Z', now)).toEqual({ text: 'Quá hạn 2 ngày', urgent: true })
  })
})

describe('doneMessage', () => {
  it('gọi tên, nói đúng việc đã làm', () => {
    expect(doneMessage('Lê Quang Huy', { type: 'DELETION', exportFile: null })).toBe('Chào Huy, tụi mình đã xóa dữ liệu của bạn trong APC Portal rồi. Nếu bạn cần thêm gì thì cứ nhắn lại cho tụi mình nhé.')
    expect(doneMessage('Huy', { type: 'EXPORT', exportFile: null })).toContain('không thấy dữ liệu nào')
  })
})
