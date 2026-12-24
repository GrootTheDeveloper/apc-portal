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
  await expect(api('/admin/members/1', { method: 'DELETE' })).rejects.toMatchObject({ code: 'timeout', message: expect.stringContaining('chưa chắc') })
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

it('rớt mạng rồi bấm lại đúng nội dung đó thì gửi cùng khóa; có câu trả lời hoặc đổi nội dung thì khóa mới', async () => {
  const keys: (string | null)[] = []
  let reply: 'lost' | 'updating' | 'ok' | 'refused' = 'lost'
  vi.stubGlobal('fetch', async (_url: string, init: RequestInit) => {
    keys.push(new Headers(init.headers).get('idempotency-key'))
    if (reply === 'lost') throw new TypeError('Failed to fetch')
    return reply === 'updating' ? new Response('<html>', { status: 502 }) : Response.json({ id: 1 }, { status: reply === 'ok' ? 201 : 409 })
  })
  const send = async (next: typeof reply, amount = 1) => {
    reply = next
    await api('/admin/ledger', { body: { amount } }).catch(() => undefined)
    return keys.at(-1)
  }
  const first = await send('lost')
  expect(first).toMatch(/^[\w-]{36}$/)
  expect(await send('lost', 2)).not.toBe(first)
  expect(await send('updating')).toBe(first)
  expect(await send('refused')).toBe(first)
  const next = await send('ok')
  expect(next).not.toBe(first)
  expect(await send('ok')).not.toBe(next)
  // Tìm kiếm và phần công khai không cần khóa.
  for (const path of ['/admin/events/1/registrations/search', '/public/lookup']) await api(path, { body: {} })
  expect(keys.slice(-2)).toEqual([null, null])

  // Lệnh sửa: đã gửi nội dung khác tới cùng chỗ thì khóa của lần trước hết dùng, kẻo máy chủ trả lại câu trả lời cũ.
  const patch = async (next: typeof reply, name: string) => {
    reply = next
    await api('/admin/members/1', { method: 'PATCH', body: { name } }).catch(() => undefined)
    return keys.at(-1)
  }
  const edit = await patch('lost', 'An')
  expect(await patch('lost', 'An')).toBe(edit)
  await patch('ok', 'Bình')
  expect(await patch('ok', 'An')).not.toBe(edit)
  vi.unstubAllGlobals()
})

it('counts only real writes: a search finishing while someone types must not mark the form as saved', async () => {
  vi.stubGlobal('fetch', async () => new Response('{}', { status: 200 }))
  const before = writeCount()
  await api('/admin/members')
  await api('/admin/events/1/registrations/search', { body: {} })
  await api('/public/lookup', { body: {} })
  await api('/public/members/by-code', { body: {} })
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
  // Safari báo sai JSON bằng DOMException.
  const safari = await fail(async () => Object.assign(new Response('<html>', { status: 503 }), { json: () => Promise.reject(new DOMException('x', 'SyntaxError')) }))
  expect([isOffline(safari), isUpdating(safari)]).toEqual([false, true])
  const broken = await fail(async () => Response.json({ error: 'internal', message: 'x' }, { status: 500 }))
  expect([isOffline(broken), isUpdating(broken)]).toEqual([false, false])
  expect((await fail(async () => Response.json({ error: 'rate_limited', message: 'x', retryAfter: 870 }, { status: 429 }))).retryAfter).toBe(870)
  vi.unstubAllGlobals()
})

it('trả lời đứt giữa chừng là rớt mạng, không phải thành công; trả lời rỗng thì vẫn là xong', async () => {
  const cut = new ReadableStream({ start: (stream) => stream.error(new TypeError('network error')) })
  vi.stubGlobal('fetch', async (url: string) => new Response(url.endsWith('cut') ? cut : ''))
  await expect(api('/public/cut')).rejects.toMatchObject({ status: 0, code: 'network' })
  await expect(api('/public/empty')).resolves.toBeUndefined()
  vi.unstubAllGlobals()
})

it('reuses a call opened before the app loaded once, but not one rejected before sign-in', async () => {
  const reply = (value: unknown, status = 200) => new Response(JSON.stringify(value), { status })
  const fetched: string[] = []
  vi.stubGlobal('fetch', async (url: string) => {
    fetched.push(url)
    return reply('mới')
  })
  vi.stubGlobal('earlyCalls', { '/public/home': Promise.resolve(reply('sẵn')), '/portal/me/home': Promise.resolve(reply({}, 401)), '/public/about': Promise.resolve(undefined) })
  expect(await api('/public/home')).toBe('sẵn')
  expect(await api('/public/home')).toBe('mới')
  expect(await api('/portal/me/home')).toBe('mới')
  expect(await api('/public/about')).toBe('mới')
  expect(fetched).toHaveLength(3)

  // Đăng xuất rồi người khác đăng nhập trên cùng máy: không dùng câu trả lời của người trước.
  vi.stubGlobal('earlyCalls', { '/portal/notifications?pageSize=8': Promise.resolve(reply('của người trước')) })
  await api('/auth/logout', { method: 'POST' })
  expect(await api('/portal/notifications?pageSize=8')).toBe('mới')
  vi.unstubAllGlobals()
})
