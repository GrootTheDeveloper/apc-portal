import Fastify from 'fastify'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import type { AuthUser } from '../modules/auth/rbac.js'
import { registerReplay } from './replay.js'

const app = Fastify()
let made = 0
let failNext = false

beforeAll(async () => {
  app.decorateRequest('user', null)
  app.addHook('preHandler', async (request) => {
    const id = request.headers['x-test-user']
    request.user = typeof id === 'string' ? ({ id, departmentId: null, roles: [] } as AuthUser) : null
  })
  registerReplay(app)
  app.post('/entries', async (request, reply) => {
    await new Promise((resolve) => setTimeout(resolve, 20))
    if (failNext) {
      failNext = false
      return reply.code(409).send({ error: 'conflict' })
    }
    made += 1
    return reply.code(201).send({ id: made, sent: request.body })
  })
  app.patch('/entries', async () => ({ id: (made += 1) }))
  app.patch('/portal/privacy/consents', async () => ({ id: (made += 1) }))
  app.post('/members', async () => ({ id: (made += 1), temporaryPassword: 'x' }))
  await app.ready()
})
afterAll(() => app.close())

const send = async (key?: string, { user = 'an', url = '/entries', body = {} as object, method = 'POST' as 'POST' | 'PATCH' } = {}) => {
  const response = await app.inject({ method, url, payload: body, headers: { ...(user && { 'x-test-user': user }), ...(key && { 'idempotency-key': key }) } })
  return { status: response.statusCode, body: response.json() }
}
const key = () => crypto.randomUUID()

describe('gửi lại cùng một lệnh', () => {
  it('cùng khóa thì nhận câu trả lời cũ, kể cả khi hai lượt tới cùng lúc', async () => {
    const mine = key()
    const [first, second] = await Promise.all([send(mine, { body: { amount: 1 } }), send(mine, { body: { amount: 1 } })])
    expect(first).toMatchObject({ status: 201, body: { sent: { amount: 1 } } })
    expect(second).toEqual(first)
    expect(await send(mine)).toEqual(first)
    const edit = key()
    expect(await send(edit, { method: 'PATCH' })).toEqual(await send(edit, { method: 'PATCH' }))
  })

  it('khác khóa, khác người, khác đường dẫn hoặc không có khóa thì là lệnh mới', async () => {
    const mine = key()
    const ids = [await send(mine), await send(key()), await send(mine, { user: 'binh' }), await send(mine, { url: '/entries?x=1' }), await send(), await send('ngan')].map(({ body }) => body.id)
    // Phần sau dấu ? không đổi lệnh.
    expect(ids[3]).toBe(ids[0])
    expect(new Set(ids).size).toBe(5)
  })

  it('lệnh bị từ chối thì gửi lại được; mật khẩu tạm không giữ lại', async () => {
    const mine = key()
    failNext = true
    expect((await send(mine)).status).toBe(409)
    expect((await send(mine)).status).toBe(201)
    const member = key()
    const first = await send(member, { url: '/members' })
    expect((await send(member, { url: '/members' })).body.id).not.toBe(first.body.id)
  })

  it('đổi đồng ý thì lần nào cũng ghi, không trả câu cũ', async () => {
    const mine = key()
    const change = () => send(mine, { method: 'PATCH', url: '/portal/privacy/consents' })
    expect((await change()).body.id).not.toBe((await change()).body.id)
  })

  it('khách chưa đăng nhập thì bỏ qua khóa', async () => {
    const mine = key()
    expect((await send(mine, { user: '' })).body.id).not.toBe((await send(mine, { user: '' })).body.id)
  })
})
