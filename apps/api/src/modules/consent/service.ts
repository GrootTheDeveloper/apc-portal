import { db } from '../../db/client.js'
import type { ConsentPurpose, ConsentSubjectType, Prisma } from '../../db/generated/client.js'

/**
 * Phiên bản chính sách quyền riêng tư hiện hành, lưu kèm mọi lần đồng ý (DATA-07).
 * Đổi nội dung trang /privacy thì tăng ở đây và ở `POLICY_VERSION` trong apps/web/src/pages/privacy/PrivacyPage.tsx.
 */
export const PRIVACY_POLICY_VERSION = '2026-12'

/** Các mục đích công khai thành viên tự bật/tắt (MEM-12). */
export const PUBLIC_PURPOSES = ['PUBLIC_NAME', 'PUBLIC_PHOTO', 'PUBLIC_PROFILE'] as const satisfies readonly ConsentPurpose[]

export type ConsentKey = {
  subjectType: ConsentSubjectType
  subjectId: string
  purpose: ConsentPurpose
  /** Đối tượng áp dụng, vd. `PROJECT` + id dự án. Bỏ trống là đồng ý chung. */
  targetType?: string
  targetId?: string
}

/** Đúng một đối tượng: có target thì khớp target đó, không có thì chỉ khớp dòng chung. */
function sameTarget(key: ConsentKey) {
  return { targetType: key.targetType ?? null, targetId: key.targetId ?? null }
}

/**
 * Lưu đồng ý với phiên bản chính sách hiện hành, trong transaction của thao tác gọi nó:
 *   await db.$transaction(async (tx) => {
 *     const app = await tx.membershipApplication.create({ ... })
 *     await recordConsent(tx, { subjectType: 'APPLICATION', subjectId: app.id, purpose: 'RECRUITMENT_PROCESSING' })
 *   })
 * `asked`: ghi hộ người không có tài khoản để tự bấm, kèm ai hỏi, hỏi ngày nào, qua đâu (MEM-12). Người đó tự bấm thì chỉ
 * truyền `evidence` là câu đã hiện trên màn.
 */
export function recordConsent(tx: Prisma.TransactionClient, key: ConsentKey, asked?: { askedById?: string; askedAt?: Date; evidence: string }) {
  return tx.consentRecord.create({
    data: {
      subjectType: key.subjectType,
      subjectId: key.subjectId,
      purpose: key.purpose,
      ...sameTarget(key),
      policyVersion: PRIVACY_POLICY_VERSION,
      ...asked,
    },
  })
}

/** Lời đồng ý xử lý đơn mà bạn ấy đã tự đánh dấu ở biểu mẫu ngoài: giữ ngày gốc, và ghi rõ không phải bản chính sách của web. */
export function recordImportedConsents(tx: Prisma.TransactionClient, applications: readonly { id: string; submittedAt: Date }[]) {
  return tx.consentRecord.createMany({
    data: applications.map(({ id, submittedAt }) => ({
      subjectType: 'APPLICATION' as const,
      subjectId: id,
      purpose: 'RECRUITMENT_PROCESSING' as const,
      policyVersion: 'bieu-mau-ngoai',
      grantedAt: submittedAt,
      evidence: 'Đồng ý trong biểu mẫu Microsoft Forms, nhập từ tệp',
    })),
  })
}

/** Thu hồi đồng ý đúng đối tượng: ghi revokedAt cho các dòng còn hiệu lực, không xóa dòng. Trả số dòng đã thu hồi. */
export async function revokeConsent(tx: Prisma.TransactionClient, key: ConsentKey) {
  const { count } = await tx.consentRecord.updateMany({
    where: { subjectType: key.subjectType, subjectId: key.subjectId, purpose: key.purpose, ...sameTarget(key), revokedAt: null },
    data: { revokedAt: new Date() },
  })
  return count
}

/** Thu hồi mọi đồng ý của một thành viên, mọi mục đích, chung lẫn theo từng đối tượng (B5: ẩn danh hồ sơ). */
export async function revokeAllConsents(tx: Prisma.TransactionClient, userId: string) {
  const { count } = await tx.consentRecord.updateMany({
    where: { subjectType: 'USER', subjectId: userId, revokedAt: null },
    data: { revokedAt: new Date() },
  })
  return count
}

/**
 * Những thành viên trong `userIds` đang đồng ý cho một mục đích công khai: một truy vấn cho cả danh sách. Có `target` thì
 * tính cả đồng ý riêng cho đối tượng đó, như `hasActiveConsent`.
 */
export async function consentedSubjects(
  purpose: (typeof PUBLIC_PURPOSES)[number],
  userIds: string[],
  target?: { targetType: string; targetId: string },
) {
  const rows = await db.consentRecord.findMany({
    where: {
      subjectType: 'USER',
      purpose,
      revokedAt: null,
      subjectId: { in: userIds },
      OR: [{ targetType: null, targetId: null }, ...(target ? [target] : [])],
    },
    select: { subjectId: true },
  })
  return new Set(rows.map((row) => row.subjectId))
}

/** Một người đang được web hiện tên, chưa đồng ý, hay đã đồng ý mà không còn trong CLB; để người phân công hiểu vì sao không thấy. */
export const webState = (shown: boolean, agreed: boolean) => (shown ? 'SHOWN' : agreed ? 'AWAY' : 'NO_CONSENT')

/** `true` khi còn dòng chưa thu hồi khớp đối tượng cụ thể, hoặc dòng đồng ý chung cho mục đích đó. */
export async function hasActiveConsent(key: ConsentKey) {
  const targets: Prisma.ConsentRecordWhereInput[] = [{ targetType: null, targetId: null }]
  if (key.targetType && key.targetId) targets.push({ targetType: key.targetType, targetId: key.targetId })

  const found = await db.consentRecord.findFirst({
    where: { subjectType: key.subjectType, subjectId: key.subjectId, purpose: key.purpose, revokedAt: null, OR: targets },
    select: { id: true },
  })
  return found !== null
}
