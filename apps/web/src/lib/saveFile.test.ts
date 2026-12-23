import { expect, it } from 'vitest'

import { insideApp } from './saveFile'

const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko)'
const ANDROID = 'Mozilla/5.0 (Linux; Android 14; SM-A546E'

it('nhận ra web đang mở trong Zalo, Messenger, Instagram', () => {
  for (const agent of [
    `${IPHONE} Mobile/15E148 Zalo iOS/24120 ZaloTheme/light`,
    `${IPHONE} Mobile/15E148 [FBAN/MessengerForiOS;FBAV/480.0]`,
    `${IPHONE} Mobile/15E148`,
    `${ANDROID} Build/UP1A; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/131.0 Mobile Safari/537.36 Zalo android/24110`,
    `${ANDROID} Build/UP1A; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/131.0 Mobile Safari/537.36 [FB_IAB/FB4A;FBAV/490.0;]`,
  ]) expect(insideApp(agent), agent).toBe(true)
})

it('trình duyệt thật thì tải bình thường', () => {
  for (const agent of [
    `${IPHONE} Version/18.2 Mobile/15E148 Safari/604.1`,
    `${IPHONE} CriOS/131.0 Mobile/15E148 Safari/604.1`,
    `${ANDROID}) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36`,
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36 Edg/131.0',
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Safari/605.1.15',
  ]) expect(insideApp(agent), agent).toBe(false)
})
