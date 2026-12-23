import { expect, it } from 'vitest'

import { passwordLength } from '../../../../lib/passwordLength'
import { deviceOf } from './device'

const WINDOWS = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36'

it('gọi tên máy từ chuỗi trình duyệt tự khai', () => {
  const name = (userAgent: string | null) => deviceOf(userAgent).name
  expect(name(WINDOWS)).toBe('Chrome trên Windows')
  expect(name(`${WINDOWS} Edg/143.0.0.0`)).toBe('Edge trên Windows')
  expect(name('Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1')).toBe('Safari trên iPhone')
  expect(name('Mozilla/5.0 (Linux; Android 15) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Mobile Safari/537.36')).toBe('Chrome trên Android')
  expect(name('Mozilla/5.0 (X11; Linux x86_64; rv:140.0) Gecko/20100101 Firefox/140.0')).toBe('Firefox trên Linux')
  expect(deviceOf(null)).toEqual({ name: 'Máy chưa rõ loại', icon: 'devices' })
})

it('đếm ký tự mật khẩu, chữ có dấu tính là một', () => {
  expect(passwordLength('')).toEqual({ enough: false, text: 'Bạn nhập thử một câu nhé' })
  expect(passwordLength('mưa rơi'.normalize('NFD')).text).toBe('Được 7 ký tự, bạn thêm 1 ký tự nữa nhé')
  expect(passwordLength('mưa rơi trên mái hiên')).toEqual({ enough: true, text: 'Đủ dài rồi, 21 ký tự' })
})
