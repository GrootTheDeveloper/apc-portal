import { randomUUID } from 'node:crypto'

import type { FastifyBaseLogger, FastifyReply, FastifyRequest } from 'fastify'
import { fileTypeFromBuffer } from 'file-type'
import { z } from 'zod'

import { db } from '../../db/client.js'
import type { FilePurpose, FileScanStatus, FileVisibility, Prisma } from '../../db/generated/client.js'
import { AppError, notFound } from '../../lib/errors.js'
import { AUDIT_ACTIONS, audit, AuditCategory, AuditResult, type AuditRequestLike } from '../audit/service.js'
import { type AuthUser, currentUser, hasRole } from '../auth/rbac.js'
import { MediaUnavailableError, shrinkImage, withoutPhotoInfo } from './media.js'
import { type FileScanner, ScanUnavailableError } from './scan.js'
import { type FileStorage, readAll } from './storage.js'

// Upload tệp dùng chung (D2). Cách dùng cho các mảng khác:
//   1. Web dùng <FileUpload purpose="CONTENT_IMAGE" onUploaded={({ id }) => ...} /> (apps/web/src/components).
//   2. Lưu `id` vào bản ghi nghiệp vụ (vd Post.thumbnailUrl = `/api/public/files/${id}`).
//   3. Tệp chỉ tải được khi đã CLEAN: PUBLIC qua GET /public/files/:id, ảnh đại diện qua GET /portal/files/:id,
//      tài liệu (DOCUMENT) chỉ qua thư viện tài liệu D4.
//   4. Mọi đường trả ảnh nhận thêm `?w=<rộng>` để lấy bản nhỏ nhất đủ rộng (web: apps/web/src/lib/image.ts).
//   5. Ảnh nội dung có thêm bản JPEG ở /public/files/:id/share.jpg cho thẻ xem trước khi dán link.

/** Tối đa 20 MB (DOC-06). */
export const MAX_FILE_SIZE = 20 * 1024 * 1024

const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif']
// GIF giữ nguyên bản để còn chuyển động; loại này không chứa EXIF.
const SHRINK_TYPES = IMAGE_TYPES.filter((type) => type !== 'image/gif')
// PDF, DOCX, XLSX, PPTX (DOC-05). Không nhận tệp thực thi, SVG/HTML (chạy được script) hay định dạng khác.
const DOCUMENT_TYPES = [
  ...IMAGE_TYPES,
  'application/pdf',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
]
const ALLOWED_TYPES: Record<FilePurpose, readonly string[]> = {
  CONTENT_IMAGE: IMAGE_TYPES,
  AVATAR: IMAGE_TYPES,
  DOCUMENT: DOCUMENT_TYPES,
  COVER: IMAGE_TYPES,
  FEED_IMAGE: IMAGE_TYPES,
  EVENT_RULES: ['application/pdf'],
  RECEIPT: IMAGE_TYPES,
  ACHIEVEMENT_PROOF: IMAGE_TYPES,
}

export const uploadPurposeSchema = z.enum(['CONTENT_IMAGE', 'AVATAR', 'DOCUMENT', 'COVER', 'FEED_IMAGE', 'EVENT_RULES', 'RECEIPT', 'ACHIEVEMENT_PROOF'])
export const fileParamsSchema = z.object({ id: z.string().max(64).regex(/^[\w-]+$/, 'Mã tệp không đúng.') })
const imageQuerySchema = z.object({ w: z.coerce.number().int().min(1).max(4096).optional() })

export type FilesContext = { storage: FileStorage; scanner: FileScanner; mediaUrl?: string }

/** 422 cho tệp không hợp lệ (sai loại, quá lớn, có mã độc). */
export const invalidFile = (message: string) => new AppError(422, 'validation', message)

/**
 * Server quyết định phạm vi, không nhận từ client. Chỉ ảnh nội dung và thể lệ do DEPARTMENT_MANAGER/BOARD tải lên mới PUBLIC;
 * AVATAR luôn INTERNAL (MEM-10); DOCUMENT, COVER, FEED_IMAGE, RECEIPT, ACHIEVEMENT_PROOF luôn INTERNAL.
 */
export function decideVisibility(user: AuthUser, purpose: FilePurpose): FileVisibility {
  const canPublish = hasRole(user, 'DEPARTMENT_MANAGER') || hasRole(user, 'BOARD')
  return (purpose === 'CONTENT_IMAGE' || purpose === 'EVENT_RULES') && canPublish ? 'PUBLIC' : 'INTERNAL'
}

