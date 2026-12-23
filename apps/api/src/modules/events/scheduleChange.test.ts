import { describe, expect, it } from 'vitest'

import { changeWords } from './scheduleChange.js'

const at = (time: string, day = '2027-01-08') => new Date(`${day}T${time}:00+07:00`)
const event = { title: 'Workshop Git', startAt: at('19:00'), endAt: at('21:00'), qualifierStartAt: null, qualifierEndAt: null, location: 'Phòng 502', onlineUrl: null }
const nothing = { startAt: false, endAt: false, place: false, link: false, qualifier: false, previousStartAt: at('19:00') }
const time = { ...nothing, startAt: true, endAt: true, previousStartAt: at('18:30') }

describe('lời kể lần đổi lịch', () => {
  it('dời trong ngày thì nói sớm hay trễ bao lâu, sang ngày khác thì nói ngày mới', () => {
    expect(changeWords(event, time)).toEqual({ headline: 'Đổi giờ: Workshop Git sang 19:00', news: 'Buổi này sẽ bắt đầu trễ hơn 30 phút, vẫn ở Phòng 502' })
    expect(changeWords(event, { ...time, previousStartAt: at('20:30'), place: true }).news).toBe('Buổi này sẽ bắt đầu sớm hơn 1 giờ 30 phút và chuyển sang Phòng 502')
    expect(changeWords(event, { ...time, previousStartAt: at('19:00', '2027-01-07') })).toEqual({
      headline: 'Đổi ngày: Workshop Git sang 19:00 thứ Sáu 08/01',
      news: 'Buổi này sẽ dời sang 19:00 thứ Sáu 08/01, vẫn ở Phòng 502',
    })
  })

  it('chỉ đổi giờ kết thúc, chỗ, hoặc mở lại lịch cũ thì nói đúng chuyện đó', () => {
    expect(changeWords(event, { ...nothing, endAt: true })).toEqual({
      headline: 'Đổi giờ kết thúc: Workshop Git tới 21:00',
      news: 'Buổi này vẫn bắt đầu lúc 19:00 thứ Sáu 08/01, kết thúc lúc 21:00, vẫn ở Phòng 502',
    })
    const place = { ...nothing, place: true }
    expect(changeWords(event, place)).toEqual({ headline: 'Đổi địa điểm: Workshop Git sang Phòng 502', news: 'Buổi này vẫn bắt đầu lúc 19:00 thứ Sáu 08/01, chuyển sang Phòng 502' })
    expect(changeWords({ ...event, location: null, onlineUrl: 'https://meet.example.com/x' }, place).news).toContain('họp online ở link mới')
    expect(changeWords(event, nothing).news).toBe('Buổi này vẫn diễn ra như lịch cũ, lúc 19:00 thứ Sáu 08/01 ở Phòng 502')
  })

  it('buổi có phòng mà chỉ đổi link họp thì không nói là chuyển phòng', () => {
    const link = { ...nothing, link: true }
    const online = { ...event, onlineUrl: 'https://meet.example.com/x' }
    expect(changeWords(online, link)).toEqual({
      headline: 'Link họp mới: Workshop Git',
      news: 'Buổi này vẫn bắt đầu lúc 19:00 thứ Sáu 08/01, vẫn ở Phòng 502. Buổi này có link họp online mới',
    })
    expect(changeWords(event, link).headline).toBe('Workshop Git không họp online nữa')
    // Đổi cả giờ lẫn link thì nói đủ hai chuyện.
    expect(changeWords(online, { ...time, link: true }).news).toBe('Buổi này sẽ bắt đầu trễ hơn 30 phút, vẫn ở Phòng 502. Buổi này có link họp online mới')
  })

  it('cuộc thi hai vòng: giờ của buổi là giờ chung kết, đổi sơ loại thì nói giờ sơ loại', () => {
    const contest = { ...event, title: 'APC Contest 2', qualifierStartAt: at('09:00', '2027-01-02'), qualifierEndAt: at('11:00', '2027-01-02') }
    expect(changeWords(contest, time).news).toMatch(/^Vòng chung kết sẽ bắt đầu trễ hơn 30 phút/)
    expect(changeWords(contest, { ...nothing, qualifier: true })).toEqual({ headline: 'Đổi giờ sơ loại: APC Contest 2', news: 'Vòng sơ loại diễn ra 09:00 đến 11:00 thứ Bảy 02/01' })
    expect(changeWords(contest, { ...time, qualifier: true }).news).toMatch(/Phòng 502\. Vòng sơ loại diễn ra 09:00 đến 11:00/)
    expect(changeWords(event, { ...nothing, qualifier: true }).news).toBe('Cuộc thi không còn vòng sơ loại')
  })
})
