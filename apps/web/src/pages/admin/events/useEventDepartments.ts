import { useApi } from '../../../hooks/useApi'
import { useAuth } from '../../../hooks/useAuth'
import { hasRole } from '../../../lib/auth'

/** Các ban người đang đăng nhập được giao buổi cho: Ban Chủ nhiệm mọi ban, quản lý ban chỉ ban mình. API kiểm lại khi lưu. */
export function useEventDepartments() {
  const { user } = useAuth()
  const isBoard = hasRole(user, 'BOARD')
  const managed = (user?.roles ?? []).flatMap((grant) => (grant.role === 'DEPARTMENT_MANAGER' && grant.departmentId ? [grant.departmentId] : []))
  const about = useApi<{ departments: { id: string; name: string }[] }>('/public/about')
  const all = about.data?.departments ?? []
  return {
    isBoard,
    managed,
    fullName: user?.fullName ?? '',
    loading: about.loading,
    departments: isBoard ? all : all.filter((department) => managed.includes(department.id)),
    nameOf: (id: string) => all.find((department) => department.id === id)?.name,
  }
}

export type EventDepartments = ReturnType<typeof useEventDepartments>