/** Loại tệp xác định bằng nội dung (magic bytes), không tin đuôi file hay header Content-Type. */
export async function detectMimeType(content: Buffer, purpose: FilePurpose): Promise<string> {
  const detected = await fileTypeFromBuffer(content)
  if (!detected || !ALLOWED_TYPES[purpose].includes(detected.mime)) {
    throw invalidFile(
      purpose === 'DOCUMENT'
        ? 'Tụi mình nhận ảnh JPG, PNG, WebP, GIF và tệp PDF, DOCX, XLSX, PPTX. Bạn chọn tệp khác nhé.'
        : purpose === 'EVENT_RULES'
          ? 'Thể lệ cần là tệp PDF, bạn chọn tệp khác nhé.'
          : 'Tụi mình nhận ảnh JPG, PNG, WebP hoặc GIF. Bạn chọn ảnh khác nhé.',
    )
  }
  return detected.mime
}

/** Bỏ đường dẫn và ký tự điều khiển khỏi tên gốc; chỉ dùng để hiển thị và đặt tên khi tải về. */
export function cleanFileName(name: string | undefined) {
  const base = (name ?? '').split(/[/\\]/).pop() ?? ''
  // eslint-disable-next-line no-control-regex
  const cleaned = base.replace(/[\u0000-\u001f\u007f"]/g, '').trim().slice(0, 200)
  return cleaned || 'tep'
}

/** Cờ nền trong ở đầu tệp WebP (khối VP8X, bit 0x10); ảnh không có điểm trong suốt thì bộ nén không ghi cờ này. */
export const hasTransparency = (webp: Buffer) => webp.toString('latin1', 8, 16) === 'WEBPVP8X' && ((webp[20] ?? 0) & 0x10) !== 0

export async function uploadFile(
  context: FilesContext,
  request: FastifyRequest,
  input: { purpose: FilePurpose; originalName: string | undefined; content: Buffer },
) {
  const user = currentUser(request)
  if (input.content.length === 0) throw invalidFile('Tệp này chưa có nội dung. Bạn chọn tệp khác nhé.')
  if (input.content.length > MAX_FILE_SIZE) throw invalidFile('Tệp này nặng hơn 20 MB. Bạn chọn tệp nhẹ hơn nhé.')
  const mimeType = await detectMimeType(input.content, input.purpose)
  const image = input.purpose !== 'DOCUMENT' && SHRINK_TYPES.includes(mimeType) ? await tryShrink(context, request.log, input.content) : null
  const content = image?.main ?? (input.purpose === 'DOCUMENT' ? input.content : withoutPhotoInfo(input.content))
  const originalName = cleanFileName(input.originalName)

  // Khóa ngẫu nhiên, không chứa tên gốc hay thông tin người tải lên.
  const storageKey = `files/${randomUUID()}`
  const small = image?.small ?? []
  await putImage(context, storageKey, content, image ? 'image/webp' : mimeType, small, input.purpose === 'CONTENT_IMAGE' ? image?.share : null)
  const file = await db.storedFile.create({
    data: {
      storageKey,
      originalName: image ? webpName(originalName) : originalName,
      mimeType: image ? 'image/webp' : mimeType,
      size: content.length,
      width: image?.width ?? null,
      height: image?.height ?? null,
      smallWidths: small.map((item) => item.width),
      transparent: hasTransparency(content),
      purpose: input.purpose,
      visibility: decideVisibility(user, input.purpose),
      scanStatus: 'PENDING',
      uploadedById: user.id,
    },
  })

  // Quét đúng tệp người dùng gửi, không phải bản đã mã hóa lại.
  const scanStatus = await applyScan(context, request, request.log, file, input.content)
  if (scanStatus === 'REJECTED') throw invalidFile('Tệp này có dấu hiệu chứa mã độc nên tụi mình không nhận. Bạn chọn tệp khác nhé.')
  // Chỉ trả id và trạng thái; không trả khóa hay URL kho.
  return { id: file.id, scanStatus }
}

const smallKey = (storageKey: string, width: number) => `${storageKey}-${width}`
const shareKey = (storageKey: string) => `${storageKey}-share`
const webpName = (name: string) => `${name.replace(/\.[^.]+$/, '')}.webp`

const putImage = (context: FilesContext, storageKey: string, main: Buffer, mimeType: string, small: { width: number; content: Buffer }[], share: Buffer | null | undefined) =>
  Promise.all([
    context.storage.put(storageKey, main, mimeType),
    share && context.storage.put(shareKey(storageKey), share, 'image/jpeg'),
    ...small.map((item) => context.storage.put(smallKey(storageKey, item.width), item.content, 'image/webp')),
  ])

/** Dịch vụ ảnh chưa bật hoặc không trả lời thì vẫn nhận ảnh và lưu gần như nguyên bản, chỉ bỏ tọa độ nơi chụp. Ảnh hỏng thì 422. */
async function tryShrink(context: FilesContext, log: FastifyBaseLogger, content: Buffer) {
  if (!context.mediaUrl) {
    log.warn('Chưa đặt MEDIA_URL: ảnh được lưu nguyên bản')
    return null
  }
  try {
    return await shrinkImage(context.mediaUrl, content)
  } catch (error) {
    if (!(error instanceof MediaUnavailableError)) throw error
    log.warn({ err: error.message }, 'Dịch vụ ảnh không trả lời: ảnh được lưu nguyên bản')
    return null
  }
}

type ScannableFile = { id: string; storageKey: string; smallWidths: number[]; purpose: FilePurpose; mimeType: string; size: number }

/**
 * Quét một tệp đang PENDING và chuyển trạng thái. clamd không phản hồi thì giữ PENDING (vùng cách ly)
 * để tác vụ `file-scan` quét lại. Phát hiện mã độc: REJECTED, xóa khỏi kho, ghi audit SECURITY.
 */
async function applyScan(
  context: FilesContext,
  actor: AuditRequestLike,
  log: FastifyBaseLogger,
  file: ScannableFile,
  content: Buffer,
): Promise<FileScanStatus> {
  let result
  try {
    result = await context.scanner.scan(content)
  } catch (error) {
    if (!(error instanceof ScanUnavailableError)) throw error
    log.warn({ fileId: file.id, err: error.message }, 'Chưa quét được tệp, giữ PENDING')
    return 'PENDING'
  }

  const scannedAt = new Date()
  if (result.status === 'clean') {
    if (context.scanner.mode === 'skip') {
      log.warn({ fileId: file.id }, 'FILE_SCAN_MODE=skip: tệp được đánh dấu CLEAN mà không quét mã độc')
    }
    await db.storedFile.updateMany({
      where: { id: file.id, scanStatus: 'PENDING' },
      data: { scanStatus: 'CLEAN', scannedAt },
    })
    return 'CLEAN'
  }

  // Đánh dấu REJECTED trước để tệp không bao giờ tải được, rồi mới xóa khỏi kho.
  await db.storedFile.updateMany({
    where: { id: file.id, scanStatus: 'PENDING' },
    data: { scanStatus: 'REJECTED', scannedAt },
  })
  await Promise.all([file.storageKey, shareKey(file.storageKey), ...file.smallWidths.map((width) => smallKey(file.storageKey, width))].map((key) => context.storage.delete(key)))
  await audit(actor, {
    action: AUDIT_ACTIONS.FILE_MALWARE_DETECTED,
    targetType: 'FILE',
    targetId: file.id,
    category: AuditCategory.SECURITY,
    result: AuditResult.FAILURE,
    reason: 'Phát hiện mã độc khi quét tệp tải lên',
    metadata: { signature: result.signature, purpose: file.purpose, mimeType: file.mimeType, size: file.size },
  })
  log.warn({ fileId: file.id, signature: result.signature }, 'Tệp tải lên chứa mã độc, đã từ chối')
  return 'REJECTED'
}

/**
 * Tác vụ `file-scan` (O1, mỗi phút): quét lại tệp còn PENDING do lúc upload clamd không phản hồi.
 * Bỏ qua tệp mới tạo dưới `olderThanMs` để không quét trùng với request upload đang chạy.
 */
export async function rescanPendingFiles(
  context: FilesContext,
  log: FastifyBaseLogger,
  { olderThanMs = 60_000, batchSize = 20 } = {},
) {
  const files = await db.storedFile.findMany({
    where: { scanStatus: 'PENDING', createdAt: { lt: new Date(Date.now() - olderThanMs) } },
    orderBy: { createdAt: 'asc' },
    take: batchSize,
    select: { id: true, storageKey: true, smallWidths: true, purpose: true, mimeType: true, size: true },
  })

  let scanned = 0
  for (const file of files) {
    let content: Buffer
    try {
      content = await readAll(await context.storage.get(file.storageKey))
    } catch (error) {
      log.error({ err: error, fileId: file.id }, 'Không đọc được tệp PENDING từ kho')
      continue
    }
    const status = await applyScan(context, { service: 'file-scan' }, log, file, content)
    // clamd vẫn chưa sẵn sàng: dừng lượt này, phút sau thử lại.
    if (status === 'PENDING') break
    scanned += 1
  }
  await shrinkOriginals(context, log)
  await addMissingSizes(context, log)
  return { scanned }
}

/** Ảnh dịch vụ không đọc được hoặc không còn trong kho: bỏ qua tới khi API khởi động lại, để không chặn các ảnh sau. */
const unshrinkable = new Set<string>()

/**
 * Thu nhỏ và bỏ EXIF, GPS cho ảnh còn lưu nguyên bản vì lúc tải lên dịch vụ ảnh không trả lời.
 * Dịch vụ vẫn chưa sẵn sàng thì dừng lượt này. Chạy cùng tác vụ `file-scan`.
 */
export async function shrinkOriginals(context: FilesContext, log: FastifyBaseLogger, { batchSize = 5 } = {}) {
  if (!context.mediaUrl) return { shrunk: 0 }
  const files = await db.storedFile.findMany({
    where: {
      scanStatus: 'CLEAN', width: null, purpose: { not: 'DOCUMENT' }, mimeType: { in: SHRINK_TYPES }, id: { notIn: [...unshrinkable] },
    },
    orderBy: { createdAt: 'desc' },
    take: batchSize,
    select: { id: true, storageKey: true, originalName: true, purpose: true },
  })

  let shrunk = 0
  for (const file of files) {
    let image: Awaited<ReturnType<typeof shrinkImage>>
    try {
      image = await shrinkImage(context.mediaUrl, await readAll(await context.storage.get(file.storageKey)))
    } catch (error) {
      // 504 là riêng ảnh này xử lý quá lâu, thử lại cũng vậy.
      if (error instanceof MediaUnavailableError && error.status !== 504) break
      unshrinkable.add(file.id)
      log.warn({ err: error, fileId: file.id }, 'Không thu nhỏ lại được ảnh, giữ nguyên bản')
      continue
    }
    const storageKey = `files/${randomUUID()}`
    await putImage(context, storageKey, image.main, 'image/webp', image.small, file.purpose === 'CONTENT_IMAGE' ? image.share : null)
    await db.storedFile.update({
      where: { id: file.id },
      data: {
        storageKey, originalName: webpName(file.originalName), mimeType: 'image/webp', size: image.main.length,
        width: image.width, height: image.height, smallWidths: image.small.map((item) => item.width),
      },
    })
    await context.storage.delete(file.storageKey)
    shrunk += 1
  }
  return { shrunk }
}

/** Hai cỡ thêm sau vào dịch vụ ảnh: 160 cho ảnh đại diện nhỏ, 1200 cho ảnh rộng cả màn điện thoại. */
const TINY = 160
const PHONE = 1200

/** Ảnh lưu từ trước còn thiếu hai cỡ trên: dựng từ ảnh chính rồi chỉ lưu thêm bản thiếu, bản đang có giữ nguyên. Chạy cùng tác vụ `file-scan`. */
export async function addMissingSizes(context: FilesContext, log: FastifyBaseLogger, { batchSize = 5 } = {}) {
  if (!context.mediaUrl) return { added: 0 }
  const files = await db.storedFile.findMany({
    where: {
      scanStatus: 'CLEAN', mimeType: 'image/webp', id: { notIn: [...unshrinkable] },
      OR: [
        { purpose: 'AVATAR', width: { gt: TINY }, NOT: { smallWidths: { has: TINY } } },
        { width: { gt: PHONE }, NOT: { smallWidths: { has: PHONE } } },
      ],
    },
    orderBy: { createdAt: 'desc' },
    take: batchSize,
    select: { id: true, storageKey: true, smallWidths: true },
  })

  let added = 0
  for (const file of files) {
    try {
      const { small } = await shrinkImage(context.mediaUrl, await readAll(await context.storage.get(file.storageKey)))
      const missing = small.filter((item) => !file.smallWidths.includes(item.width))
      // Dịch vụ còn là bản cũ, chưa dựng cỡ mới: chờ lượt sau, không đánh dấu ảnh hỏng.
      if (missing.length === 0) break
      await Promise.all(missing.map((item) => context.storage.put(smallKey(file.storageKey, item.width), item.content, 'image/webp')))
      const smallWidths = [...file.smallWidths, ...missing.map((item) => item.width)].sort((a, b) => a - b)
      await db.storedFile.update({ where: { id: file.id }, data: { smallWidths } })
      added += 1
    } catch (error) {
      if (error instanceof MediaUnavailableError && error.status !== 504) break
      unshrinkable.add(file.id)
      log.warn({ err: error, fileId: file.id }, 'Không dựng được bản nhỏ còn thiếu của ảnh, giữ các bản đang có')
    }
  }
  return { added }
}

/**
 * Trả nội dung tệp đã CLEAN khớp điều kiện, ngược lại 404 (không phân biệt không tồn tại / chưa quét / sai phạm vi).
 * `?w=` của request chọn bản ảnh nhỏ nhất rộng từ `w` trở lên; tệp không có bản nhỏ thì trả bản chính.
 */
export async function sendStoredFile(
  context: Pick<FilesContext, 'storage'>,
  reply: FastifyReply,
  where: Prisma.StoredFileWhereInput & { id: string },
  cacheControl: string,
) {
  const { w } = imageQuerySchema.parse(reply.request.query)
  const file = await db.storedFile.findFirst({
    where: { ...where, scanStatus: 'CLEAN' },
    select: { id: true, storageKey: true, smallWidths: true, mimeType: true, originalName: true, size: true },
  })
  if (!file) throw notFound()

  const width = w && file.smallWidths.find((small) => small >= w)
  // Nội dung chỉ đổi một lần, khi ảnh nguyên bản được thu nhỏ lại, nên mã có kèm cỡ tệp. Quyền xem đã kiểm ở trên nên 304 không lộ gì thêm.
  const etag = cacheControl.includes('no-store') ? undefined : `"${file.id}-${width ?? file.size}"`
  if (etag && reply.request.headers['if-none-match']?.includes(etag)) {
    return reply.code(304).header('ETag', etag).header('Cache-Control', cacheControl).send()
  }

  const body = await context.storage.get(width ? smallKey(file.storageKey, width) : file.storageKey)
  const isImage = IMAGE_TYPES.includes(file.mimeType)
  if (etag) reply.header('ETag', etag)
  reply
    .header('Content-Type', file.mimeType)
    .header('X-Content-Type-Options', 'nosniff')
    .header('Content-Security-Policy', "default-src 'none'; sandbox")
    .header('Cache-Control', cacheControl)
    .header('Content-Disposition', contentDisposition(isImage ? 'inline' : 'attachment', file.originalName))
  return reply.send(body)
}

/** Ảnh cho thẻ xem trước khi dán link. Ảnh chưa có bản JPEG (GIF, ảnh cũ, lúc dịch vụ ảnh nghỉ) thì trả bản chính. */
export async function sendShareImage(context: Pick<FilesContext, 'storage'>, reply: FastifyReply, id: string, cacheControl: string) {
  const where = { id, visibility: 'PUBLIC', scanStatus: 'CLEAN' } as const
  const file = await db.storedFile.findFirst({ where, select: { storageKey: true } })
  if (!file) throw notFound()
  const jpeg = await context.storage.get(shareKey(file.storageKey)).catch(() => null)
  if (!jpeg) return sendStoredFile(context, reply, where, cacheControl)
  return reply.header('Content-Type', 'image/jpeg').header('X-Content-Type-Options', 'nosniff').header('Cache-Control', cacheControl).send(jpeg)
}

/** Header Content-Disposition có tên tiếng Việt (RFC 6266): `filename` ASCII dự phòng + `filename*` UTF-8. */
export function contentDisposition(type: 'inline' | 'attachment', name: string) {
  const ascii = name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[đĐ]/g, 'd')
    .replace(/[^\x20-\x7e]/g, '_')
    .replace(/["\\]/g, '_')
  return `${type}; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(name)}`
}
