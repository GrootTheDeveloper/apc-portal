import multipart from '@fastify/multipart'
import type { FastifyInstance } from 'fastify'

import { requireAuth } from '../auth/rbac.js'
import {
  type FilesContext,
  fileParamsSchema,
  invalidFile,
  MAX_FILE_SIZE,
  sendStoredFile,
  uploadFile,
  uploadPurposeSchema,
} from './service.js'

/** Mỗi lượt tải giữ cả tệp trong bộ nhớ, nên chỉ nhận vài tệp một lúc; lượt sau chờ, chưa đọc thân request. */
const MAX_UPLOADS = 4
let uploading = 0
const waiting: (() => void)[] = []

async function takeUploadSlot() {
  if (uploading < MAX_UPLOADS) uploading += 1
  else await new Promise<void>((resolve) => waiting.push(resolve))
  return () => {
    const next = waiting.shift()
    if (next) next()
    else uploading -= 1
  }
}

export function filesRoutes(context: FilesContext) {
  return async function registerFilesRoutes(app: FastifyInstance) {
    // Đăng ký trong plugin này để chỉ route tệp nhận multipart. Một request chỉ một tệp.
    await app.register(multipart, {
      limits: { fileSize: MAX_FILE_SIZE, files: 1, fields: 5, fieldSize: 1024, parts: 6 },
    })

    // Form gửi trường `purpose` TRƯỚC trường `file` (multipart đọc tuần tự).
    app.post(
      '/portal/files',
      { preHandler: requireAuth, config: { rateLimit: { max: 30, timeWindow: '1 minute' } } },
      async (request, reply) => {
        if (!request.isMultipart()) throw invalidFile('Cần gửi tệp dạng multipart/form-data.')
        const part = await request.file()
        if (!part) throw invalidFile('Chưa chọn tệp.')

        const field = part.fields.purpose
        const purposeValue = field && !Array.isArray(field) && field.type === 'field' ? field.value : undefined
        const purpose = uploadPurposeSchema.parse(purposeValue)

        const release = await takeUploadSlot()
        try {
          const content = await part.toBuffer()
          const result = await uploadFile(context, request, { purpose, originalName: part.filename, content })
          return reply.code(201).send(result)
        } catch (error) {
          if ((error as { code?: string }).code === 'FST_REQ_FILE_TOO_LARGE') throw invalidFile('Tệp vượt quá 20 MB.')
          throw error
        } finally {
          release()
        }
      },
    )

    // Tệp công khai (ảnh bài viết, dự án, sự kiện): chỉ PUBLIC + CLEAN.
    // 300 lượt/phút mỗi IP: rộng hơn các route khác vì một trang có hơn chục ảnh và cả lớp có thể chung một mạng.
    app.get('/public/files/:id', { config: { rateLimit: { max: 300, timeWindow: '1 minute' } } }, async (request, reply) => {
      const { id } = fileParamsSchema.parse(request.params)
      return sendStoredFile(context, reply, { id, visibility: 'PUBLIC' }, 'public, max-age=86400')
    })

    // Ảnh đại diện và ảnh bìa chỉ hiện trong nội bộ (MEM-10). Tài liệu (DOCUMENT) không tải ở đây mà qua D4; ảnh bảng tin có đường riêng.
    app.get('/portal/files/:id', { preHandler: requireAuth }, async (request, reply) => {
      const { id } = fileParamsSchema.parse(request.params)
      return sendStoredFile(context, reply, { id, purpose: { in: ['AVATAR', 'COVER'] }, visibility: 'INTERNAL' }, 'private, max-age=300')
    })
  }
}
