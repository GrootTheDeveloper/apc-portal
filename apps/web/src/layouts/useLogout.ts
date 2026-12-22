import { useNavigate } from 'react-router-dom'

import { useAuth } from '../hooks/useAuth'

/** Đăng xuất từ khung thành viên hoặc quản trị. */
export function useLogout() {
  const { logout } = useAuth()
  const navigate = useNavigate()
  return async () => {
    // Về trang công khai trước (FLOW-10), để route guard của trang đang mở không đẩy sang /login.
    navigate('/')
    await logout()
  }
}
