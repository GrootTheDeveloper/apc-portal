import { createContext } from 'react'

import { useApi } from '../hooks/useApi'
import { type Me, roleTitle } from '../lib/auth'
import { schoolYearOf } from '../lib/clubYear'
import type { JourneyData } from '../pages/portal/journey/journey'

/** Phần của GET /portal/me/profile mà khung trang và trang Tôi cần. */
export type MyProfile = {
  avatarUrl: string | null
  studentId: string | null
  tagline: string | null
  skills: string[]
  department: { name: string } | null
  roles: { role: string; status: string; department?: { name: string } | null }[]
}

export const useMyProfileApi = () => useApi<MyProfile>('/portal/me/profile')
export const useMyProfile = () => useMyProfileApi().data

/** Khung đã tải hồ sơ của mình thì trang bên trong dùng lại, khỏi gọi lần nữa. */
export const MyProfileContext = createContext<MyProfile | undefined>(undefined)

/** Tải lại phần hồ sơ mà khung đang giữ, gọi sau khi mình vừa đổi ảnh. */
export const MyProfileReloadContext = createContext<() => void>(() => {})

/** Số buổi có mặt trong năm học này, đếm từ cùng dữ liệu với trang Hành trình; chưa tải xong hoặc lỗi thì undefined. */
export function usePresentThisYear() {
  const { data } = useApi<JourneyData>('/portal/me/journey')
  const year = schoolYearOf(new Date())
  return data?.items.filter((item) => item.state === 'PRESENT' && item.year === year).length
}

export const myTitle = (user: Me | null, profile: MyProfile | undefined) =>
  roleTitle(user, profile?.roles.find((grant) => grant.role === 'DEPARTMENT_MANAGER' && grant.status === 'ACTIVE')?.department?.name)
