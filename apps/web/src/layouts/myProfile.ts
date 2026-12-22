import { createContext } from 'react'

import { useApi } from '../hooks/useApi'
import { type Me, roleTitle } from '../lib/auth'

/** Phần của GET /portal/me/profile mà khung trang cần: ảnh, ban, MSSV và chức danh. */
export type MyProfile = {
  avatarUrl: string | null
  studentId: string | null
  department: { name: string } | null
  roles: { role: string; status: string; department?: { name: string } | null }[]
}

export const useMyProfileApi = () => useApi<MyProfile>('/portal/me/profile')
export const useMyProfile = () => useMyProfileApi().data

/** Khung đã tải hồ sơ của mình thì trang bên trong dùng lại, khỏi gọi lần nữa. */
export const MyProfileContext = createContext<MyProfile | undefined>(undefined)

/** Tải lại phần hồ sơ mà khung đang giữ, gọi sau khi mình vừa đổi ảnh. */
export const MyProfileReloadContext = createContext<() => void>(() => {})

export const myTitle = (user: Me | null, profile: MyProfile | undefined) =>
  roleTitle(user, profile?.roles.find((grant) => grant.role === 'DEPARTMENT_MANAGER' && grant.status === 'ACTIVE')?.department?.name)
