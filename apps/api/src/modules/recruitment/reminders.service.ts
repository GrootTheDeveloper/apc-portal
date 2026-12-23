import { db } from '../../db/client.js'
import { conflict, notFound } from '../../lib/errors.js'
import { publicCode } from '../../lib/ids.js'
import { startOfVnDay } from '../../lib/vnTime.js'
import { recordConsent, revokeConsent } from '../consent/service.js'
import { CancelReminderSchema, ReminderSchema } from './validation.js'

/** Ghi tên chờ nhắc khi mở đợt (REC-20). Số đã có thì cập nhật dòng cũ; phản hồi luôn cùng dạng, không cho biết số đã có hay chưa. */
export async function createReminder(rawBody: unknown) {
  const { fullName, phoneNumber, source } = ReminderSchema.parse(rawBody)
  return db.$transaction(async (tx) => {
    const { id, code } = await tx.recruitmentReminder.upsert({
      where: { phoneNumber },
      create: { fullName, phoneNumber, source, code: publicCode() },
      // Đợt trước đã nhắn rồi mà ghi tên lại nghĩa là muốn được nhắc tiếp.
      update: { fullName, source, contactedAt: null },
      select: { id: true, code: true },
    })
    await recordConsent(tx, { subjectType: 'RECRUITMENT_REMINDER', subjectId: id, purpose: 'RECRUITMENT_REMINDER' })
    return { code }
  })
}

/** Tự xóa tên: xóa hẳn dòng, không lưu trữ (ngoại lệ của BR-13). */
export async function cancelReminder(rawBody: unknown) {
  const { code } = CancelReminderSchema.parse(rawBody)
  await db.$transaction(async (tx) => {
    const row = await tx.recruitmentReminder.findUnique({ where: { code }, select: { id: true } })
    const { count } = await tx.recruitmentReminder.deleteMany({ where: { code } })
    if (!row || count === 0) throw notFound('Tên bạn không còn trong danh sách nhắc nữa.')
    await revokeConsent(tx, { subjectType: 'RECRUITMENT_REMINDER', subjectId: row.id, purpose: 'RECRUITMENT_REMINDER' })
  })
  return { ok: true }
}

/** Các bạn đang chờ đợt mới, kèm bạn vừa được nhắn hôm nay để khỏi nhắn trùng. Nhắn từ hôm trước thì đã hết lý do giữ tên. */
export async function listReminders() {
  const items = await db.recruitmentReminder.findMany({
    where: { OR: [{ contactedAt: null }, { contactedAt: { gte: startOfVnDay(new Date()) } }] },
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    take: 500,
    select: { id: true, fullName: true, phoneNumber: true, source: true, contactedAt: true },
  })
  return { items }
}

/** Ghi lại đã nhắn link nộp đơn. Nhắn rồi thì tên sẽ bị xóa, nên chỉ ghi khi có đợt đang nhận đơn. */
export async function markReminded(id: string) {
  const reminder = await db.recruitmentReminder.findUnique({ where: { id }, select: { id: true } })
  if (!reminder) throw notFound('Bạn ấy vừa tự xóa tên khỏi danh sách rồi.')
  const now = new Date()
  const open = await db.recruitmentRound.count({ where: { status: 'OPEN', opensAt: { lte: now }, closesAt: { gt: now } } })
  if (open === 0) throw conflict('Chưa có đợt nào đang nhận đơn. Bạn mở đợt rồi hãy nhắn để các bạn có link nộp đơn nhé.')
  await db.recruitmentReminder.updateMany({ where: { id, contactedAt: null }, data: { contactedAt: now } })
  return { ok: true }
}
