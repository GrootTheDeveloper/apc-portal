import type { FastifyRequest } from 'fastify'
import { z } from 'zod'

import { db } from '../../db/client.js'
import { conflict, notFound } from '../../lib/errors.js'
import { AUDIT_ACTIONS, audit, AuditCategory, AuditResult } from '../audit/service.js'
import { currentUser } from '../auth/rbac.js'
import { MESSAGE_KEYS, type MessageKey, messageOf, templateProblem } from './messages.js'
import { enqueueEmail } from './service.js'

const keyParams = z.object({ key: z.string() })

function parseKey(rawParams: unknown): MessageKey {
  const { key } = keyParams.parse(rawParams)
  const found = MESSAGE_KEYS.find((item) => item === key)
  if (!found) throw notFound()
  return found
}

/** `updatedAt` của bản đang thấy; null là đang thấy lời gốc. */
const seenSchema = z.object({ updatedAt: z.iso.datetime().nullable() })

const STALE = 'Mẫu này vừa được người khác sửa. Bạn tải lại để xem bản mới nhé.'

export async function listMessages() {
  const saved = await db.messageTemplate.findMany({
    where: { key: { in: MESSAGE_KEYS } },
    select: { key: true, subject: true, body: true, updatedAt: true },
  })
  return {
    items: MESSAGE_KEYS.map((key) => {
      const message = messageOf(key)
      const row = saved.find((item) => item.key === key)
      return {
        key,
        group: message.group,
        label: message.label,
        sentWhen: message.sentWhen,
        channel: message.channel,
        subject: row?.subject ?? message.subject,
        body: row?.body ?? message.body,
        samples: message.samples,
        note: message.note ?? null,
        button: message.button ?? null,
        buttonKind: message.buttonKind ?? 'primary',
        image: message.image ?? null,
        isDefault: !row,
        updatedAt: row?.updatedAt ?? null,
      }
    }),
  }
}

const auditChange = (request: FastifyRequest, key: MessageKey, change: 'update' | 'reset', tx: Parameters<typeof audit>[2]) =>
  audit(request, {
    action: AUDIT_ACTIONS.EMAIL_UPDATE_CONFIG, targetType: 'MESSAGE_TEMPLATE', targetId: key,
    category: AuditCategory.BUSINESS, result: AuditResult.SUCCESS, metadata: { change },
  }, tx)

export async function saveMessage(request: FastifyRequest, rawParams: unknown, rawBody: unknown) {
  const key = parseKey(rawParams)
  const line = (field: 'subject' | 'body', max: number) =>
    z.string().trim().min(1).max(max).superRefine((value, context) => {
      const problem = templateProblem(key, field, value)
      if (problem) context.addIssue({ code: 'custom', message: problem })
    })
  // Tin chỉ nhắn Zalo không có tiêu đề: giữ tiêu đề gốc.
  const fixed = messageOf(key)
  const subject = fixed.channel === 'ZALO' ? z.string().optional().transform(() => fixed.subject) : line('subject', 200)
  const { updatedAt, ...data } = seenSchema.extend({ subject, body: line('body', 4000) }).parse(rawBody)
  const updatedById = currentUser(request).id

  return db.$transaction(async (tx) => {
    if (updatedAt === null) {
      // Hai người cùng sửa từ lời gốc: người sau đụng khóa chính.
      const { count } = await tx.messageTemplate.createMany({ data: { key, ...data, updatedById }, skipDuplicates: true })
      if (!count) throw conflict(STALE)
    } else {
      const { count } = await tx.messageTemplate.updateMany({ where: { key, updatedAt: new Date(updatedAt) }, data: { ...data, updatedById } })
      if (!count) throw conflict(STALE)
    }
    await auditChange(request, key, 'update', tx)
    return tx.messageTemplate.findUniqueOrThrow({ where: { key }, select: { key: true, subject: true, body: true, updatedAt: true } })
  })
}

/** Về lời gốc: bỏ dòng đã sửa. */
export async function resetMessage(request: FastifyRequest, rawParams: unknown, rawBody: unknown) {
  const key = parseKey(rawParams)
  const { updatedAt } = z.object({ updatedAt: z.iso.datetime() }).parse(rawBody)
  await db.$transaction(async (tx) => {
    const { count } = await tx.messageTemplate.deleteMany({ where: { key, updatedAt: new Date(updatedAt) } })
    if (!count) throw conflict(STALE)
    await auditChange(request, key, 'reset', tx)
  })
}

/** Gửi bản đã lưu, điền dữ liệu mẫu, tới email của chính người bấm. */
export async function testMessage(userId: string, rawParams: unknown) {
  const key = parseKey(rawParams)
  if (messageOf(key).channel !== 'EMAIL') throw conflict('Mẫu này chỉ dùng để nhắn Zalo, tụi mình không gửi qua email.')
  const user = await db.user.findUnique({ where: { id: userId }, select: { email: true } })
  if (!user) throw notFound()
  return enqueueEmail(db, { type: 'TEMPLATE_TEST', to: user.email, refType: 'MESSAGE_TEMPLATE', refId: key })
}
