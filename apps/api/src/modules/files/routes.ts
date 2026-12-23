import multipart from '@fastify/multipart'
import type { FastifyInstance } from 'fastify'

import type { FilePurpose } from '../../db/generated/client.js'
import { forbidden } from '../../lib/errors.js'
import { IMAGE_LIMIT } from '../../lib/rateLimit.js'
import { currentUser, requireSelf } from '../auth/rbac.js'
import {
  type FilesContext,
  fileParamsSchema,
  invalidFile,
  MAX_FILE_SIZE,
  sendShareImage,
  sendStoredFile,
  uploadFile,
  uploadPurposeSchema,
} from './service.js'

/** Ảnh trong hồ sơ của một người. */
const PORTRAITS: FilePurpose[] = ['AVATAR', 'COVER']
/** Cựu thành viên còn sửa hồ sơ và thành tích của mình. */
const ALUMNI_UPLOADS: FilePurpose[] = [...PORTRAITS, 'ACHIEVEMENT_PROOF']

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
      { preHandler: requireSelf, config: { rateLimit: { max: 30, timeWindow: '1 minute' } } },
      async (request, reply) => {
        if (!request.isMultipart()) throw invalidFile('Tụi mình chưa nhận được tệp. Bạn chọn tệp rồi tải lên lại nhé.')
        const part = await request.file()
        if (!part) throw invalidFile('Bạn chọn một tệp để tải lên nhé.')

        const field = part.fields.purpose
        const purposeValue = field && !Array.isArray(field) && field.type === 'field' ? field.value : undefined
        const purpose = uploadPurposeSchema.parse(purposeValue)
        if (currentUser(request).alumni && !ALUMNI_UPLOADS.includes(purpose)) throw forbidden('Bạn chỉ tải lên được ảnh đại diện, ảnh bìa và ảnh minh chứng của mình thôi nhé.')

        const release = await takeUploadSlot()
        try {
          const content = await part.toBuffer()
          const result = await uploadFile(context, request, { purpose, originalName: part.filename, content })
          return reply.code(201).send(result)
        } catch (error) {
          if ((error as { code?: string }).code === 'FST_REQ_FILE_TOO_LARGE') throw invalidFile('Tệp này nặng hơn 20 MB. Bạn chọn tệp nhẹ hơn nhé.')
          throw error
        } finally {
          release()
        }
      },
    )

    // Tệp công khai (ảnh bài viết, dự án, sự kiện): chỉ PUBLIC + CLEAN.
    app.get('/public/files/:id', IMAGE_LIMIT, async (request, reply) => {
      const { id } = fileParamsSchema.parse(request.params)
      return sendStoredFile(context, reply, { id, visibility: 'PUBLIC' }, 'public, max-age=86400')
    })
    app.get('/public/files/:id/share.jpg', IMAGE_LIMIT, async (request, reply) => {
      const { id } = fileParamsSchema.parse(request.params)
      return sendShareImage(context, reply, id, 'public, max-age=86400')
    })

    // Ảnh đại diện và ảnh bìa chỉ hiện trong nội bộ (MEM-10). Tài liệu (DOCUMENT) không tải ở đây mà qua D4; ảnh bảng tin có đường riêng.
    app.get('/portal/files/:id', { preHandler: requireSelf }, async (request, reply) => {
      const { id } = fileParamsSchema.parse(request.params)
      const user = currentUser(request)
      // Cựu thành viên không vào danh bạ nên chỉ xem được ảnh của mình.
      const owner = user.alumni ? { uploadedById: user.id } : {}
      return sendStoredFile(context, reply, { id, ...owner, purpose: { in: PORTRAITS }, visibility: 'INTERNAL' }, 'private, max-age=300')
    })
  }
}
