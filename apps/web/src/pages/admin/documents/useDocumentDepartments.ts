import { useApi } from '../../../hooks/useApi'
import { useAuth } from '../../../hooks/useAuth'
import { hasRole } from '../../../lib/auth'
import type { AboutData } from '../../about/types'

/** Ban mà người đang đăng nhập được gắn tài liệu: Ban Chủ nhiệm thấy mọi ban, trưởng ban chỉ ban mình. */
export function useDocumentDepartments() {
  const { user } = useAuth()
  const board = hasRole(user, 'BOARD')
  const about = useApi<AboutData>('/public/about')
  const managed = user?.roles.flatMap((grant) => (grant.role === 'DEPARTMENT_MANAGER' && grant.departmentId ? [grant.departmentId] : [])) ?? []
  const departments = (about.data?.departments ?? []).filter((department) => board || managed.includes(department.id))
  return { board, departments, error: about.error, reload: about.reload }
}
