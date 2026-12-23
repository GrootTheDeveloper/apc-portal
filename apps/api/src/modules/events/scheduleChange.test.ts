import { describe, expect, it } from 'vitest'

import { changeWords } from './scheduleChange.js'

const at = (time: string, day = '2027-01-08') => new Date(`${day}T${time}:00+07:00`)
const event = { title: 'Workshop Git', startAt: at('19:00'), endAt: at('21:00'), previousStartAt: at('18:30'), qualifierStartAt: null, location: 'Phòng 502', onlineUrl: null }
const nothing = { startAt: false, endAt: false, place: false }
const time = { ...nothing, startAt: true, endAt: true }

describe('lời kể lần đổi lịch', () => {
  it('dời trong ngày thì nói sớm hay trễ bao lâu, sang ngày khác thì nói ngày mới', () => {
    expect(changeWords(event, time)).toEqual({ headline: 'Đổi giờ: Workshop Git sang 19:00', news: 'Buổi này sẽ bắt đầu trễ hơn 30 phút, vẫn ở Phòng 502' })
    expect(changeWords({ ...event, previousStartAt: at('20:30') }, { ...time, place: true }).news).toBe('Buổi này sẽ bắt đầu sớm hơn 1 giờ 30 phút và chuyển sang Phòng 502')
    expect(changeWords({ ...event, previousStartAt: at('19:00', '2027-01-07') }, time)).toEqual({
      headline: 'Đổi ngày: Workshop Git sang 19:00 thứ Sáu 08/01',
      news: 'Buổi này sẽ dời sang 19:00 thứ Sáu 08/01, vẫn ở Phòng 502',
    })
  })

  it('chỉ đổi giờ kết thúc, chỗ, link họp, hoặc mở lại lịch cũ thì nói đúng chuyện đó', () => {
    expect(changeWords(event, { ...nothing, endAt: true })).toEqual({
      headline: 'Đổi giờ kết thúc: Workshop Git tới 21:00',
      news: 'Buổi này vẫn bắt đầu lúc 19:00 thứ Sáu 08/01, kết thúc lúc 21:00, vẫn ở Phòng 502',
    })
    const place = { ...nothing, place: true }
    expect(changeWords(event, place)).toEqual({ headline: 'Đổi địa điểm: Workshop Git sang Phòng 502', news: 'Buổi này vẫn bắt đầu lúc 19:00 thứ Sáu 08/01, chuyển sang Phòng 502' })
    expect(changeWords({ ...event, location: null, onlineUrl: 'https://meet.example.com/x' }, place).news).toContain('họp online ở link mới')
    expect(changeWords(event, nothing).news).toBe('Buổi này vẫn diễn ra như lịch cũ, lúc 19:00 thứ Sáu 08/01 ở Phòng 502')
  })

  it('cuộc thi có hai vòng thì giờ của buổi là giờ chung kết', () => {
    expect(changeWords({ ...event, qualifierStartAt: at('09:00', '2026-12-20') }, time).news).toMatch(/^Vòng chung kết /)
  })
})
