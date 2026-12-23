import { describe, expect, it } from 'vitest'

import { guestConsent } from './guestConsent'
import { eventTime, pastDate, shortTitle, timeLeft, turnout } from './text'

const vn = (text: string) => new Date(`${text}+07:00`).toISOString()
const now = new Date(vn('2026-12-22T09:00:00'))

describe('ngày giờ của buổi', () => {
  it('nói như lời nói, kéo qua ngày khác thì kèm ngày kết thúc, đã qua thì đủ ngày', () => {
    const at = (day: string) => eventTime({ startAt: vn(`${day}T19:00:00`), endAt: vn(`${day}T21:00:00`) }, now)
    expect(at('2026-12-22')).toBe('Hôm nay, 19:00 đến 21:00')
    expect(at('2026-12-23')).toBe('Ngày mai, 19:00 đến 21:00')
    expect(at('2026-12-25')).toBe('Thứ Sáu, 19:00 đến 21:00')
    expect(at('2025-11-15')).toBe('15/11/2025, 19:00 đến 21:00')
    expect(eventTime({ startAt: vn('2026-12-25T19:00:00'), endAt: vn('2026-12-26T08:00:00') }, now)).toBe('Thứ Sáu, 19:00 đến 08:00 thứ Bảy 26/12')
  })

  it('buổi đã qua: năm nay bỏ năm, cuộc thi nhiều vòng ghi khoảng tháng', () => {
    const at = (startAt: string, qualifierStartAt: string | null = null) => pastDate({ startAt: vn(startAt), qualifierStartAt: qualifierStartAt && vn(qualifierStartAt) }, now)
    expect(at('2026-12-13T18:00:00')).toBe('13/12')
    expect(at('2025-11-15T15:00:00')).toBe('15/11/2025')
    expect(at('2026-02-07T13:00:00', '2025-11-20T13:00:00')).toBe('11/2025 tới 02/2026')
    expect(at('2025-10-11T18:00:00', '2025-09-20T13:00:00')).toBe('09 tới 10/2025')
  })

  it('đếm ngược hai đơn vị lớn nhất', () => {
    expect(timeLeft(vn('2026-12-25T17:00:00'), now)).toBe('3 ngày 8 giờ')
    expect(timeLeft(vn('2026-12-22T14:20:00'), now)).toBe('5 giờ 20 phút')
    expect(timeLeft(vn('2026-12-22T09:12:00'), now)).toBe('12 phút')
  })
})

it('số bạn có mặt: câu viết tay trước, có giới hạn chỗ thì so với số đã giữ', () => {
  const base = { publicNote: null, attendedCount: 24, registeredCount: 32, capacity: 40 }
  expect(turnout(base)).toBe('24 trên 32 bạn có mặt')
  expect(turnout({ ...base, capacity: null })).toBe('24 bạn ghé chơi')
  expect(turnout({ ...base, publicNote: '22 bạn, hai vòng' })).toBe('22 bạn, hai vòng')
  expect(turnout({ ...base, attendedCount: null })).toBe('')
})

it('tên buổi bỏ phần loại đã ghi ngay bên trên', () => {
  expect(shortTitle({ title: 'Tech talk: đi thực tập năm hai', eventType: 'Tech Talk' })).toBe('Đi thực tập năm hai')
  expect(shortTitle({ title: 'Workshop Git', eventType: 'Workshop' })).toBe('Workshop Git')
})

it('câu đồng ý kể đúng thứ đã hỏi', () => {
  expect(guestConsent('UMT', false).keep).toBe('tên, email, Zalo, trường, MSSV, lớp')
  expect(guestConsent('OTHER_SCHOOL', false).keep).toBe('tên, email, Zalo, trường')
  expect(guestConsent('WORKING', true).keep).toBe('tên, email, Zalo, câu trả lời')
})
