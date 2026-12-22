import { z } from 'zod'

import { db } from '../../db/client.js'
import { conflict } from '../../lib/errors.js'
import { applyWebLevel, lockUser, type WebLevel } from '../privacy/consents.service.js'

export const answerSchema = z.strictObject({ answer: z.enum(['NAME_PHOTO', 'FULL', 'DECLINE']) })

/** Trả lời lời mời lên trang Gương mặt. Không có lời mời, hoặc đã trả lời rồi, thì 409: đổi ý sau này ở trang Quyền riêng tư. */
export async function answerInvite(userId: string, rawInput: unknown) {
  const { answer } = answerSchema.parse(rawInput)
  const level: WebLevel = answer === 'DECLINE' ? 'OFF' : answer
  await db.$transaction(async (tx) => {
    await lockUser(tx, userId)
    const invite = await tx.faceCard.findFirst({ where: { userId, invitedAt: { not: null }, answeredAt: null }, select: { id: true } })
    if (!invite) throw conflict('Lời mời này đã được trả lời rồi. Bạn đổi lại ở mục Quyền riêng tư nhé.')
    await applyWebLevel(tx, userId, level)
  })
  return { level }
}
