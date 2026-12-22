import { expect, it, vi } from 'vitest'

import { api, ApiError, endsSession, writeCount } from './api'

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
  expect(waited).toEqual([30_000, 30_000, 300_000])
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

it('counts only real writes: a search finishing while someone types must not mark the form as saved', async () => {
  vi.stubGlobal('fetch', async () => new Response('{}', { status: 200 }))
  const before = writeCount()
  await api('/admin/members')
  await api('/admin/events/1/registrations/search', { body: {} })
  await api('/public/applications/lookup', { body: {} })
  await api('/portal/files', { body: new FormData() })
  expect(writeCount()).toBe(before)
  await api('/admin/members/1', { method: 'PATCH', body: {} })
  expect(writeCount()).toBe(before + 1)
  vi.unstubAllGlobals()
})
