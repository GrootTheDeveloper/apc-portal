import type { Me } from '../../../lib/auth'
import type { RecruitmentDepartment, RecruitmentRound } from '../../recruitment/types'
import { givenName } from './board'
import { fullDepartmentName } from './questions'

/** Link mời: mã nằm sau dấu #, nên không theo địa chỉ trang tới máy chủ hay vào log. */
export const inviteLink = (slug: string, token: string, origin = window.location.origin) => `${origin}/recruitment/${slug}/apply#${token}`

/** Tin mời để dán vào Zalo. Chưa rõ ban thì mời vào CLB. */
export function inviteMessage(fullName: string, department: string | undefined, link: string) {
  const name = givenName(fullName)
  return `Thân chào bạn${name && ` ${name}`}, APC muốn mời bạn phỏng vấn vào ${department ? fullDepartmentName(department) : 'CLB'}. Bạn mở link này để điền nốt đơn nhé, tụi mình sẽ hẹn giờ với bạn ngay sau đó: ${link}`
}

/** Đợt đang trong hạn nhận đơn thì link mời mới dùng được. */
export const isAccepting = ({ status, opensAt, closesAt }: Pick<RecruitmentRound, 'status' | 'opensAt' | 'closesAt'>, now = new Date()) =>
  status === 'OPEN' && new Date(opensAt) <= now && now < new Date(closesAt)

/** Các ban người này mời vào được: thấy cả đợt thì mọi ban của đợt, trưởng ban thì chỉ ban mình. */
export function invitableDepartments(round: Pick<RecruitmentRound, 'departments'>, user: Me | null, wholeRound: boolean): RecruitmentDepartment[] {
  if (wholeRound) return round.departments
  const managed = new Set(user?.roles.flatMap((grant) => (grant.role === 'DEPARTMENT_MANAGER' ? [grant.departmentId] : [])))
  return round.departments.filter(({ id }) => managed.has(id))
}
