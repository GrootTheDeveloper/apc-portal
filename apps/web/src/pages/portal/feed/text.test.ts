import { describe, expect, it } from 'vitest'

import { departmentLabel, nameList, shortName, splitLead } from './text'
import { timeAgo } from './time'

describe('splitLead', () => {
  it('dòng đầu là tiêu đề, không có dòng mới thì lấy câu đầu', () => {
    expect(splitLead('Phòng CLB nghỉ Tết\nMở lại mùng 10.')).toEqual({ lead: 'Phòng CLB nghỉ Tết', rest: 'Mở lại mùng 10.' })
    expect(splitLead('Phòng CLB nghỉ Tết từ 25. Mở lại mùng 10.')).toEqual({ lead: 'Phòng CLB nghỉ Tết từ 25', rest: 'Mở lại mùng 10.' })
    expect(splitLead('Mai có ai tới không? Nhắn mình nha')).toEqual({ lead: 'Mai có ai tới không?', rest: 'Nhắn mình nha' })
  })

  it('một câu ngắn thì không có phần sau; chữ viết tắt đầu câu không bị cắt', () => {
    expect(splitLead('Họp lúc 19:00.')).toEqual({ lead: 'Họp lúc 19:00.', rest: '' })
    expect(splitLead('P. 502 hôm nay khóa cửa').lead).toBe('P. 502 hôm nay khóa cửa')
  })
})

it('tên gọi hai chữ cuối và danh sách tên', () => {
  expect(shortName('Dương Thành Đạt')).toBe('Thành Đạt')
  expect(departmentLabel('Truyền thông')).toBe('Ban Truyền thông')
  expect(departmentLabel('Ban Truyền thông')).toBe('Ban Truyền thông')
  expect(shortName('Vân')).toBe('Vân')
  expect(shortName('Thành viên đã rời CLB')).toBe('Thành viên đã rời CLB')
  expect(nameList(['Trần Hoài An', 'Lê Hữu Phước'])).toBe('Hoài An, Hữu Phước')
  expect(nameList(['A B', 'C D', 'E F'], 2)).toBe('A B, C D và 1 bạn nữa')
})

it('thời gian tương đối theo ngày Việt Nam', () => {
  const now = new Date('2026-12-22T08:00:00Z').getTime() // 15:00 thứ Ba 22/12
  const at = (iso: string) => timeAgo(iso, now)
  expect(at('2026-12-22T07:59:40Z')).toBe('vừa xong')
  expect(at('2026-12-22T07:40:00Z')).toBe('20 phút trước')
  expect(at('2026-12-22T06:00:00Z')).toBe('2 giờ trước')
  expect(at('2026-12-21T10:00:00Z')).toBe('Hôm qua')
  expect(at('2026-12-19T10:00:00Z')).toBe('Thứ Bảy 19/12')
  expect(at('2026-12-15T07:00:00Z')).toBe('15/12')
  expect(at('2025-12-15T07:00:00Z')).toBe('15/12/2025')
})
