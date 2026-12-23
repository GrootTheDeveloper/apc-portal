import { useApi } from '../../../hooks/useApi'
import { useAuth } from '../../../hooks/useAuth'
import { hasRole } from '../../../lib/auth'
import { departmentText } from './eventText'

/** Các ban người đang đăng nhập được giao buổi cho: Ban Chủ nhiệm mọi ban, quản lý ban chỉ ban mình. API kiểm lại khi lưu. */
export function useEventDepartments() {
  const { user } = useAuth()
  const isBoard = hasRole(user, 'BOARD')
  const managed = (user?.roles ?? []).flatMap((grant) => (grant.role === 'DEPARTMENT_MANAGER' && grant.departmentId ? [grant.departmentId] : []))
  const { data, loading, error, reload } = useApi<{ departments: { id: string; name: string }[] }>('/public/about')
  const all = data?.departments ?? []
  return {
    isBoard,
    managed,
    fullName: user?.fullName ?? '',
    loading,
    /** chưa tải được tên các ban */
    error,
    reload,
    departments: isBoard ? all : all.filter((department) => managed.includes(department.id)),
    /** "Ban Sự kiện", "Cả CLB"; chưa chọn ban hoặc chưa biết tên ban thì undefined */
    ownerText({ departmentId, audience }: { departmentId: string; audience: string }) {
      if (!departmentId) return isBoard && audience !== 'DEPARTMENT' ? 'Cả CLB' : undefined
      const name = all.find((department) => department.id === departmentId)?.name
      return name && departmentText(name)
    },
  }
}

export type EventDepartments = ReturnType<typeof useEventDepartments>
