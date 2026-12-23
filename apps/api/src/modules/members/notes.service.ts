import { z } from 'zod'

import { db } from '../../db/client.js'
import { conflict, notFound } from '../../lib/errors.js'
import { AUDIT_ACTIONS, audit, type AuditActionName, AuditCategory, AuditResult } from '../audit/service.js'
import type { Prisma } from '../../db/generated/client.js'
import { lockUser } from '../privacy/consents.service.js'
import type { HandoverActor } from './handover.js'

// Việc Ban Chủ nhiệm ghi lại về một bạn: ghi chú, và đánh dấu cần hỏi thăm.

const noteSchema = z.strictObject({ text: z.string({ error: 'Bạn viết ghi chú giúp nhé.' }).trim().min(1, 'Bạn viết ghi chú giúp nhé.').max(500, 'Ghi chú dài tối đa 500 ký tự.') })
const followUpSchema = z.strictObject({ reason: z.string().trim().max(300, 'Lý do dài tối đa 300 ký tự.').optional() })

const memberAudit = (actor: HandoverActor, action: AuditActionName, targetId: string, tx: Prisma.TransactionClient, metadata?: Record<string, unknown>) =>
  audit(actor, { action, targetType: 'USER', targetId, category: AuditCategory.BUSINESS, result: AuditResult.SUCCESS, ...(metadata && { metadata }) }, tx)

export async function addMemberNote(actor: HandoverActor, id: string, rawInput: unknown) {
  const { text } = noteSchema.parse(rawInput ?? {})
  return db.$transaction(async (tx) => {
    if ((await tx.user.count({ where: { id } })) === 0) throw notFound()
    const note = await tx.memberNote.create({ data: { userId: id, authorId: actor.user!.id, body: text }, select: { id: true } })
    await memberAudit(actor, AUDIT_ACTIONS.MEMBER_NOTE_ADD, id, tx)
    return note
  })
}

/** Đưa một bạn đang sinh hoạt vào danh sách cần hỏi thăm. Đã có lượt hỏi thăm chưa xong thì 409. */
export async function markForFollowUp(actor: HandoverActor, id: string, rawInput: unknown) {
  const { reason } = followUpSchema.parse(rawInput ?? {})
  return db.$transaction(async (tx) => {
    await lockUser(tx, id)
    const user = await tx.user.findUnique({ where: { id }, select: { memberStatus: true, _count: { select: { followUps: { where: { closedAt: null } } } } } })
    if (!user) throw notFound()
    if (user.memberStatus !== 'ACTIVE') throw conflict('Bạn này đang không sinh hoạt nên không cần đánh dấu hỏi thăm.')
    if (user._count.followUps > 0) throw conflict('Bạn này đã nằm trong danh sách cần hỏi thăm rồi.')
    const row = await tx.memberFollowUp.create({ data: { userId: id, source: 'MANUAL', reason: reason || null, createdById: actor.user!.id }, select: { id: true } })
    await memberAudit(actor, AUDIT_ACTIONS.FOLLOW_UP_UPDATE, id, tx, { step: 'marked' })
    return row
  })
}
