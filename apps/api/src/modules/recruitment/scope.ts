import { db } from '../../db/client.js'
import type { InterviewAssessment, Prisma } from '../../db/generated/client.js'
import { type AuthUser, departmentScope, hasRole } from '../auth/rbac.js'

/** Trưởng ban của ban này xem và phỏng vấn được đơn của mọi ban. */
export const PEOPLE_DEPARTMENT = 'nhan-su'

/**
 * Bộ lọc đơn mà người này được xem và xét (docs/02 mục 8.1): Ban Chủ nhiệm và trưởng ban Nhân sự là cả đợt (`{}`), trưởng
 * ban khác chỉ đơn muốn vào ban mình. Mọi API về đơn, lịch hẹn, kết quả đưa bộ lọc này vào `where`; không khớp thì trả 404.
 */
export async function applicationScope(user: AuthUser): Promise<Prisma.MembershipApplicationWhereInput> {
  if (hasRole(user, 'BOARD')) return {}
  const managed = departmentScope(user).departmentId?.in ?? []
  const people = await db.department.count({ where: { id: { in: managed }, code: PEOPLE_DEPARTMENT } })
  return people > 0 ? {} : { desiredDepartmentId: { in: managed } }
}

export const seesWholeRound = (scope: Prisma.MembershipApplicationWhereInput) => Object.keys(scope).length === 0

type Sheet = Pick<InterviewAssessment, 'interviewerId' | 'recommendation' | 'submittedAt'>

/**
 * Phiếu kín (REC-17): người có tên phỏng vấn mà chưa lưu phiếu của mình thì chưa thấy phiếu người khác. Phiếu chưa lưu của
 * người khác thì không ai thấy.
 */
export function sealAssessments<T extends Sheet>(sheets: T[], viewerId: string) {
  const waiting = sheets.some((sheet) => sheet.interviewerId === viewerId && !sheet.submittedAt)
  return sheets.map((sheet) => {
    const sealed = sheet.interviewerId !== viewerId && (waiting || !sheet.submittedAt)
    return sealed ? { ...sheet, answers: null, recommendation: null, comment: null, sealed } : { ...sheet, sealed }
  })
}
