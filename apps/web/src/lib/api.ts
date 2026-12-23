// Gọi API cho cả web. Mọi request đi qua /api (local: proxy trong vite.config.ts, production: Nginx),
// nên web và API cùng origin: cookie phiên tự đi kèm, không cần CORS.
//
// Ví dụ:
//   const news = await api<Page<NewsItem>>('/public/news?page=1&pageSize=20')
//   await api('/auth/login', { body: { username, password } })
//   try { ... } catch (error) { if (error instanceof ApiError && error.status === 422) showFieldErrors(error.issues) }

export type Page<T> = { items: T[]; total: number; page: number; pageSize: number }

export class ApiError extends Error {
  readonly status: number
  readonly code: string
  readonly issues: unknown[]
  readonly data?: Record<string, unknown>
  /** Mã tham chiếu của lỗi 500 (C6); API đã ghi sẵn mã này trong `message`. */
  readonly requestId?: string
  /** 429: còn phải chờ bao nhiêu giây. */
  readonly retryAfter?: number
  /** Lỗi lúc tải lại: dữ liệu tải lần trước vẫn còn và vẫn được hiện (useApi, AsyncState). */
  keptData = false

  constructor(status: number, code: string, message: string, issues: unknown[] = [], data?: Record<string, unknown>) {
    super(message)
    this.status = status
    this.code = code
    this.issues = issues
    this.data = data
    this.requestId = typeof data?.requestId === 'string' ? data.requestId : undefined
    this.retryAfter = typeof data?.retryAfter === 'number' ? data.retryAfter : undefined
  }
}

/** Máy người xem mất mạng: `fetch` không tới được máy chủ. */
export const isOffline = (error: ApiError | undefined) => error?.code === 'network' && error.status === 0
/** Mạng vẫn tốt, máy chủ đang tắt để thay bản mới hoặc bảo trì: Nginx trả 502, 503, 504 không phải JSON. */
export const isUpdating = (error: ApiError | undefined) => error?.code === 'network' && error.status >= 502

/** Chỉ 401 nghĩa là phiên đã hết hạn hoặc bị thu hồi; lỗi mạng hay 502/503 thì không đăng xuất người dùng. */
export function endsSession(error: unknown): boolean {
  return error instanceof ApiError && error.status === 401
}

export type ApiOptions = {
  method?: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE'
  body?: unknown
  headers?: Record<string, string>
}
type Options = ApiOptions

// Phiên hết hạn hoặc bị thu hồi giữa chừng: mọi 401 báo về đây một lần, AuthProvider đăng ký xử lý
// (về trạng thái chưa đăng nhập → route guard đưa sang /login?returnTo=<trang đang mở>). Trang không tự xử lý 401.
let unauthorizedHandler: (() => void) | null = null
export function onUnauthorized(handler: (() => void) | null) {
  unauthorizedHandler = handler
}

/** Người đang dùng thẻ này. Người khác đăng nhập ở thẻ bên thì máy chủ trả 401 cho lệnh của thẻ này, không làm dưới tên họ. */
let sender: string | undefined
export const setSender = (id: string | undefined) => {
  sender = id
}

// Số lần ghi dữ liệu thành công trong phiên mở trang: khung quản trị so số này để biết danh sách cần tải lại hay không, form
// đã lưu hay chưa. Không tính lệnh tìm, tra cứu, kiểm thử (POST để không lộ mã trên URL) và tải tệp (form gắn tệp đó vẫn chưa lưu).
let writes = 0
const isWrite = (method: string | undefined, path: string) => method !== 'GET' && !/^\/portal\/files$|\/(search|lookup|validate|members\/by-code|certificates\/verify|event-registrations\/certificate)$/.test(path)
export const writeCount = () => writes

/**
 * Lệnh ghi ở cổng thành viên và quản trị mà chưa thấy máy chủ trả lời: gửi lại đúng nội dung đó thì dùng cùng khóa, máy chủ
 * không làm thêm lần nữa (apps/api/src/lib/replay.ts). Lệnh sửa thì mỗi đường dẫn chỉ nhớ lần gửi cuối.
 */
const unanswered = new Map<string, { body: string; key: string }>()

declare global {
  var earlyCalls: Record<string, Promise<Response | undefined>> | undefined
}

/** Lượt gọi `public/early.js` đã mở sẵn lúc vào web, mỗi lượt dùng một lần. Hỏng hoặc để quá 15 giây thì thôi, gọi lại như thường. */
async function takeEarly(path: string, body: unknown) {
  const key = `${path}${body ?? ''}`
  const call = globalThis.earlyCalls?.[key]
  if (!call) return undefined
  delete globalThis.earlyCalls![key]
  const response = performance.now() < 15_000 ? await call : undefined
  // Chưa đăng nhập thì /auth/me trả 401 là câu trả lời đúng; lượt khác bị 401 có thể là của lúc chưa đăng nhập.
  return response?.ok || path === '/auth/me' ? response : undefined
}

