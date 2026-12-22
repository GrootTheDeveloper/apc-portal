import { z } from 'zod'

import { AppError } from '../../lib/errors.js'

// Dịch vụ ảnh (apps/media, viết bằng Rust): nhận ảnh gốc, trả các bản WebP đã xoay đúng chiều và bỏ EXIF, GPS.

/** Dịch vụ ảnh không trả lời hoặc trả lời lạ; người gọi tự quyết lưu ảnh nguyên bản. */
export class MediaUnavailableError extends Error {
  constructor(message: string, readonly status?: number) {
    super(message)
  }
}

// Dài hơn hạn xử lý một ảnh của dịch vụ (20 giây) để nhận được câu trả lời của nó.
const TIMEOUT_MS = 30_000

const answerSchema = z.object({
  width: z.number().int().positive(),
  height: z.number().int().positive(),
  variants: z.array(z.object({ width: z.number().int().positive(), data: z.string().min(1) })).min(1),
})

const REJECTIONS: Record<string, string> = {
  invalid_image: 'Tụi mình chưa đọc được ảnh này. Bạn thử lưu lại thành JPG hoặc PNG rồi tải lên giúp tụi mình nhé.',
  too_many_pixels: 'Ảnh này lớn quá 40 triệu điểm ảnh. Bạn thu nhỏ ảnh lại rồi tải lên giúp tụi mình nhé.',
}

export async function shrinkImage(url: string, content: Buffer) {
  let status: number
  let body: unknown
  try {
    const response = await fetch(new URL('/v1/images', url), {
      method: 'POST',
      // Dùng chung vùng nhớ với tệp đang giữ, không chép thêm bản 20 MB.
      body: new Uint8Array(content.buffer as ArrayBuffer, content.byteOffset, content.byteLength),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    })
    status = response.status
    body = await response.json()
  } catch (error) {
    throw new MediaUnavailableError(error instanceof Error ? error.message : String(error))
  }

  if (status === 422) {
    const code = (body as { error?: string } | null)?.error ?? ''
    if (REJECTIONS[code]) throw new AppError(422, 'validation', REJECTIONS[code])
  }
  const answer = answerSchema.safeParse(body)
  if (status !== 200 || !answer.success) throw new MediaUnavailableError(`Dịch vụ ảnh trả ${status}`, status)

  // Bản cuối rộng nhất là ảnh chính, các bản trước nhỏ dần về đầu.
  const variants = answer.data.variants.map((item) => ({ width: item.width, content: Buffer.from(item.data, 'base64') }))
  const main = variants.pop()!
  return { width: answer.data.width, height: answer.data.height, main: main.content, small: variants }
}
