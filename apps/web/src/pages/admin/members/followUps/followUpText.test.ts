import { describe, expect, it } from 'vitest'

import { absences, absentDays, careText, doneState, openState, STATES, whyText } from './followUpText'

const days = (marks: string) => [...marks].map((mark, index) => ({ startAt: `2026-12-${String(index + 5).padStart(2, '0')}T05:00:00Z`, present: mark === '1' }))
const item = { source: 'ABSENCE' as const, markedBy: null, recent: days('11000') }

describe('vì sao cần hỏi thăm', () => {
  it('đếm đợt vắng liền gần nhất; đã đi lại thì ghi tới ngày nào', () => {
    expect(whyText(item)).toBe('Vắng 3 buổi liền')
    expect(whyText({ ...item, recent: days('10001') })).toBe('Vắng 3 buổi liền tới 08/12')
    expect(whyText({ ...item, recent: days('00000') })).toBe('Vắng cả 5 buổi gần nhất')
    expect(whyText({ ...item, recent: [] })).toBe('Vắng nhiều buổi')
    expect(absences(days('111'))).toEqual({ days: [], until: null })
  })
  it('người đánh dấu, người tới hẹn', () => {
    expect(whyText({ source: 'MANUAL', markedBy: 'Trần Gia Long', recent: days('1') })).toBe('Gia Long đánh dấu')
    expect(whyText({ source: 'RETURN', markedBy: null, recent: [] })).toBe('Đã tới ngày hẹn đi lại')
  })
  it('các ngày vắng viết thành câu', () => {
    expect(absentDays(days('11000'))).toBe('Vắng các buổi 07/12, 08/12 và 09/12')
    expect(absentDays(days('10'))).toBe('Vắng buổi 06/12')
    expect(absentDays(days('11'))).toBeNull()
  })
})

describe('đang tới đâu', () => {
  const open = { outcome: null, reviewAt: null, messagedAt: null, assignee: { id: 'u', fullName: 'Đinh Ngọc Vy', avatarUrl: null } }
  it('chưa nhắn, đã nhắn, có câu trả lời', () => {
    expect(openState(open)).toMatchObject({ badge: 'Chưa nhắn', note: 'Tới lượt Ngọc Vy' })
    expect(openState({ ...open, messagedAt: '2026-12-20T05:00:00Z' })).toMatchObject({ badge: 'Đã nhắn 20/12', note: 'Bạn ấy chưa trả lời' })
    expect(openState({ ...open, messagedAt: '2026-12-20T05:00:00Z', outcome: 'BUSY_EXAM', reviewAt: '2027-01-04T05:00:00Z' })).toMatchObject({ badge: 'Bận thi', note: 'Xem lại 04/01' })
  })
  it('mỗi lượt chỉ thuộc một tình trạng', () => {
    for (const [value, key] of [[open, 'waiting'], [{ ...open, messagedAt: 'x' }, 'messaged'], [{ ...open, messagedAt: 'x', outcome: 'OTHER' }, 'review']] as const) {
      expect(STATES.filter(({ test }) => test(value as never)).map((state) => state.key)).toEqual([key])
    }
  })
  it('lượt đã xong', () => {
    const closedAt = '2026-12-10T05:00:00Z'
    expect(doneState({ outcome: 'OTHER', returnedAt: '2026-12-16T05:00:00Z', closedAt })).toEqual({ badge: 'Đã quay lại', note: 'Có mặt 16/12' })
    expect(doneState({ outcome: 'BUSY_EXAM', returnedAt: '2026-11-21T05:00:00Z', closedAt })).toEqual({ badge: 'Bận thi', note: 'Quay lại từ 21/11' })
    expect(doneState({ outcome: 'WANTS_PAUSE', returnedAt: null, closedAt })).toEqual({ badge: 'Nghỉ một kỳ', note: 'Đã chuyển tạm nghỉ' })
    expect(doneState({ outcome: 'BORED', returnedAt: null, closedAt })).toEqual({ badge: 'Chưa ổn', note: 'Hỏi xong 10/12' })
  })
})

describe('tin hỏi thăm', () => {
  it('bạn vẫn đi đều thì không nói chuyện vắng', () => {
    expect(careText({ fullName: 'Lý Tuấn Kiệt', source: 'ABSENCE', recent: days('000') })).toBe('Kiệt ơi, mấy buổi rồi không thấy bạn, tụi mình nhớ bạn đó. Dạo này bạn ổn không? Có kẹt gì thì cứ nói tụi mình nghe nha.')
    expect(careText({ fullName: 'Vũ Hoàng Nam', source: 'MANUAL', recent: days('101') })).toBe('Nam ơi, dạo này bạn ổn không? Có kẹt gì thì cứ nói tụi mình nghe nha.')
  })
})
