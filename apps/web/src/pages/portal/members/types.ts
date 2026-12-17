import type { Role } from '../../../lib/auth'
import { ROLE_LABEL } from '../../admin/members/members.types'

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

export type DirectoryMember = {
  id: string
  fullName: string
  avatarUrl: string | null
  department: DirectoryDepartment | null
  roles: DirectoryRole[]
  skills: string[]
  interestAreas: string[]
}

export function safeAvatarSrc(avatarUrl: string | null): string | null {
  if (!avatarUrl) return null
  if (avatarUrl.startsWith('/api/portal/files/') || avatarUrl.startsWith('/api/public/files/')) {
    return avatarUrl
  }
  return null
}

export function formatDirectoryRole(grant: DirectoryRole): string {
  const label = ROLE_LABEL[grant.role]
  if (grant.role === 'DEPARTMENT_MANAGER' && grant.department) {
    return `${label} · ${grant.department.name}`
  }
  return label
}
