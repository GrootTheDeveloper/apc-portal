import { describe, expect, it } from 'vitest'

import type { InterviewItem, InterviewSheet } from '../../../recruitment/types'
import { clashGroups, clashMove, clashTitle, countdown, dayNote, freeSlot, groupByDay, inviteState, inviteValues, movedFrom, myShifts, sheetCount, sheetsSummary, shiftsTitle } from './interviewText'

// 23/12/2026 là thứ Tư, 17:50 giờ Việt Nam.
const now = new Date('2026-12-23T10:50:00Z')
const at = (day: number, time: string) => new Date(`2026-12-${day}T${time}:00+07:00`).toISOString()

const sheet = (id: string, recommendation: InterviewSheet['recommendation'] = null) =>
  ({ interviewerId: id, interviewer: { id, fullName: `Trần ${id}`, avatarUrl: null }, recommendation, submittedAt: recommendation && at(21, '19:00'), sealed: false, comment: null }) as InterviewItem['assessments'][number]
const slot = (id: string, startAt: string, data: Partial<InterviewItem> = {}) =>
  ({ id, startAt, endAt: new Date(Date.parse(startAt) + 30 * 60_000).toISOString(), mode: 'IN_PERSON', location: 'Phòng 503', onlineUrl: null, status: 'SCHEDULED', invitedAt: null, previousStartAt: null, rescheduleRequest: null, clash: null, assessments: [sheet('Minh Anh'), sheet('An Khang')], application: { id: `don-${id}`, applicantName: `Lê ${id}` }, ...data }) as InterviewItem
const clash = (ids: string[], freeAt: string, data = {}) => ({ with: ids, people: ['Nguyễn Minh Anh'], place: false, freeAt, ...data })

describe('lịch theo ngày', () => {
  it('xếp theo ngày Việt Nam, nói chỗ gặp một lần khi cả ngày cùng chỗ', () => {
    const late = slot('khuya', '2026-12-23T16:30:00Z')
    const next = slot('sau', '2026-12-23T17:30:00Z')
    expect(groupByDay([late, next]).map((day) => day.length)).toEqual([1, 1])
    const online = slot('a', at(23, '18:00'), { mode: 'ONLINE', location: null })
    expect(dayNote([online])).toEqual({ icon: 'videocam', text: 'Online, mỗi ca 30 phút' })
    expect(dayNote([late])?.text).toBe('Gặp tại Phòng 503')
    expect(dayNote([late], true)?.text).toBe('Đã xong, Phòng 503')
    expect(dayNote([online, late])).toBeNull()
  })

  it('gom ca trùng, gợi ý dời bạn chưa được nhắn sang giờ rảnh', () => {
    const han = slot('Hân', at(23, '18:00'))
    const huy = slot('Huy', at(23, '18:30'), { invitedAt: at(22, '09:00'), clash: clash(['Ngọc'], at(23, '19:00')) })
    const ngoc = slot('Ngọc', at(23, '18:30'), { clash: clash(['Huy'], at(23, '19:00')) })
    const groups = clashGroups([han, ngoc, huy])
    expect(groups.map((group) => group.map(({ id }) => id))).toEqual([['Hân'], ['Ngọc', 'Huy']])
    expect(clashTitle(groups[1]!)).toBe('Trùng giờ: hai bạn cùng hẹn 18:30')
    expect(clashMove(groups[1]!)).toEqual({ item: ngoc, startAt: at(23, '19:00') })
    expect(clashMove([{ ...ngoc, clash: clash([], at(24, '08:00')) }])).toBeNull()
  })

  it('nói rõ trùng vì phòng, vì ca ở ban khác, hay chồng nhau một phần', () => {
    const room = { people: [], place: true }
    expect(clashTitle([slot('a', at(23, '18:30'), { clash: clash(['b'], at(23, '19:00'), room) }), slot('b', at(23, '18:30'), { clash: clash(['a'], at(23, '19:00'), room) })])).toBe('Trùng phòng: hai bạn cùng hẹn 18:30')
    expect(clashTitle([slot('a', at(23, '18:30'), { clash: clash([], at(23, '19:00')) })])).toBe('Trùng giờ: Minh Anh đã có ca khác lúc này')
    expect(clashTitle([slot('a', at(23, '18:30'), { clash: clash(['b'], at(23, '19:00')) }), slot('b', at(23, '18:45'), { clash: clash(['a'], at(23, '19:00')) })])).toBe('Trùng giờ: các ca 18:30, 18:45 đang chồng lên nhau')
  })

  it('ca trống là ca kế tiếp chưa ai ngồi; ngày đang trùng hoặc quá muộn thì không gợi ý', () => {
    const [first, second] = [slot('a', at(24, '18:00')), slot('b', at(24, '18:30'))]
    expect(freeSlot([first], now)?.startAt).toBe(at(24, '18:30'))
    expect(freeSlot([first, second], now)?.startAt).toBe(at(24, '19:00'))
    expect(freeSlot([first, slot('c', at(24, '19:00'))], now)?.startAt).toBe(at(24, '18:30'))
    expect(freeSlot([slot('d', at(24, '20:30'))], now)).toBeNull()
    expect(freeSlot([{ ...first, clash: clash([], at(24, '19:00')) }], now)).toBeNull()
  })
})

