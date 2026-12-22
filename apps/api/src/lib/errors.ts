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
export const forbidden = (message = 'Tài khoản của bạn chưa có quyền làm việc này. Nếu cần, bạn nhắn Ban Chủ nhiệm nhé.') =>
  new AppError(403, 'forbidden', message)
export const notFound = (message = 'Tụi mình không tìm thấy nội dung này. Bạn tải lại trang rồi thử lại nhé.') => new AppError(404, 'not_found', message)
/** 409. Trùng dữ liệu của một ô thì kèm `{ field: 'studentId' }` để web gắn lỗi vào đúng ô đó. */
export const conflict = (
  message = 'Thông tin này vừa thay đổi hoặc bị trùng. Bạn tải lại trang rồi thử lại nhé.',
  details?: Record<string, unknown>,
) => new AppError(409, 'conflict', message, details)
/** 429. `retryAfter`: số giây còn phải chờ, web đổi thành "Thử lại sau 15 phút". */
export const rateLimited = (message = 'Bạn vừa thử nhiều lần liên tiếp. Bạn đợi một lát rồi thử lại nhé.', retryAfter?: number) =>
  new AppError(429, 'rate_limited', message, retryAfter === undefined ? undefined : { retryAfter: Math.max(1, Math.ceil(retryAfter)) })

const FORMAT_MESSAGE: Record<string, string> = {
  email: 'Email chưa đúng, ví dụ ten@gmail.com.',
  url: 'Đường dẫn chưa đúng, ví dụ https://umt.edu.vn.',
  datetime: 'Ngày giờ này chưa đúng, bạn chọn lại nhé.',
  date: 'Ngày này chưa đúng, bạn chọn lại nhé.',
}
const TYPE_MESSAGE: Record<string, string> = { number: 'Bạn điền ô này bằng số nhé.', int: 'Bạn điền ô này bằng số nguyên nhé.', date: 'Ngày giờ này chưa đúng, bạn chọn lại nhé.' }

/** Câu tiếng Việt cho lỗi Zod không có thông báo viết tay; người dùng đọc câu này ngay dưới ô nhập. */
export function zodMessage(issue: z.core.$ZodRawIssue): string {
  const { input } = issue
  if (input === undefined || input === null || (typeof input === 'string' && input.trim() === '')) return 'Phần này còn trống, bạn điền giúp nhé.'
  switch (issue.code) {
    case 'invalid_type':
      return TYPE_MESSAGE[issue.expected] ?? 'Phần này chưa đúng, bạn xem lại nhé.'
    case 'invalid_format':
      return FORMAT_MESSAGE[issue.format] ?? 'Phần này chưa đúng cách viết, bạn xem lại nhé.'
    case 'too_small':
      if (issue.origin === 'string') return `Bạn viết ít nhất ${issue.minimum} ký tự nhé.`
      if (issue.origin === 'array' || issue.origin === 'set') return `Bạn chọn ít nhất ${issue.minimum} mục nhé.`
      if (issue.origin === 'date') return 'Ngày giờ này sớm quá, bạn chọn muộn hơn nhé.'
      return `Số này cần ${issue.inclusive === false ? 'lớn hơn' : 'từ'} ${issue.minimum}${issue.inclusive === false ? '' : ' trở lên'}.`
    case 'too_big':
      if (issue.origin === 'string') return `Phần này dài tối đa ${issue.maximum} ký tự, bạn viết gọn lại nhé.`
      if (issue.origin === 'array' || issue.origin === 'set') return `Bạn chọn tối đa ${issue.maximum} mục nhé.`
      if (issue.origin === 'date') return 'Ngày giờ này muộn quá, bạn chọn sớm hơn nhé.'
      return `Số này ${issue.inclusive === false ? 'cần nhỏ hơn' : 'tối đa là'} ${issue.maximum}.`
    case 'invalid_value':
      return 'Lựa chọn này không có trong danh sách, bạn chọn lại nhé.'
    case 'invalid_union':
      return issue.errors.flat()[0]?.message ?? 'Phần này chưa đúng, bạn xem lại nhé.'
    case 'unrecognized_keys':
      return `Có phần tụi mình không nhận: ${issue.keys.join(', ')}. Bạn tải lại trang rồi thử lại nhé.`
    default:
      return 'Phần này chưa đúng, bạn xem lại nhé.'
  }
}
// Đặt một lần cho cả API. Thông báo viết tay trong schema (`.min(1, 'Nhập họ tên.')`) vẫn được ưu tiên.
z.config({ customError: zodMessage })

export function registerErrorHandler(app: FastifyInstance) {
  app.setNotFoundHandler((_request, reply) => reply.code(404).send({ error: 'not_found', message: 'Tụi mình không tìm thấy nội dung này.' }))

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
      return reply.code(422).send({ error: 'validation', message: 'Có phần chưa đúng, bạn xem lại giúp tụi mình nhé.', issues })
    }
    // Lỗi Prisma: trùng unique (P2002) → 409, bản ghi không tồn tại (P2025) → 404.
    if (error.code === 'P2002') return reply.code(409).send({ error: 'conflict', message: 'Thông tin này đã có rồi, bạn kiểm tra lại nhé.' })
    if (error.code === 'P2025') return reply.code(404).send({ error: 'not_found', message: 'Tụi mình không tìm thấy nội dung này. Bạn tải lại trang rồi thử lại nhé.' })
    if (error.statusCode === 429) {
      // @fastify/rate-limit đặt sẵn header này, tính bằng giây.
      const retryAfter = Number(reply.getHeader('retry-after'))
      return reply.code(429).send({ error: 'rate_limited', message: 'Bạn vừa thử nhiều lần liên tiếp. Bạn đợi một lát rồi thử lại nhé.', ...(retryAfter > 0 ? { retryAfter } : {}) })
    }
    if (error.statusCode && error.statusCode < 500) {
      return reply.code(error.statusCode).send({ error: 'bad_request', message: 'Tụi mình chưa đọc được yêu cầu này. Bạn tải lại trang rồi thử lại nhé.' })
    }

    // ERR-500: ghi log đầy đủ, không lộ stack trace. Mã tham chiếu trùng header x-request-id và `reqId` trong log;
    // nằm luôn trong message vì các form chỉ hiện `error.message`.
    request.log.error(error)
    return reply.code(500).send({
      error: 'internal',
      message: `Web đang gặp trục trặc, bạn thử lại sau ít phút nhé. Nếu vẫn chưa được, bạn gửi CLB mã tham chiếu: ${request.id}`,
      requestId: request.id,
    })
  })
}
