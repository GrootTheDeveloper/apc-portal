import { describe, expect, it } from 'vitest'

import { deliveryTime, errorReason, fillTemplate } from './email'

describe('fillTemplate', () => {
  it('điền mục có dữ liệu, giữ và kể tên mục còn thiếu', () => {
    expect(fillTemplate('Chào {Tên}, mật khẩu {Mật khẩu} {toString}', { 'Tên': 'Hân', 'Mật khẩu': '' })).toEqual({
      text: 'Chào Hân, mật khẩu {Mật khẩu} {toString}',
      missing: ['Mật khẩu', 'toString'],
    })
  })
})

describe('errorReason', () => {
  it.each([
    ['EENVELOPE 550 5.1.1 User unknown', 'Không tìm thấy hộp thư này'],
    ['552 5.2.2 Mailbox full', 'Hộp thư đã đầy'],
    ['ESOCKET connect ECONNREFUSED 127.0.0.1:1025', 'Chưa kết nối được máy chủ thư'],
    ['Thiếu cấu hình SMTP_FROM', 'Chưa kết nối hộp thư gửi'],
    ['Thiếu dữ liệu cho mục Giờ hẹn', 'Thiếu dữ liệu cho mục Giờ hẹn'],
    ['lỗi lạ', 'Máy chủ thư chưa nhận thư này'],
    [null, 'Chưa gửi được thư này'],
  ])('%s', (input, expected) => expect(errorReason(input)).toBe(expected))
})

describe('deliveryTime', () => {
  // 00:30 ngày 7 theo giờ Việt Nam
  const now = new Date('2030-03-06T17:30:00Z')
  const item = (status: string, at: string) => ({ status, createdAt: at, updatedAt: at, nextAttemptAt: at })

  it('ngày tính theo lịch Việt Nam', () => {
    expect(deliveryTime(item('SENT', '2030-03-06T17:10:00Z'), now)).toBe('00:10 hôm nay')
    expect(deliveryTime(item('SENT', '2030-03-06T16:50:00Z'), now)).toBe('23:50 hôm qua')
    expect(deliveryTime(item('SENT', '2030-03-01T02:00:00Z'), now)).toBe('09:00 01/03')
  })

  it('thư đang chờ nói còn bao lâu', () => {
    expect(deliveryTime(item('PENDING', '2030-03-06T17:29:00Z'), now)).toBe('Sẽ gửi trong 1 phút')
    expect(deliveryTime(item('RETRY', '2030-03-06T17:45:00Z'), now)).toBe('Sẽ gửi trong 15 phút')
  })
})
