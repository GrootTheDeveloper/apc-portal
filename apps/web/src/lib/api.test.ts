import { expect, it, vi } from 'vitest'

import { api, ApiError, endsSession, isOffline, isUpdating, writeCount } from './api'

it('signs the user out only on 401, not on network errors or 502/503 while the server restarts', () => {
  expect(endsSession(new ApiError(401, 'unauthenticated', 'Hết phiên'))).toBe(true)
  for (const status of [0, 403, 404, 500, 502, 503]) expect(endsSession(new ApiError(status, 'x', 'y'))).toBe(false)
  expect(endsSession(new Error('khác'))).toBe(false)
})

it('stops waiting when the server never answers, and warns that a write may have gone through', async () => {
  const waited: number[] = []
  vi.spyOn(AbortSignal, 'timeout').mockImplementation((ms) => {
    waited.push(ms)
    return AbortSignal.abort()
  })
  vi.stubGlobal('fetch', async (_url: string, init: RequestInit) => {
    init.signal?.throwIfAborted()
    return new Response('{}')
  })
  await expect(api('/public/news')).rejects.toMatchObject({ status: 0, code: 'timeout', message: expect.stringContaining('thử lại') })
  await expect(api('/portal/feed', { body: {} })).rejects.toMatchObject({ code: 'timeout', message: expect.stringContaining('chưa chắc') })
  await expect(api('/portal/files', { body: new FormData() })).rejects.toMatchObject({ code: 'timeout' })
  // Tra cứu là POST nhưng không ghi gì; đơn có khóa chống trùng thì cứ gửi lại, không bảo tải lại trang.
  await expect(api('/public/lookup', { body: {} })).rejects.toMatchObject({ message: expect.not.stringContaining('chưa chắc') })
  await expect(api('/public/recruitment-rounds/k1/applications', { body: {}, headers: { 'Idempotency-Key': 'k' } })).rejects.toMatchObject({
    message: expect.stringMatching(/^(?!.*tải lại trang).*gửi lại.*không bị trùng/),
  })
  expect(waited).toEqual([30_000, 30_000, 300_000, 30_000, 30_000])
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

it('counts only real writes: a search finishing while someone types must not mark the form as saved', async () => {
  vi.stubGlobal('fetch', async () => new Response('{}', { status: 200 }))
  const before = writeCount()
  await api('/admin/members')
  await api('/admin/events/1/registrations/search', { body: {} })
  await api('/public/lookup', { body: {} })
  await api('/portal/files', { body: new FormData() })
  expect(writeCount()).toBe(before)
  await api('/admin/members/1', { method: 'PATCH', body: {} })
  expect(writeCount()).toBe(before + 1)
  vi.unstubAllGlobals()
})

it('phân biệt máy mất mạng với máy chủ đang thay bản mới; 429 đọc được số giây phải chờ', async () => {
  const fail = async (reply: () => Promise<Response>) => {
    vi.stubGlobal('fetch', reply)
    return (await api('/public/news').catch((error: unknown) => error)) as ApiError
  }
  const offline = await fail(() => Promise.reject(new TypeError('Failed to fetch')))
  expect([isOffline(offline), isUpdating(offline)]).toEqual([true, false])
  for (const status of [502, 503, 504]) {
    const updating = await fail(async () => new Response('<html>', { status }))
    expect([isOffline(updating), isUpdating(updating)]).toEqual([false, true])
  }
  const broken = await fail(async () => Response.json({ error: 'internal', message: 'x' }, { status: 500 }))
  expect([isOffline(broken), isUpdating(broken)]).toEqual([false, false])
  expect((await fail(async () => Response.json({ error: 'rate_limited', message: 'x', retryAfter: 870 }, { status: 429 }))).retryAfter).toBe(870)
  vi.unstubAllGlobals()
})
