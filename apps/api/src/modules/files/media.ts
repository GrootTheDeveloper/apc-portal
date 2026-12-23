import { z } from 'zod'

import { AppError } from '../../lib/errors.js'

// Dịch vụ ảnh (apps/media, viết bằng Rust): nhận ảnh gốc, trả các bản WebP và một bản JPEG để dán link, đã xoay đúng chiều và bỏ EXIF, GPS.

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
  share: z.string().min(1).optional(),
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
  const share = answer.data.share === undefined ? null : Buffer.from(answer.data.share, 'base64')
  return { width: answer.data.width, height: answer.data.height, main: main.content, small: variants, share }
}

const EXIF = 'Exif\0\0'

/** Chiều xoay (1 tới 8) ghi trong một khối EXIF; không có thì null. */
function orientationOf(segment: Buffer) {
  if (segment.toString('latin1', 4, 10) !== EXIF) return null
  const tiff = segment.subarray(10)
  const little = tiff.toString('latin1', 0, 2) === 'II'
  const u16 = (at: number) => (at + 2 > tiff.length ? 0 : little ? tiff.readUInt16LE(at) : tiff.readUInt16BE(at))
  const first = tiff.length < 8 ? 0 : little ? tiff.readUInt32LE(4) : tiff.readUInt32BE(4)
  for (let index = 0; index < u16(first); index += 1) {
    const entry = first + 2 + index * 12
    if (u16(entry) === 0x0112) return u16(entry + 8)
  }
  return null
}

/**
 * Bỏ EXIF và XMP (có tọa độ nơi chụp) khỏi ảnh JPEG, chỉ giữ chiều xoay. Dùng khi dịch vụ ảnh không trả lời và ảnh phải lưu
 * gần như nguyên bản. Loại ảnh khác trả nguyên.
 */
export function withoutPhotoInfo(content: Buffer): Buffer {
  if (content.length < 4 || content.readUInt16BE(0) !== 0xffd8) return content
  const parts = [content.subarray(0, 2)]
  let at = 2
  // Các khối đứng trước phần hình (0xDA): 0xFF, loại, độ dài 2 byte tính cả chính nó.
  while (at + 4 <= content.length && content[at] === 0xff && content[at + 1] !== 0xda) {
    const end = at + 2 + content.readUInt16BE(at + 2)
    const segment = content.subarray(at, end)
    if (content[at + 1] !== 0xe1) parts.push(segment)
    else {
      const turn = orientationOf(segment)
      if (turn) parts.push(Buffer.from([0xff, 0xe1, 0, 34, ...Buffer.from(EXIF, 'latin1'), 0x4d, 0x4d, 0, 42, 0, 0, 0, 8, 0, 1, 0x01, 0x12, 0, 3, 0, 0, 0, 1, 0, turn & 0xff, 0, 0, 0, 0, 0, 0]))
    }
    at = end
  }
  return Buffer.concat([...parts, content.subarray(at)])
}
