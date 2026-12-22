import { describe, expect, it } from 'vitest'

import type { ApplicationListItem } from '../../recruitment/types'
import { awaitingDecision, canOffer, defaultDepartment, groupResults, nextStep, openSeats, resultLabel } from './results'

const NOW = new Date('2030-01-04T10:00:00Z')
const before = '2030-01-03T10:00:00Z'
const after = '2030-01-05T10:00:00Z'
const dept = (id: string) => ({ id, name: `Ban ${id}`, code: id })
const item = (data: Partial<ApplicationListItem>) =>
  ({ id: 'a', applicantName: 'Nguyễn Minh Anh', status: 'INTERVIEW', decision: null, offerReply: null, resultNotifiedAt: null, replyDueAt: null, decidedAt: null, convertedUserId: null, interview: null, decidedDepartment: null, desiredDepartment: null, ...data }) as ApplicationListItem

describe('việc kế tiếp', () => {
  const accepted = { status: 'ACCEPTED', decision: 'ACCEPT', resultNotifiedAt: before } as const
  it.each([
    ['chưa báo thì nhắn', { decision: 'ACCEPT' }, 'message'],
    ['không nhận, đã báo thì xong', { decision: 'REJECT', status: 'REJECTED', resultNotifiedAt: before }, 'done'],
    ['đồng ý thì tạo tài khoản', { ...accepted, offerReply: 'JOIN' }, 'account'],
    ['đã có tài khoản', { ...accepted, offerReply: 'JOIN', convertedUserId: 'u' }, 'hasAccount'],
    ['từ chối', { ...accepted, offerReply: 'DECLINE' }, 'declined'],
    ['chưa trả lời, còn hạn', { ...accepted, replyDueAt: after }, 'remind'],
    ['chưa trả lời, quá hạn riêng', { ...accepted, replyDueAt: before }, 'overdue'],
  ] as const)('%s', (_, data, expected) => {
    expect(nextStep(item(data), after, NOW)).toBe(expected)
  })
  it('đơn không có hạn riêng thì theo hạn của đợt', () => {
    expect(nextStep(item(accepted), before, NOW)).toBe('overdue')
    expect(nextStep(item(accepted), null, NOW)).toBe('remind')
  })
})

it('chia nhóm: chưa báo đứng trước, dự bị theo thứ tự chốt, bỏ đơn đã rút', () => {
  const groups = groupResults([
    item({ id: '1', decision: 'ACCEPT', resultNotifiedAt: before }),
    item({ id: '2', decision: 'ACCEPT' }),
    item({ id: '3', decision: 'WAITLIST', decidedAt: after }),
    item({ id: '4', decision: 'WAITLIST', decidedAt: before }),
    item({ id: '5', decision: 'REJECT', status: 'WITHDRAWN' }),
  ])
  expect(Object.values(groups).map((list) => list.map(({ id }) => id))).toEqual([['2', '1'], ['4', '3'], []])
})

it('chỗ trống: mỗi bạn từ chối một chỗ, đủ chỉ tiêu thì hết', () => {
  const items = [item({ status: 'ACCEPTED', decision: 'ACCEPT', offerReply: 'DECLINE' }), item({ decision: 'ACCEPT' })]
  expect(openSeats(items, 2)).toHaveLength(1)
  expect(openSeats(items, 1)).toHaveLength(0)
  expect(openSeats(items, null)).toHaveLength(1)
})

it('chờ chốt: đã qua giờ phỏng vấn, có tới, chưa có kết quả', () => {
  const met = (startAt: string, status = 'SCHEDULED') => ({ interview: { startAt, status } }) as Partial<ApplicationListItem>
  expect(awaitingDecision([item({ id: '1', ...met(before) }), item({ id: '2', ...met(after) }), item({ id: '3', ...met(before, 'NO_SHOW') }), item({ id: '4', ...met(before), decision: 'REJECT' })], NOW).map(({ id }) => id)).toEqual(['1'])
})

it('ban chọn sẵn, nhãn kết quả, và lúc nào báo nhận được', () => {
  expect(defaultDepartment({ decidedDepartment: null, desiredDepartment: dept('x') }, [dept('x')])).toBe('x')
  expect(defaultDepartment({ decidedDepartment: null, desiredDepartment: dept('y') }, [dept('x')])).toBe('')
  expect(resultLabel(item({ decision: 'ACCEPT', decidedDepartment: dept('Sự kiện') }))).toBe('Nhận, Sự kiện')
  expect(resultLabel(item({ decision: 'WAITLIST', decidedDepartment: dept('Sự kiện') }))).toBe('Dự bị')
  expect([canOffer({ firstMeetingAt: after, replyDueAt: after }, NOW), canOffer({ firstMeetingAt: after, replyDueAt: before }, NOW), canOffer({ firstMeetingAt: null }, NOW)]).toEqual([true, false, false])
})
