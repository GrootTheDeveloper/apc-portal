import { describe, expect, it } from 'vitest'

import { buildApp } from '../src/app.js'
import { loadConfig } from '../src/config.js'

// O4: API chỉ tin X-Forwarded-For từ địa chỉ Nginx; client không tự đặt được IP để lách 429 hay làm sai nhật ký.
const PROXY = '172.30.10.1'

function appWith(trustProxy: string) {
  const app = buildApp(loadConfig({ NODE_ENV: 'test', TRUST_PROXY: trustProxy }))
  app.get('/_test/ip', async (request) => ({ ip: request.ip }))
  return app
}

async function ipOf(trustProxy: string, remoteAddress: string, forwarded?: string) {
  const app = appWith(trustProxy)
  try {
    const response = await app.inject({
      url: '/_test/ip',
      remoteAddress,
      headers: forwarded ? { 'x-forwarded-for': forwarded } : {},
    })
    return response.json().ip
  } finally {
    await app.close()
  }
}

describe('trustProxy (O4)', () => {
  it('lấy IP người dùng từ Nginx', async () => {
    expect(await ipOf(PROXY, PROXY, '203.0.113.7')).toBe('203.0.113.7')
  })

  it('bỏ qua X-Forwarded-For khi không cấu hình proxy', async () => {
    expect(await ipOf('', '198.51.100.9', '203.0.113.7')).toBe('198.51.100.9')
  })

  it('bỏ qua X-Forwarded-For từ địa chỉ không phải Nginx', async () => {
    expect(await ipOf(PROXY, '198.51.100.9', '203.0.113.7')).toBe('198.51.100.9')
  })

  it('client chèn IP giả trước IP thật thì vẫn lấy IP thật do Nginx ghi', async () => {
    expect(await ipOf(PROXY, PROXY, '1.1.1.1, 203.0.113.7')).toBe('203.0.113.7')
  })

  it('đăng nhập dồn dập: chỉ IP đó nhận 429, đổi X-Forwarded-For khi gọi thẳng không lách được', async () => {
    const app = appWith(PROXY)
    const login = (remoteAddress: string, forwarded: string) =>
      app.inject({
        method: 'POST',
        url: '/auth/login',
        remoteAddress,
        headers: { origin: 'http://localhost:5173', 'x-forwarded-for': forwarded },
        payload: {},
      })
    try {
      for (let i = 0; i < 20; i++) expect((await login(PROXY, '203.0.113.7')).statusCode).toBe(422)
      expect((await login(PROXY, '203.0.113.7')).statusCode).toBe(429)
      expect((await login(PROXY, '203.0.113.8')).statusCode).toBe(422)

      for (let i = 0; i < 20; i++) await login('198.51.100.9', `10.0.0.${i}`)
      expect((await login('198.51.100.9', '10.0.0.99')).statusCode).toBe(429)
    } finally {
      await app.close()
    }
  })

  it.each(['true', '*', '1', '0.0.0.0/0', '::/0', '10.0.0.0/33', 'nginx'])('từ chối cấu hình quá rộng hoặc sai: %s', (value) => {
    expect(() => loadConfig({ TRUST_PROXY: value })).toThrow()
  })
})
