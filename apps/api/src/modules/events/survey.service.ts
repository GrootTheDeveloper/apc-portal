import type { FastifyRequest } from 'fastify'
import QRCode from 'qrcode'
import { z } from 'zod'

import { db } from '../../db/client.js'
import type { Prisma } from '../../db/generated/client.js'
import { conflict, notFound } from '../../lib/errors.js'
import { publicCode } from '../../lib/ids.js'
import { currentUser } from '../auth/rbac.js'

// Cảm nhận sau buổi (EVT-18). Câu trả lời không nối về người trả lời, không ghi nhật ký; mã khảo sát KHÔNG vào URL hay log.

const rating = z.number().int().min(1).max(5)
const surveySchema = z.strictObject({ rating })
const token = z.string().trim().min(1).max(64)

/** Lượt có mặt ở sự kiện công khai đang hỏi cảm nhận. */
export const surveyOpenWhere = (userId: string, now = new Date()) =>
  ({
    userId,
    status: 'REGISTERED',
    attendanceStatus: 'PRESENT',
    event: { surveyEnabled: true, audience: 'PUBLIC', status: { in: ['PUBLISHED', 'ENDED'] }, endAt: { lte: now } },
  }) satisfies Prisma.EventRegistrationWhereInput

const lockEvent = (tx: Prisma.TransactionClient, eventId: string) => tx.$queryRaw`SELECT id FROM events WHERE id = ${eventId} FOR UPDATE`

/**
 * Ghi lại mọi câu trả lời của buổi theo mã ngẫu nhiên. Bỏ bước này thì thứ tự dòng trong bảng vẫn là thứ tự gửi, đem so với
 * giờ mở trang là đoán ra ai chấm gì. Gọi khi đang khóa dòng sự kiện.
 */
const shuffle = (tx: Prisma.TransactionClient, eventId: string) =>
  tx.$executeRaw`WITH old AS (DELETE FROM survey_responses WHERE "eventId" = ${eventId} RETURNING *) INSERT INTO survey_responses SELECT * FROM old ORDER BY id`

async function record(tx: Prisma.TransactionClient, eventId: string, value: number) {
  const { id } = await tx.surveyResponse.create({ data: { eventId, rating: value }, select: { id: true } })
  await shuffle(tx, eventId)
  return { responseId: id }
}

const ANSWERED = 'Bạn đã trả lời câu này rồi, tụi mình cảm ơn bạn nhé.'

/** Chấm từ trong portal. Ở lượt giữ chỗ chỉ còn dấu "đã trả lời", dấu này cũng là thứ chặn bấm hai lần. */
export async function answerSurvey(request: FastifyRequest, eventId: string, rawInput: unknown) {
  const user = currentUser(request)
  const input = surveySchema.parse(rawInput)
  const where = { eventId, ...surveyOpenWhere(user.id) }
  return db.$transaction(async (tx) => {
    await lockEvent(tx, eventId)
    const { count } = await tx.eventRegistration.updateMany({ where: { ...where, surveyAnswered: false }, data: { surveyAnswered: true } })
    if (count === 0) {
      if (await tx.eventRegistration.count({ where })) throw conflict(ANSWERED)
      throw notFound('Tụi mình không tìm thấy khảo sát này.')
    }
    return record(tx, eventId, input.rating)
  })
}

// ─── MÃ CHIẾU CUỐI BUỔI ─────────────────────────────────────────────────────

const OPEN_DAYS = 7
const surveySelect = { id: true, title: true, status: true, audience: true, surveyEnabled: true, postponedAt: true, startAt: true, endAt: true } satisfies Prisma.EventSelect
type SurveyEvent = Prisma.EventGetPayload<{ select: typeof surveySelect }>

/** Chỉ hỏi ở sự kiện công khai, khi người tổ chức không tắt. */
export const asksSurvey = (event: Pick<SurveyEvent, 'surveyEnabled' | 'audience'>) => event.surveyEnabled && event.audience === 'PUBLIC'

/** Vì sao chưa trả lời được; null là được. */
function surveyBlocked(event: SurveyEvent, now = new Date()): string | null {
  if (!asksSurvey(event)) return 'Buổi này không có khảo sát.'
  if (event.status !== 'PUBLISHED' && event.status !== 'ENDED') return 'Khảo sát của buổi này đã khép lại.'
  if (event.postponedAt || event.startAt > now) return 'Buổi này chưa diễn ra nên khảo sát chưa mở. Bạn quay lại sau buổi nhé.'
  if (now.getTime() > event.endAt.getTime() + OPEN_DAYS * 24 * 60 * 60 * 1000) return 'Khảo sát của buổi này đã khép lại. Tụi mình cảm ơn bạn đã ghé nhé.'
  return null
}

