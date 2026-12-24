import { expect, it } from 'vitest'

import { linkKind, toLink } from './personalLink'

it('nhận ra trang quen từ tên miền, kể cả tên miền con và link rút gọn', () => {
  const kinds = { 'github.com/an': 'GitHub', 'https://vn.linkedin.com/in/an': 'LinkedIn', 'https://m.facebook.com/an': 'Facebook', 'youtu.be/abc': 'YouTube', 'www.behance.net/an': 'Behance' }
  for (const [text, label] of Object.entries(kinds)) expect(linkKind(toLink(text)!)).toMatchObject({ label, path: expect.any(String) })
  // Trang riêng, và trang giả tên giống trang quen, thì chỉ hiện tên miền.
  expect(linkKind('https://an.github.io')).toEqual({ label: 'an.github.io' })
  expect(linkKind('https://notgithub.com/an')).toEqual({ label: 'notgithub.com' })
})

it('không phải địa chỉ web thì không nhận', () => {
  for (const text of ['', 'khong phai link', 'minhanh', 'javascript:alert(1)', 'mailto:an@example.com', 'https://a:b@example.com']) expect(toLink(text), text).toBeNull()
})
