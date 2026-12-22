import { db } from '../../db/client.js'
import { notFound } from '../../lib/errors.js'
import { publicCode } from '../../lib/ids.js'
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