// Quá hạn thì báo lỗi để nút không kẹt mãi ở "Đang xử lý"; tải tệp 20 MB bằng mạng chậm cần lâu hơn.
const TIMEOUT_MS = 30_000
const UPLOAD_TIMEOUT_MS = 5 * 60_000

/** 422: nói rõ sai gì thay cho câu chung "Có phần chưa đúng, bạn xem lại giúp tụi mình nhé.", cho những chỗ chỉ hiện `error.message`. */
function validationMessage(issues: unknown): string | undefined {
  if (!Array.isArray(issues)) return undefined
  const messages = issues.flatMap((issue: { message?: unknown } | null) => (typeof issue?.message === 'string' ? [issue.message] : []))
  return messages.length > 0 ? [...new Set(messages)].join(' ') : undefined
}

export async function api<T = unknown>(path: string, { method, body, headers }: Options = {}): Promise<T> {
  const init: RequestInit = {
    method: method ?? (body === undefined ? 'GET' : 'POST'),
    headers: headers ? { ...headers } : undefined,
  }
  if (body instanceof FormData) {
    // Upload tệp (D2): để trình duyệt tự đặt Content-Type kèm boundary multipart.
    init.body = body
  } else if (body !== undefined) {
    init.headers = { 'Content-Type': 'application/json', ... (headers ?? {}) }
    init.body = JSON.stringify(body)
  }

  if (sender && /^\/(admin|portal)\//.test(path)) init.headers = { ...init.headers, 'X-Sent-By': sender }

  const text = typeof init.body === 'string' && /^\/(admin|portal)\//.test(path) && isWrite(init.method, path) ? init.body : ''
  const sent = text && `${init.method} ${path}${init.method === 'POST' ? ` ${text}` : ''}`
  if (sent && !new Headers(headers).has('idempotency-key')) {
    const before = unanswered.get(sent)
    init.headers = { ...init.headers, 'Idempotency-Key': before?.body === text ? before.key : crypto.randomUUID() }
  }
  const key = new Headers(init.headers).get('idempotency-key')
  if (sent && key) unanswered.set(sent, { body: text, key })

  const signal = AbortSignal.timeout(body instanceof FormData ? UPLOAD_TIMEOUT_MS : TIMEOUT_MS)
  init.signal = signal
  const timedOut = () =>
    new ApiError(
      0,
      'timeout',
      // Có khóa chống trùng thì gửi lại là an toàn; tải lại trang chỉ làm mất chữ đang điền.
      key
        ? 'Máy chủ phản hồi lâu quá. Bạn cứ bấm gửi lại nhé, không bị trùng đâu.'
        : isWrite(init.method, path)
          ? 'Máy chủ phản hồi lâu quá nên tụi mình chưa chắc việc này đã xong. Bạn tải lại trang để xem trước khi làm lại nhé.'
          : 'Máy chủ phản hồi lâu quá. Bạn kiểm tra mạng rồi thử lại nhé.',
    )

  const lost = () => (signal.aborted ? timedOut() : new ApiError(0, 'network', 'Tụi mình chưa kết nối được máy chủ. Bạn kiểm tra mạng rồi thử lại nhé.'))

  let response: Response
  try {
    response = (await takeEarly(path, init.body)) ?? (await fetch(`/api${path}`, init))
  } catch {
    throw lost()
  }

  const data =
    response.status === 204
      ? undefined
      : await response.json().catch((caught: unknown) => {
          // Không phải JSON thì xét theo mã trả lời ở dưới; còn lại là trả lời đứt giữa chừng, coi như rớt mạng.
          // So theo tên: Safari ném DOMException tên SyntaxError.
          if ((caught as Error).name !== 'SyntaxError') throw lost()
        })
  if (!response.ok && data === undefined && response.status >= 502) {
    throw new ApiError(response.status, 'network', 'Máy chủ chưa trả lời. Bạn chờ một chút rồi thử lại nhé.')
  }
  unanswered.delete(sent)
  // Sai mật khẩu ở /auth/login cũng là 401 nhưng không phải phiên hết hạn.
  if (response.status === 401 && path !== '/auth/login') unauthorizedHandler?.()
  if (!response.ok) {
    throw new ApiError(
      response.status,
      data?.error ?? 'unknown',
      validationMessage(data?.issues) ?? data?.message ?? 'Tụi mình chưa làm được việc này. Bạn thử lại giúp nhé.',
      data?.issues,
      data,
    )
  }
  if (isWrite(init.method, path)) {
    writes += 1
    // Vừa đăng xuất, đăng nhập hay sửa gì thì câu trả lời mở sẵn đã cũ, có khi là của người trước trên cùng máy.
    globalThis.earlyCalls = undefined
  }
  return data as T
}
