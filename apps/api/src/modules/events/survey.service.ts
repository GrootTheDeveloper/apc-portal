import type { FastifyRequest } from 'fastify'
import { z } from 'zod'

import { db } from '../../db/client.js'
import type { Prisma } from '../../db/generated/client.js'
import { conflict, notFound } from '../../lib/errors.js'
import { currentUser } from '../auth/rbac.js'

const surveySchema = z.strictObject({ rating: z.number().int().min(1).max(5) })

/** Lượt có mặt ở sự kiện công khai đang hỏi cảm nhận (EVT-18). */
export const surveyOpenWhere = (userId: string, now = new Date()) =>
  ({
    userId,
    status: 'REGISTERED',
    attendanceStatus: 'PRESENT',
    event: { surveyEnabled: true, audience: 'PUBLIC', status: { in: ['PUBLISHED', 'ENDED'] }, endAt: { lte: now } },
  }) satisfies Prisma.EventRegistrationWhereInput

/**
 * Ghi một mức cảm nhận. Câu trả lời không nối về người trả lời và không ghi nhật ký: ở lượt giữ chỗ chỉ còn dấu "đã trả
 * lời", dấu này cũng là thứ chặn bấm hai lần.
 */
export async function answerSurvey(request: FastifyRequest, eventId: string, rawInput: unknown) {
  const user = currentUser(request)
  const { rating } = surveySchema.parse(rawInput)
  const where = { eventId, ...surveyOpenWhere(user.id) }
  return db.$transaction(async (tx) => {
    const { count } = await tx.eventRegistration.updateMany({ where: { ...where, surveyAnswered: false }, data: { surveyAnswered: true } })
    if (count === 0) {
      if (await tx.eventRegistration.count({ where })) throw conflict('Bạn đã trả lời câu này rồi, tụi mình cảm ơn bạn nhé.')
      throw notFound('Không tìm thấy khảo sát này.')
    }
    const { id } = await tx.surveyResponse.create({ data: { eventId, rating }, select: { id: true } })
    return { responseId: id }
  })
}