describe('nhắn từng bạn', () => {
  it('nhãn theo việc cần làm', () => {
    const state = (data: Partial<InterviewItem>) => inviteState(slot('a', at(23, '18:00'), data)).label
    expect(state({})).toBe('Chưa nhắn')
    expect(state({ invitedAt: at(22, '09:00') })).toBe('Đã nhắn')
    expect(state({ previousStartAt: at(23, '19:00') })).toBe('Cần nhắn lại')
    expect(state({ invitedAt: at(22, '09:00'), rescheduleRequest: 'xin 18:30' })).toBe('Xin đổi giờ')
    expect(movedFrom(at(23, '19:00'), at(23, '19:30'))).toBe('Đổi từ 19:00, cần nhắn lại')
    expect(movedFrom(at(22, '19:00'), at(23, '19:30'))).toBe('Đổi từ 19:00 thứ Ba 22/12, cần nhắn lại')
  })

  it('mục chưa có dữ liệu thì để trống cho phần xem trước báo', () => {
    const application = { applicantName: 'Lê Ngọc Hân', desiredDepartment: null, replyDueAt: null }
    expect(inviteValues(application, at(23, '18:00'), { mode: 'ONLINE', location: null, onlineUrl: 'https://meet.example.com/a' }, ['Nguyễn Minh Anh', 'Trần An Khang'])).toEqual({
      Tên: 'Hân',
      'Giờ hẹn': '18:00 thứ Tư 23/12',
      'Địa điểm hoặc link': 'online: https://meet.example.com/a',
      'Người phỏng vấn': 'Minh Anh và An Khang',
      Ban: null,
      'Hạn trả lời': null,
    })
  })
})

describe('phiếu', () => {
  it('đếm phiếu và nói các phiếu có giống nhau không', () => {
    expect(sheetCount([sheet('a', 'YES'), sheet('b', 'NO')]).label).toBe('2 phiếu')
    expect(sheetCount([sheet('a', 'YES'), sheet('b')]).label).toBe('Thiếu 1 phiếu')
    expect(sheetsSummary([sheet('a', 'YES'), sheet('b', 'UNSURE')], 'x')).toMatch(/^Hai phiếu đang đánh giá khác nhau/)
    expect(sheetsSummary([sheet('a', 'YES'), sheet('b', 'YES')], 'x')).toBe('Hai phiếu đều nên nhận.')
    expect(sheetsSummary([sheet('a', 'YES'), sheet('Minh Anh')], 'x')).toContain('Còn thiếu phiếu của Minh Anh')
    expect(sheetsSummary([sheet('a', 'YES'), sheet('b')], 'b')).toContain('Bạn chưa ghi phiếu')
  })
})

describe('ca của mình', () => {
  it('chỉ ca mình phỏng vấn mà chưa ghi phiếu, kể cả ca vừa xong hôm nay', () => {
    const items = [
      slot('hom-qua', at(22, '18:00')),
      slot('vua-xong', at(23, '17:00')),
      slot('da-ghi', at(23, '17:00'), { assessments: [sheet('Minh Anh', 'YES')] }),
      slot('nguoi-khac', at(23, '18:00'), { assessments: [sheet('An Khang')] }),
      slot('toi-nay', at(23, '18:00')),
      slot('mai', at(24, '09:00')),
      slot('vang', at(23, '18:00'), { status: 'NO_SHOW' }),
    ]
    expect(myShifts(items, 'Minh Anh', now).map((day) => day.map(({ id }) => id))).toEqual([['vua-xong', 'toi-nay'], ['mai']])
  })

  it('tên ngày và đếm giờ', () => {
    const tonight = slot('a', at(23, '18:00'))
    expect(shiftsTitle([tonight, tonight, tonight], now)).toBe('Tối nay có 3 bạn')
    expect(shiftsTitle([slot('b', at(24, '09:00'))], now)).toBe('Ngày mai có 1 bạn')
    expect(shiftsTitle([slot('b', at(25, '19:00'))], now)).toBe('Thứ Sáu 25/12 có 1 bạn')
    expect(countdown(tonight, now)).toBe('Còn 10 phút')
    expect(countdown(slot('b', at(23, '21:00')), now)).toBe('Còn 3 giờ')
    expect(countdown(slot('b', at(23, '17:40')), now)).toBe('Đang diễn ra')
    expect(countdown(slot('b', at(23, '17:00')), now)).toBe('Bạn chưa ghi phiếu')
  })
})
