import rateLimit from '@fastify/rate-limit'
import Fastify from 'fastify'
import { describe, expect, it } from 'vitest'
import { z } from 'zod'

import { registerErrorHandler } from './errors.js'
import { createLookupAttemptLimiter, createSourceIpLimiter } from './rateLimit.js'

const messages = (schema: z.ZodType, input: unknown) => schema.safeParse(input).error?.issues.map((issue) => issue.message)

describe('lỗi Zod bằng tiếng Việt', () => {
  it('đọc được với mọi loại lỗi thường gặp, giữ nguyên thông báo viết tay', () => {
    expect(messages(z.string().min(1), '')).toEqual(['Phần này còn trống, bạn điền giúp nhé.'])
    expect(messages(z.object({ title: z.string() }), {})).toEqual(['Phần này còn trống, bạn điền giúp nhé.'])
    expect(messages(z.string().min(3), 'ab')).toEqual(['Bạn viết ít nhất 3 ký tự nhé.'])
    expect(messages(z.string().max(3), 'abcd')).toEqual(['Phần này dài tối đa 3 ký tự, bạn viết gọn lại nhé.'])
    expect(messages(z.email(), 'sai')).toEqual(['Email chưa đúng, ví dụ ten@gmail.com.'])
    expect(messages(z.url(), 'sai')).toEqual(['Đường dẫn chưa đúng, ví dụ https://umt.edu.vn.'])
    expect(messages(z.iso.datetime(), 'sai')).toEqual(['Ngày giờ này chưa đúng, bạn chọn lại nhé.'])
    expect(messages(z.number(), 'x')).toEqual(['Bạn điền ô này bằng số nhé.'])
    expect(messages(z.number().int(), 1.5)).toEqual(['Bạn điền ô này bằng số nguyên nhé.'])
    expect(messages(z.number().min(1), 0)).toEqual(['Số này cần từ 1 trở lên.'])
    expect(messages(z.number().max(5), 6)).toEqual(['Số này tối đa là 5.'])
    expect(messages(z.array(z.string()).min(1), [])).toEqual(['Bạn chọn ít nhất 1 mục nhé.'])
    expect(messages(z.enum(['A']), 'B')).toEqual(['Lựa chọn này không có trong danh sách, bạn chọn lại nhé.'])
    expect(messages(z.strictObject({}), { la: 1 })).toEqual(['Có phần tụi mình không nhận: la. Bạn tải lại trang rồi thử lại nhé.'])
    expect(messages(z.union([z.email(), z.literal('')]), 'sai')).toEqual(['Email chưa đúng, ví dụ ten@gmail.com.'])
    expect(messages(z.string().regex(/^a$/), 'b')).toEqual(['Phần này chưa đúng cách viết, bạn xem lại nhé.'])
    expect(messages(z.string().min(3, 'Tên ít nhất 3 ký tự.'), '')).toEqual(['Tên ít nhất 3 ký tự.'])
    expect(messages(z.boolean().refine((value) => value, 'Bạn cần đồng ý.'), false)).toEqual(['Bạn cần đồng ý.'])
  })

  it('422 trả issues tiếng Việt kèm đường dẫn tới ô sai', async () => {
    const app = Fastify()
    registerErrorHandler(app)
    app.post('/x', (request) => z.object({ questions: z.array(z.object({ label: z.string().min(1) })) }).parse(request.body))
    const response = await app.inject({ method: 'POST', url: '/x', payload: { questions: [{ label: 'a' }, { label: '' }] } })
    expect(response.statusCode).toBe(422)
    expect(response.json().issues).toMatchObject([{ path: ['questions', 1, 'label'], message: 'Phần này còn trống, bạn điền giúp nhé.' }])
    await app.close()
  })
})

it('429 nói còn phải chờ bao nhiêu giây, dù chặn bằng cách nào', async () => {
  const app = Fastify()
  await app.register(rateLimit, { global: false })
  registerErrorHandler(app)
  const byIp = createSourceIpLimiter(app, { max: 1, timeWindow: '10 minutes' })
  const lookup = createLookupAttemptLimiter({ prefix: 'thu', maxAttempts: 1 })
  app.get('/route', { config: { rateLimit: { max: 1, timeWindow: '10 minutes' } } }, () => 'ok')
  app.get('/ip', { preHandler: byIp }, () => 'ok')
  app.get('/lookup', { preHandler: lookup.limit }, (request) => {
    lookup.noteFailure(request)
    return 'ok'
  })
  for (const [url, wait] of [['/route', 600], ['/ip', 600], ['/lookup', 900]] as const) {
    expect((await app.inject(url)).statusCode).toBe(200)
    const blocked = await app.inject(url)
    expect(blocked.statusCode).toBe(429)
    expect(blocked.json()).toMatchObject({ error: 'rate_limited', message: expect.any(String) })
    expect(blocked.json().retryAfter).toBeGreaterThan(wait - 10)
    expect(blocked.json().retryAfter).toBeLessThanOrEqual(wait)
  }
  await app.close()
})
