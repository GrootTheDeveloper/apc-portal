import { describe, expect, it } from 'vitest'

import { countdown, readLink, secondsToResend } from './passwordLink'

describe('link đặt lại mật khẩu', () => {
  it('đọc mã và email sau dấu #, giữ dấu cộng trong email', () => {
    expect(readLink(`#token=abc.d-e_f&email=${encodeURIComponent('han.le+apc@st.umt.edu.vn')}`)).toEqual({ token: 'abc.d-e_f', email: 'han.le+apc@st.umt.edu.vn', invite: false })
    expect(readLink('#token=a.b&email=a%40b.vn&invite=1').invite).toBe(true)
    expect(readLink('')).toEqual({ token: '', email: '', invite: false })
    expect(readLink('#muc-luc')).toEqual({ token: '', email: '', invite: false })
  })

  it('đếm ngược 60 giây rồi mới cho gửi lại', () => {
    expect(secondsToResend(1_000, 1_000)).toBe(60)
    expect(secondsToResend(1_000, 13_000)).toBe(48)
    expect(secondsToResend(1_000, 61_000)).toBe(0)
    expect(secondsToResend(1_000, 500_000)).toBe(0)
    expect(secondsToResend(900_000, 1_000)).toBe(60)
    expect([countdown(60), countdown(48), countdown(5)]).toEqual(['1:00', '0:48', '0:05'])
  })
})
