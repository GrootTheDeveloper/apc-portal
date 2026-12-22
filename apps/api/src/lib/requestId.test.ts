import { randomUUID } from 'node:crypto'

import { afterAll, describe, expect, it } from 'vitest'

import { buildApp } from '../app.js'
import { loadConfig } from '../config.js'

// Mã tự sinh là UUID v4; test không hardcode mã vì mỗi request có mã mới.
const UUID_V4_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

const app = buildApp(loadConfig({ NODE_ENV: 'test' }))

afterAll(async () => {
  await app.close()
})

describe('correlation ID (x-request-id, C6)', () => {
  it('tự sinh requestId và trả lại header x-request-id trong mọi phản hồi', async () => {
    const res = await app.inject({ method: 'GET', url: '/health' })
    expect(res.statusCode).toBe(200)
    expect(res.headers['x-request-id']).toMatch(UUID_V4_REGEX)
  })

  it('giữ nguyên header x-request-id khi client gửi mã đúng dạng UUID v4', async () => {
    const sentId = randomUUID()
    const res = await app.inject({ method: 'GET', url: '/health', headers: { 'x-request-id': sentId } })
    expect(res.statusCode).toBe(200)
    expect(res.headers['x-request-id']).toBe(sentId)
  })

  it('giữ nguyên mã 32 ký tự hex do biến $request_id của Nginx gửi', async () => {
    const sentId = randomUUID().replaceAll('-', '')
    const res = await app.inject({ method: 'GET', url: '/health', headers: { 'x-request-id': sentId } })
    expect(res.headers['x-request-id']).toBe(sentId)
  })

  it('tự sinh mã mới khi header x-request-id không đúng dạng', async () => {
    const res = await app.inject({ method: 'GET', url: '/health', headers: { 'x-request-id': 'not-a-uuid' } })
    expect(res.statusCode).toBe(200)
    expect(res.headers['x-request-id']).not.toBe('not-a-uuid')
    expect(res.headers['x-request-id']).toMatch(UUID_V4_REGEX)
  })

  it('phản hồi 500 có field requestId trùng header x-request-id', async () => {
    const res = await app.inject({ method: 'GET', url: '/public/_test/500' })
    expect(res.statusCode).toBe(500)
    const body = res.json()
    expect(body.error).toBe('internal')
    expect(body.message).toContain(body.requestId)
    expect(body.requestId).toMatch(UUID_V4_REGEX)
    expect(res.headers['x-request-id']).toBe(body.requestId)
  })

  it('phản hồi 404 không có field requestId', async () => {
    const res = await app.inject({ method: 'GET', url: '/public/khong-ton-tai-c6' })
    expect(res.statusCode).toBe(404)
    expect(res.json()).not.toHaveProperty('requestId')
  })

  it('log của request mang cùng mã tham chiếu và không chứa cookie, authorization (OPS-11)', async () => {
    const lines: string[] = []
    const logged = buildApp(loadConfig({ NODE_ENV: 'test' }), { logStream: { write: (line) => void lines.push(line) } })
    // Trường hợp xấu nhất: có chỗ ghi thẳng header vào log.
    logged.addHook('onRequest', async (request) => {
      request.log.info({ headers: request.headers }, 'headers')
      request.log.info({ ctx: { headers: request.headers } }, 'nested headers')
    })
    const res = await logged.inject({
      method: 'GET',
      url: '/public/_test/500',
      headers: { cookie: 'apc_session=SECRET-COOKIE', authorization: 'Bearer SECRET-TOKEN' },
    })
    await logged.close()

    const entries = lines.map((line) => JSON.parse(line)).filter((entry) => entry.reqId)
    expect(entries.map((entry) => entry.msg)).toEqual(
      expect.arrayContaining(['incoming request', 'headers', 'nested headers', 'C6 test error — trigger 500', 'request completed']),
    )
    expect(new Set(entries.map((entry) => entry.reqId))).toEqual(new Set([res.headers['x-request-id']]))
    expect(lines.join('')).toContain('[REDACTED]')
    expect(lines.join('')).not.toContain('SECRET')
  })

  it('log giữ đường dẫn nhưng bỏ query, vì từ khóa tìm có thể là họ tên hay MSSV (OPS-11)', async () => {
    const lines: string[] = []
    const logged = buildApp(loadConfig({ NODE_ENV: 'test' }), { logStream: { write: (line) => void lines.push(line) } })
    await logged.inject({ method: 'GET', url: '/admin/members?q=2201000123' })
    await logged.close()
    expect(lines.join('')).toContain('/admin/members')
    expect(lines.join('')).not.toContain('2201000123')
  })
})
