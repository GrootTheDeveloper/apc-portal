import type { Prisma } from '../../db/generated/client.js'

/** Loại thông báo ở chuông và đối tượng nó trỏ tới. Thêm loại mới thì thêm chỗ đọc ở `loadTargets` (service.ts). */
export const NOTICE_REFS = {
  COMMENT_REPLY: 'FEED_COMMENT',
  DEPARTMENT_POST: 'FEED_POST',
  EVENT_TIME_CHANGED: 'EVENT',
  EVENT_CANCELLED: 'EVENT',
  FEATURE_INVITE: 'USER',
  CERTIFICATE_READY: 'CERTIFICATE',
  DATA_REQUEST_DONE: 'DATA_REQUEST',
  TASK_ASSIGNED: 'DEPARTMENT_TASK',
  APPEAL_ANSWERED: 'EVENT',
  HANDOVER_ASSIGNED: 'HANDOVER',
  ACHIEVEMENT_APPROVED: 'ACHIEVEMENT',
  ACHIEVEMENT_RETURNED: 'ACHIEVEMENT',
} as const

export type NoticeType = keyof typeof NOTICE_REFS

/**
 * Báo ở chuông, gọi trong transaction của thao tác nghiệp vụ. Chỉ lưu tham chiếu, chữ dựng lúc đọc:
 *   await notify(tx, { type: 'CERTIFICATE_READY', refId: certificate.id, userIds: [certificate.userId] })
 * Người gây ra (`actorId`) không tự nhận. Báo lại cùng một đối tượng thì dòng cũ thành chưa đọc, không thêm dòng.
 */
export async function notify(
  tx: Prisma.TransactionClient,
  { type, refId, userIds, actorId = null }: { type: NoticeType; refId: string; userIds: readonly (string | null)[]; actorId?: string | null },
) {
  const recipients = [...new Set(userIds)].filter((id): id is string => id !== null && id !== actorId)
  if (recipients.length === 0) return
  const key = { type, refType: NOTICE_REFS[type], refId }
  const fresh = { actorId, readAt: null, createdAt: new Date() }
  await tx.memberNotice.updateMany({ where: { ...key, userId: { in: recipients } }, data: fresh })
  await tx.memberNotice.createMany({ data: recipients.map((userId) => ({ ...key, ...fresh, userId })), skipDuplicates: true })
}
