import { describe, expect, it } from 'vitest'

import { applicationState, handedOver, mapUrl, ticketState, timeChange } from './states'
import type { ApplicationResult } from './types'

const now = new Date('2026-12-20T05:00:00Z')
const app = (data: Partial<ApplicationResult>) => applicationState({ status: 'NEW', interview: null, offerReply: null, replyDueAt: null, ...data }, now)
const interview = (startAt: string, endAt: string) => ({ startAt, endAt, mode: 'ONLINE' as const, location: null, onlineUrl: null, interviewers: [] })

describe('applicationState', () => {
  it('đang đọc, chờ hẹn, có hẹn, nói chuyện xong', () => {
    expect(app({})).toBe('reading')
    expect(app({ status: 'REVIEWING' })).toBe('reading')
    expect(app({ status: 'INTERVIEW' })).toBe('invited')
    expect(app({ status: 'INTERVIEW', interview: interview('2026-12-20T04:50:00Z', '2026-12-20T05:20:00Z') })).toBe('interview')
    expect(app({ status: 'INTERVIEW', interview: interview('2026-12-20T04:00:00Z', '2026-12-20T04:30:00Z') })).toBe('interviewed')
  })

  it('được nhận: chờ trả lời, quá hạn, đã trả lời thì hạn không còn nghĩa', () => {
    expect(app({ status: 'ACCEPTED' })).toBe('accepted')
    expect(app({ status: 'ACCEPTED', replyDueAt: '2026-12-21T00:00:00Z' })).toBe('accepted')
    expect(app({ status: 'ACCEPTED', replyDueAt: '2026-12-19T00:00:00Z' })).toBe('expired')
    expect(app({ status: 'ACCEPTED', replyDueAt: '2026-12-19T00:00:00Z', offerReply: 'JOIN' })).toBe('joined')
    expect(app({ status: 'ACCEPTED', offerReply: 'DECLINE' })).toBe('declined')
  })
})

it('ticketState: buổi hủy đứng trước, rồi tới chỗ đã hủy, rồi buổi đã qua', () => {
  const ticket = (status: 'REGISTERED' | 'CANCELLED', eventStatus: 'PUBLISHED' | 'CANCELLED' | 'ENDED', endAt = '2026-12-21T00:00:00Z', postponedAt: string | null = null, cancelReason: string | null = null) =>
    ticketState({ status, event: { status: eventStatus, endAt, postponedAt, cancelReason } }, now)
  expect(ticket('REGISTERED', 'PUBLISHED')).toBe('seated')
  expect(ticket('REGISTERED', 'PUBLISHED', '2026-12-19T00:00:00Z')).toBe('past')
  expect(ticket('REGISTERED', 'PUBLISHED', '2026-12-19T00:00:00Z', '2026-12-18T00:00:00Z')).toBe('seated')
  expect(ticket('REGISTERED', 'ENDED')).toBe('past')
  expect(ticket('CANCELLED', 'ENDED')).toBe('cancelled')
  expect(ticket('CANCELLED', 'CANCELLED')).toBe('eventCancelled')
  // Đã hủy rồi lưu trữ.
  expect(ticket('REGISTERED', 'ENDED', undefined, null, 'Phòng trùng lịch')).toBe('eventCancelled')
})

it('timeChange nói trễ hay sớm bao lâu, khác ngày thì ghi ngày', () => {
  expect(timeChange(null, '2026-12-25T12:00:00Z')).toBeNull()
  expect(timeChange('2026-12-25T11:30:00Z', '2026-12-25T12:00:00Z')).toBe('Giờ mới là 19:00, trễ hơn 30 phút')
  expect(timeChange('2026-12-25T12:00:00Z', '2026-12-25T10:30:00Z')).toBe('Giờ mới là 17:30, sớm hơn 1 giờ 30 phút')
  // 23:30 ngày 24 sang 00:30 ngày 25 giờ Việt Nam: chỉ cách một giờ nhưng đã khác ngày.
  expect(timeChange('2026-12-24T16:30:00Z', '2026-12-24T17:30:00Z')).toBe('Buổi dời sang 00:30 thứ Sáu 25/12')
})

it('mapUrl tìm trường khi nơi hẹn là phòng học, tìm đúng tên khi là quán', () => {
  expect(decodeURIComponent(mapUrl('Phòng 502'))).toContain('Trường+Đại+học')
  expect(decodeURIComponent(mapUrl('Quán Góc Sân'))).toContain('Quán+Góc+Sân')
})

it('mã và email trong lịch sử của tab chỉ dùng được 30 phút, để người ngồi sau trên máy chung không mở được', () => {
  const mine = { email: 'an@st.umt.edu.vn', code: '7K2F9MXD3HQ8' }
  const at = now.getTime()
  const minutes = (value: number) => at + value * 60_000
  expect(handedOver(null, at)).toBeNull()
  expect(handedOver({ reminder: {} }, at)).toBeNull()
  // Vừa được trang khác đưa sang thì chưa có giờ.
  expect(handedOver(mine, at)).toEqual({ ...mine, at, fresh: true })
  expect(handedOver({ ...mine, at }, minutes(29))).toEqual({ ...mine, at, fresh: false })
  expect(handedOver({ ...mine, at }, minutes(31))).toBe('expired')
})
