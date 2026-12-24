import type { FastifyInstance, FastifyRequest } from 'fastify'

type Answer = { status: number; type: string; body: unknown }

/** Người dùng bấm gửi lại trong ngần này phút là cùng. */
const KEEP_MS = 15 * 60_000
const KEY = /^[\w-]{16,64}$/
/**
 * Đồng ý, giữ liên lạc, đăng xuất các máy, tải dữ liệu của mình: làm lại không hại gì. Trả câu cũ thì sai: tắt ở máy này, bật ở máy kia
 * rồi tắt lại mà không ghi thì tên vẫn còn trên web.
 */
const AGAIN = /\/privacy\/consents$|\/me\/(alumni|data-export)$|\/revoke-sessions$/

/**
 * Lệnh ghi có header `Idempotency-Key`: rớt mạng sau khi máy chủ đã ghi rồi gửi lại cùng khóa thì nhận câu trả lời cũ, không làm
 * thêm lần nữa. Khóa gắn với người gửi và đường dẫn; lệnh bị từ chối thì lần sau làm lại từ đầu. Nhớ trong RAM vì API chỉ chạy
 * một tiến trình; khởi động lại thì như chưa từng gửi. Gọi sau `registerSession`.
 */
export function registerReplay(app: FastifyInstance) {
  const kept = new Map<string, { at: number; answer: Promise<Answer> }>()
  const running = new WeakMap<FastifyRequest, { name: string; done: (answer: Answer) => void }>()

  app.addHook('preHandler', async (request, reply) => {
    const key = request.headers['idempotency-key']
    if (request.method === 'GET' || !request.user || typeof key !== 'string' || !KEY.test(key)) return
    const now = Date.now()
    for (const [name, { at }] of kept) if (now - at > KEEP_MS) kept.delete(name)

    const path = request.url.replace(/\?.*/s, '')
    if (AGAIN.test(path)) return
    const name = `${request.user.id} ${path} ${key}`
    const found = kept.get(name)
    if (found) {
      const { status, type, body } = await found.answer
      return reply.code(status).type(type).send(body)
    }
    kept.set(name, { at: now, answer: new Promise((done) => running.set(request, { name, done })) })
  })

  app.addHook('onSend', async (request, reply, payload) => {
    const mine = running.get(request)
    if (!mine) return payload
    // Mật khẩu tạm chỉ hiện một lần nên không giữ lại (docs/02 mục 8.2).
    if (reply.statusCode >= 400 || (typeof payload === 'string' && payload.includes('"temporaryPassword"'))) kept.delete(mine.name)
    mine.done({ status: reply.statusCode, type: String(reply.getHeader('content-type') ?? 'application/json; charset=utf-8'), body: payload })
    return payload
  })
}
