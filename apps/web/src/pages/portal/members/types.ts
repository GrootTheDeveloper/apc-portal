import type { Role } from '../../../lib/auth'
import type { ProjectStage } from '../../../lib/project'
import { daysUntil } from '../../../lib/vnTime'
import { departmentLabel, shortName } from '../feed/text'

export type { ProjectStage }

export type DirectoryDepartment = {
  id: string
  name: string
  code: string
}

export type DirectoryRole = {
  role: Role
  departmentId: string | null
  department: DirectoryDepartment | null
}

/** Một người trong GET /portal/members. */
export type DirectoryMember = {
  id: string
  fullName: string
  avatarUrl: string | null
  cohort: string | null
  department: DirectoryDepartment | null
  roles: DirectoryRole[]
  skills: string[]
  /** ngày vào CLB, chỉ có khi mới vào trong hai tuần */
  newSince: string | null
  /** chỉ có khi chính chủ bật chia sẻ */
  zaloPhone: string | null
}

export type MemberProject = { id: string; title: string; slug: string; stage: ProjectStage; part: string | null }

/** GET /portal/members/:id */
export type DirectoryProfile = DirectoryMember & {
  className: string | null
  tagline: string | null
  coverUrl?: string | null
  jobDescriptionUrl: string | null
  projects: MemberProject[]
  teammates: { total: number; items: { id: string; fullName: string; avatarUrl: string | null }[] }
}

/** GET /portal/members/skills: số người theo ban và kỹ năng nhiều người có, cho hàng lọc nhanh. */
export type DirectoryFilters = {
  total: number
  board: number
  departments: { id: string; name: string; count: number }[]
  items: { name: string; count: number }[]
}

export const PROJECT_STAGES: Record<ProjectStage, { label: string; className: string }> = {
  BUILDING: { label: 'Đang làm', className: 'bg-apc-gold-pale text-[#6B4700]' },
  COMING_SOON: { label: 'Sắp mở', className: 'bg-apc-gold-pale text-[#6B4700]' },
  RUNNING: { label: 'Đang chạy', className: 'bg-apc-blue-pale text-[#0B4A94]' },
  DONE: { label: 'Đã xong', className: 'bg-apc-blue-pale text-[#0B4A94]' },
}

export function safeAvatarSrc(avatarUrl: string | null): string | null {
  if (!avatarUrl) return null
  if (/^\/api\/(portal\/files|public\/files|public\/members)\//.test(avatarUrl)) {
    return avatarUrl
  }
  return null
}

/** "K2", "2" hay "Khóa 2" đều hiện là "Khóa 2". */
export function cohortLabel(cohort: string | null): string | null {
  const text = cohort?.trim()
  if (!text) return null
  const number = /^(?:kh[oó]a\s*|k)?(\d+)$/i.exec(text)?.[1]
  return number ? `Khóa ${number}` : text
}

/** Dòng dưới tên: "Ban Truyền thông, Khóa 2". */
export const memberLine = (member: { department: { name: string } | null; cohort: string | null }) =>
  [member.department ? departmentLabel(member.department.name) : 'Chưa vào ban', cohortLabel(member.cohort)].filter(Boolean).join(', ')

/** Chức danh trên hồ sơ: Ban Chủ nhiệm, "Trưởng ban Truyền thông", còn lại là tên ban. */
export function memberTitle(member: Pick<DirectoryMember, 'department' | 'roles'>): string {
  const department = member.department && departmentLabel(member.department.name)
  if (member.roles.some((grant) => grant.role === 'BOARD')) return ['Ban Chủ nhiệm', department].filter(Boolean).join(', ')
  const led = member.roles.find((grant) => grant.role === 'DEPARTMENT_MANAGER' && grant.department)?.department
  return led ? `Trưởng ban ${led.name.replace(/^Ban /, '')}` : (department ?? 'Chưa vào ban')
}

/** "Mới tham gia hôm nay", "hôm qua", "5 ngày trước". */
export function joinedText(newSince: string, now = new Date()): string {
  const days = -daysUntil(newSince, now)
  return `Mới tham gia ${days <= 0 ? 'hôm nay' : days === 1 ? 'hôm qua' : `${days} ngày trước`}`
}

/** "0900000142" → "0900 000 142" */
export const phoneText = (phone: string) => phone.replace(/^(\d{4})(\d{3})(\d{3})$/, '$1 $2 $3')

/** "Minh Anh và Khánh Vân", nhiều hơn ba người thì "Minh Anh, Khánh Vân và 3 bạn nữa". */
export function peopleText(names: readonly string[], total: number): string {
  const short = names.map(shortName)
  if (total > 3 || total > short.length) {
    const shown = short.slice(0, 2)
    return `${shown.join(', ')} và ${total - shown.length} bạn nữa`
  }
  return short.length < 2 ? short.join('') : `${short.slice(0, -1).join(', ')} và ${short.at(-1)}`
}
