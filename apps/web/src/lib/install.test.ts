import { expect, it } from 'vitest'

import { installSteps } from './install'

const SAFARI = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1'
const ZALO = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Zalo iOS/680'
const CHROME = 'Mozilla/5.0 (Linux; Android 15) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Mobile Safari/537.36'

it('chỉ đúng cách cài cho từng máy, đang ở trong Zalo thì mở trình duyệt trước', () => {
  expect(installSteps(SAFARI).join(' ')).toContain('Thêm vào MH chính')
  expect(installSteps(SAFARI)).toHaveLength(3)
  expect(installSteps(ZALO)[0]).toContain('Mở bằng Safari')
  expect(installSteps(CHROME).join(' ')).toContain('Cài đặt ứng dụng')
})
