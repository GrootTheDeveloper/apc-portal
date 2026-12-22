import type { FastifyError, FastifyInstance } from 'fastify'
import { z, ZodError } from 'zod'

// Lỗi trả về luôn có dạng { error, message } (docs/03 mục 14). Trong service chỉ cần `throw`:
//   throw notFound()                      → 404
//   throw conflict('Bạn đã đăng ký sự kiện này.')  → 409
//   schema.parse(request.body)            → sai dữ liệu tự thành 422 kèm `issues`
export class AppError extends Error {
  constructor(
    readonly statusCode: 401 | 403 | 404 | 409 | 422 | 429,
    readonly code: string,
    message: string,
    readonly details?: Record<string, unknown>,
  ) {
    super(message)
  }
}

export const unauthenticated = (message = 'Bạn cần đăng nhập để tiếp tục.') =>
  new AppError(401, 'unauthenticated', message)
export const forbidden = (message = 'Bạn không có quyền thực hiện thao tác này.') =>
  new AppError(403, 'forbidden', message)
export const notFound = (message = 'Không tìm thấy dữ liệu.') => new AppError(404, 'not_found', message)
/** 409. Trùng dữ liệu của một ô thì kèm `{ field: 'studentId' }` để web gắn lỗi vào đúng ô đó. */
export const conflict = (
  message = 'Dữ liệu đã thay đổi hoặc bị trùng. Vui lòng tải lại.',
  details?: Record<string, unknown>,
) => new AppError(409, 'conflict', message, details)
/** 429. `retryAfter`: số giây còn phải chờ, web đổi thành "Thử lại sau 15 phút". */
export const rateLimited = (message = 'Bạn thao tác quá nhanh. Vui lòng thử lại sau.', retryAfter?: number) =>
  new AppError(429, 'rate_limited', message, retryAfter === undefined ? undefined : { retryAfter: Math.max(1, Math.ceil(retryAfter)) })

const FORMAT_MESSAGE: Record<string, string> = {
  email: 'Email chưa đúng, ví dụ ten@gmail.com.',
  url: 'Đường dẫn chưa đúng, ví dụ https://umt.edu.vn.',
  datetime: 'Ngày giờ chưa đúng.',
  date: 'Ngày chưa đúng.',
}
const TYPE_MESSAGE: Record<string, string> = { number: 'Phải là số.', int: 'Phải là số nguyên.', date: 'Ngày giờ chưa đúng.' }

/** Câu tiếng Việt cho lỗi Zod không có thông báo viết tay; người dùng đọc câu này ngay dưới ô nhập. */
export function zodMessage(issue: z.core.$ZodRawIssue): string {
  const { input } = issue
  if (input === undefined || input === null || (typeof input === 'string' && input.trim() === '')) return 'Không được để trống.'
  switch (issue.code) {
    case 'invalid_type':
      return TYPE_MESSAGE[issue.expected] ?? 'Giá trị chưa đúng.'
    case 'invalid_format':
      return FORMAT_MESSAGE[issue.format] ?? 'Chưa đúng định dạng.'
    case 'too_small':
      if (issue.origin === 'string') return `Cần ít nhất ${issue.minimum} ký tự.`
      if (issue.origin === 'array' || issue.origin === 'set') return `Chọn ít nhất ${issue.minimum} mục.`
      if (issue.origin === 'date') return 'Ngày giờ quá sớm.'
      return `Phải ${issue.inclusive === false ? 'lớn hơn' : 'từ'} ${issue.minimum}${issue.inclusive === false ? '' : ' trở lên'}.`
    case 'too_big':
      if (issue.origin === 'string') return `Tối đa ${issue.maximum} ký tự.`
      if (issue.origin === 'array' || issue.origin === 'set') return `Tối đa ${issue.maximum} mục.`
      if (issue.origin === 'date') return 'Ngày giờ quá muộn.'
      return `Phải ${issue.inclusive === false ? 'nhỏ hơn' : 'không quá'} ${issue.maximum}.`
    case 'invalid_value':
      return 'Lựa chọn không hợp lệ.'
    case 'invalid_union':
      return issue.errors.flat()[0]?.message ?? 'Giá trị không hợp lệ.'
    case 'unrecognized_keys':
      return `Có trường không được phép: ${issue.keys.join(', ')}.`
    default:
      return 'Giá trị không hợp lệ.'
  }
}
// Đặt một lần cho cả API. Thông báo viết tay trong schema (`.min(1, 'Nhập họ tên.')`) vẫn được ưu tiên.
z.config({ customError: zodMessage })

export function registerErrorHandler(app: FastifyInstance) {
  app.setNotFoundHandler((_request, reply) => reply.code(404).send({ error: 'not_found', message: 'Không tìm thấy.' }))

  app.setErrorHandler((error: FastifyError, request, reply) => {
    if (error instanceof AppError) {
      return reply.code(error.statusCode).send({
        ...error.details,
        error: error.code,
        message: error.message,
      })
    }
    if (error instanceof ZodError || error.statusCode === 400) {
      const issues = error instanceof ZodError ? error.issues : []
      return reply.code(422).send({ error: 'validation', message: 'Dữ liệu không hợp lệ.', issues })
    }
    // Lỗi Prisma: trùng unique (P2002) → 409, bản ghi không tồn tại (P2025) → 404.
    if (error.code === 'P2002') return reply.code(409).send({ error: 'conflict', message: 'Dữ liệu đã tồn tại.' })
    if (error.code === 'P2025') return reply.code(404).send({ error: 'not_found', message: 'Không tìm thấy dữ liệu.' })
    if (error.statusCode === 429) {
      // @fastify/rate-limit đặt sẵn header này, tính bằng giây.
      const retryAfter = Number(reply.getHeader('retry-after'))
      return reply.code(429).send({ error: 'rate_limited', message: 'Bạn thao tác quá nhanh. Vui lòng thử lại sau.', ...(retryAfter > 0 ? { retryAfter } : {}) })
    }
    if (error.statusCode && error.statusCode < 500) {
      return reply.code(error.statusCode).send({ error: 'bad_request', message: 'Yêu cầu không hợp lệ.' })
    }

    // ERR-500: ghi log đầy đủ, không lộ stack trace. Mã tham chiếu trùng header x-request-id và `reqId` trong log;
    // nằm luôn trong message vì các form chỉ hiện `error.message`.
    request.log.error(error)
    return reply.code(500).send({
      error: 'internal',
      message: `Lỗi hệ thống. Mã tham chiếu: ${request.id}`,
      requestId: request.id,
    })
  })
}