/** Mở khảo sát để chiếu. Mã đứng sau dấu # trong link nên không tới máy chủ. */
export async function openSurvey(eventId: string, webUrl: string) {
  const event = await db.event.findUnique({ where: { id: eventId }, select: surveySelect })
  if (!event) throw notFound('Tụi mình không tìm thấy buổi này.')
  const blocked = surveyBlocked(event)
  if (blocked) throw conflict(blocked)
  await db.event.updateMany({ where: { id: eventId, surveyToken: null }, data: { surveyToken: publicCode() } })
  const { surveyToken } = await db.event.findUniqueOrThrow({ where: { id: eventId }, select: { surveyToken: true } })
  return {
    qrSvg: await QRCode.toString(`${webUrl}/survey#${surveyToken}`, {
      type: 'svg',
      margin: 0,
      errorCorrectionLevel: 'M',
      color: { dark: '#081F3D', light: '#FFFFFF' },
    }),
    ...(await getSurveyScreen(eventId)),
  }
}

/** Số bạn đã trả lời, màn chiếu đọc lại vài giây một lần. */
export const getSurveyScreen = async (eventId: string) => ({ answered: await db.surveyResponse.count({ where: { eventId } }) })

const lookupSchema = z.strictObject({ token })
const publicAnswerSchema = z.strictObject({ token, rating })
const commentSchema = z.strictObject({
  responseId: z.uuid(),
  comment: z.string().trim().min(1, 'Bạn viết vài chữ rồi gửi giúp tụi mình nhé.').max(500, 'Góp ý hơi dài, bạn rút còn 500 chữ cái giúp tụi mình nhé.'),
})

async function eventByToken(value: string) {
  const event = await db.event.findUnique({ where: { surveyToken: value }, select: surveySelect })
  if (!event) throw notFound('Tụi mình không tìm thấy khảo sát này. Bạn quét lại mã trên màn chiếu giúp nhé.')
  const blocked = surveyBlocked(event)
  if (blocked) throw conflict(blocked)
  return event
}

/** Người đang đăng nhập mà có giữ chỗ thì biết là đã trả lời chưa; khách thì trình duyệt tự nhớ. */
const mySeat = (request: FastifyRequest, eventId: string) =>
  request.user && !request.user.pendingActivation && !request.user.pendingTwoFactor ? ({ eventId, userId: request.user.id, status: 'REGISTERED' } satisfies Prisma.EventRegistrationWhereInput) : null

export async function lookupSurvey(request: FastifyRequest, rawInput: unknown) {
  const event = await eventByToken(lookupSchema.parse(rawInput).token)
  const seat = mySeat(request, event.id)
  const answered = seat !== null && (await db.eventRegistration.count({ where: { ...seat, surveyAnswered: true } })) > 0
  return { title: event.title, answered }
}

/** Trả lời từ mã QR, không cần đăng nhập. */
export async function answerPublicSurvey(request: FastifyRequest, rawInput: unknown) {
  const input = publicAnswerSchema.parse(rawInput)
  const event = await eventByToken(input.token)
  const seat = mySeat(request, event.id)
  return db.$transaction(async (tx) => {
    await lockEvent(tx, event.id)
    if (seat) {
      const { count } = await tx.eventRegistration.updateMany({ where: { ...seat, surveyAnswered: false }, data: { surveyAnswered: true } })
      if (count === 0 && (await tx.eventRegistration.count({ where: seat }))) throw conflict(ANSWERED)
    }
    return record(tx, event.id, input.rating)
  })
}

/** Góp ý thêm cho câu trả lời vừa gửi. Mã câu trả lời chỉ người vừa gửi có, và mỗi câu góp ý một lần. */
export async function commentSurvey(rawInput: unknown) {
  const { responseId, comment } = commentSchema.parse(rawInput)
  return db.$transaction(async (tx) => {
    const response = await tx.surveyResponse.findUnique({ where: { id: responseId }, select: { eventId: true } })
    if (!response) throw notFound('Tụi mình không tìm thấy câu trả lời này.')
    await lockEvent(tx, response.eventId)
    const { count } = await tx.surveyResponse.updateMany({ where: { id: responseId, comment: null }, data: { comment } })
    if (count === 0) throw conflict('Bạn đã gửi góp ý cho buổi này rồi, tụi mình cảm ơn bạn nhé.')
    await shuffle(tx, response.eventId)
    return { ok: true }
  })
}
