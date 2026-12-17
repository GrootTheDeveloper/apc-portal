import { Link } from 'react-router-dom'

import { useAuth } from '../../../hooks/useAuth'
import { ADMIN_MENU, visibleMenu } from '../../../lib/menu'

/** PAGE-MGT-01: lối vào nhanh các mục thuộc vai trò đang đăng nhập; số liệu tổng hợp làm sau. */
export function AdminHomePage() {
  const { user } = useAuth()
  const items = visibleMenu(ADMIN_MENU, user).flatMap((group) => group.items).filter((item) => item.to !== '/admin')
  return (
    <main>
      <h1 className="sr-only">Tổng quan quản trị</h1>
      <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
        {items.map((item) => (
          <li key={item.to}>
            <Link to={item.to} className="flex min-h-14 items-center justify-between rounded-[10px] border border-[#d5dde8] px-4 font-bold hover:bg-apc-blue-pale">
              {item.label}
              <span aria-hidden>→</span>
            </Link>
          </li>
        ))}
      </ul>
    </main>
  )
}
