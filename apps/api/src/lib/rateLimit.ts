import type { FastifyInstance, FastifyRequest } from 'fastify'
import { AppError, rateLimited } from './errors.js'

/**
 * Khóa giới hạn tần suất theo cả địa chỉ nguồn lẫn email trong body (SEC-05):
 * Mỗi cặp (IP, email) có một ô đếm riêng. Cắt email ở 120 ký tự để tránh phình bộ nhớ cache.
 * `field` là đúng ô mà route đọc: nhận ô khác thì gửi kèm ô đó với chữ bừa là né được giới hạn.
 */
export function createBodyEmailRateLimitKey(prefix: string, field: 'email' | 'applicantEmail' = 'email') {
  return (request: FastifyRequest) => {
    const body = request.body && typeof request.body === 'object' ? (request.body as Record<string, unknown>) : {}
    return `${prefix}:${request.ip}:${String(body[field] ?? '').toLowerCase().trim().slice(0, 120)}`
  }
}

/** Khóa giới hạn theo mã 6 số trong body, tức là theo từng buổi điểm danh. Mã sai dạng thì tính theo địa chỉ nguồn. */
export function createBodyCodeRateLimitKey(prefix: string) {
  return (request: FastifyRequest) => {
    const raw = (request.body as { code?: unknown } | null | undefined)?.code
    // Bỏ dấu cách như lúc kiểm mã, để "482 917" và "482917" chung một ô đếm.
    const code = typeof raw === 'string' ? raw.replace(/\s/g, '') : ''
    return `${prefix}:${/^\d{6}$/.test(code) ? code : request.ip}`
  }
}

export type SourceIpLimiterOptions = {
  prefix?: string
  max?: number
  timeWindow?: string
  message?: string
}

// Cả hội trường dùng chung wifi trường là một địa chỉ, nên các mức theo địa chỉ dưới đây đủ cho khoảng 100 người cùng lúc.

/** Biểu mẫu công khai: lượt mỗi 15 phút. */
export const SOURCE_IP_MAX = 150
/** Đọc trang công khai. */
export const READ_LIMIT = { config: { rateLimit: { max: 600, timeWindow: '1 minute' } } }
/** Ảnh công khai: một trang có vài chục ảnh. */
export const IMAGE_LIMIT = { config: { rateLimit: { max: 3000, timeWindow: '1 minute' } } }

/**
 * Lớp 2 của chặn lạm dụng (SEC-05): một IP xoay nhiều email vẫn chỉ gửi được tối đa số lượt cấu hình trên toàn bộ các route
 * công khai của mảng. Dò mã đã có lớp 1 chặn theo từng email.
 */
export function createSourceIpLimiter(app: FastifyInstance, options?: SourceIpLimiterOptions) {
  const prefix = options?.prefix ?? 'public'
  const max = options?.max ?? SOURCE_IP_MAX
  const timeWindow = options?.timeWindow ?? '15 minutes'
  const message = options?.message ?? 'Mạng bạn đang dùng vừa gửi nhiều lần liên tiếp. Bạn đợi một lát rồi thử lại nhé.'

  const limiter = app.createRateLimit({
    max,
    timeWindow,
    keyGenerator: (request) => `${prefix}:${request.ip}`,
  })

  return async (request: FastifyRequest) => {
    const result = await limiter(request)
    if (!result.isAllowed && result.isExceeded) {
      throw rateLimited(message, result.ttlInSeconds)
    }
  }
}

/**
 * Giới hạn theo email trong body dù gửi từ địa chỉ nào, cho route làm hệ thống gửi thư: đổi IP cũng không làm đầy được hộp thư
 * của người khác. Đếm theo chữ người gọi gõ nên có tài khoản hay không cũng bị chặn như nhau.
 */
export function createEmailLimiter(app: FastifyInstance, { prefix, max, timeWindow, message }: Required<SourceIpLimiterOptions>) {
  const limiter = app.createRateLimit({
    max,
    timeWindow,
    keyGenerator: (request) => `${prefix}:${String((request.body as { email?: unknown } | null)?.email ?? '').toLowerCase().trim().slice(0, 254)}`,
  })
  return async (request: FastifyRequest) => {
    const result = await limiter(request)
    if (!result.isAllowed && result.isExceeded) throw rateLimited(message, result.ttlInSeconds)
  }
}

export type LookupAttemptLimiterOptions = {
  prefix: string
  maxAttempts: number
  windowMs?: number
  message?: string
  extractEmail?: (request: FastifyRequest) => string
  /** `false`: lượt đúng không xóa ô đếm, dùng khi một người có thể biết sẵn một mã đúng */
  clearOnSuccess?: boolean
}

/**
 * Chặn dò mã công khai (SEC-05, R4 & E3):
 * CHỈ lượt SAI (404 — sai email hoặc sai mã) mới tính vào ô đếm của cặp (IP, email).
 * Lượt ĐÚNG giải tỏa ô đếm (xóa bucket) nên không tốn hạn mức.
 * Sai quá `maxAttempts` lần trong `windowMs` (mặc định 15 phút) thì nhận 429.
 */
export function createLookupAttemptLimiter(options: LookupAttemptLimiterOptions) {
  const {
    prefix,
    maxAttempts,
    windowMs = 15 * 60_000,
    message = `Bạn nhập chưa đúng quá ${maxAttempts} lần. Bạn đợi 15 phút rồi thử lại nhé.`,
    extractEmail = (request: FastifyRequest) => {
      const body = request.body && typeof request.body === 'object' ? (request.body as Record<string, unknown>) : {}
      return String(body.email ?? body.applicantEmail ?? '')
    },
    clearOnSuccess = true,
  } = options

  const failureBuckets = new Map<string, { count: number; resetAt: number }>()

  function keyOf(request: FastifyRequest) {
    const email = extractEmail(request).toLowerCase().trim().slice(0, 120)
    return `${prefix}:${request.ip}:${email}`
  }

  const limit = async (request: FastifyRequest) => {
    const now = Date.now()
    const bucket = failureBuckets.get(keyOf(request))
    if (bucket && bucket.resetAt > now && bucket.count >= maxAttempts) {
      throw rateLimited(message, (bucket.resetAt - now) / 1000)
    }
  }

  const noteFailure = (request: FastifyRequest) => {
    const key = keyOf(request)
    const now = Date.now()
    if (failureBuckets.size > 10_000) {
      for (const [staleKey, stale] of failureBuckets) {
        if (stale.resetAt <= now) failureBuckets.delete(staleKey)
      }
    }
    const bucket = failureBuckets.get(key)
    if (!bucket || bucket.resetAt <= now) {
      failureBuckets.set(key, { count: 1, resetAt: now + windowMs })
    } else {
      bucket.count += 1
    }
  }

  const clear = (request: FastifyRequest) => {
    failureBuckets.delete(keyOf(request))
  }

  const wrap = <T>(handler: (request: FastifyRequest) => Promise<T>) => {
    return async (request: FastifyRequest): Promise<T> => {
      try {
        const result = await handler(request)
        if (clearOnSuccess) clear(request)
        return result
      } catch (error) {
        if (error instanceof AppError && error.statusCode === 404) {
          noteFailure(request)
        }
        throw error
      }
    }
  }

  return {
    limit,
    noteFailure,
    clear,
    wrap,
    withAttemptCounting: wrap,
  }
}
