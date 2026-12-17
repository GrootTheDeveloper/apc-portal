import { useState } from 'react'
import { Link, matchPath, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'

import { Breadcrumb } from '../components/Breadcrumb'
import { useAuth } from '../hooks/useAuth'
import { ADMIN_MENU, ADMIN_RAIL, menuPages, visibleMenu } from '../lib/menu'

const tabClass = ({ isActive }: { isActive: boolean }) =>
  `inline-flex min-h-9 items-center whitespace-nowrap rounded-lg px-3 text-[15px] font-bold transition-colors ${
    isActive ? 'bg-apc-blue text-paper' : 'text-apc-blue hover:bg-apc-blue-pale'
  }`

const topLinkClass = 'inline-flex min-h-9 items-center rounded-lg px-2 text-[14px] font-bold text-muted hover:bg-soft hover:text-ink'

/**
 * Khung riêng của /admin/* (Sitemap mục 8, 10), không có header và footer của trang web: thanh icon dọc theo phân hệ,
 * thanh trên mỏng (đang ở đâu, tài khoản), hàng tab khi phân hệ có nhiều mục, rồi tới nội dung rộng hết màn hình.
 * Menu sửa ở `ADMIN_MENU`, `ADMIN_RAIL` trong src/lib/menu.ts. Mẫu bố cục trang: DESIGN.md mục khu quản trị.
 */
export function AdminLayout() {
  const { user, logout } = useAuth()
  const { pathname } = useLocation()
  const navigate = useNavigate()
  const [open, setOpen] = useState(false)

  const groups = visibleMenu(ADMIN_MENU, user)
  const sections = ADMIN_RAIL.map((section) => ({
    ...section,
    items: groups.filter((group) => section.groups.includes(group.label)).flatMap((group) => group.items),
  })).filter((section) => section.items.length > 0)

  const hit = menuPages(ADMIN_MENU).find(({ page }) => matchPath({ path: page.to, end: true }, pathname))
  const current = hit && sections.find((section) => section.groups.includes(hit.group.label))
  const crumbs = [
    ...(hit?.parent ? [{ label: hit.parent.label, to: hit.parent.to }] : []),
    { label: hit?.page.label ?? 'Quản trị' },
  ]

  return (
    <div className="admin-area flex min-h-screen bg-paper">
      <a href="#admin-content" className="sr-only focus:not-sr-only focus:fixed focus:left-2 focus:top-2 focus:z-50 focus:bg-paper focus:p-3">
        Tới nội dung
      </a>
      <nav
        id="admin-menu"
        aria-label="Menu quản trị"
        className={`${open ? 'flex' : 'hidden'} fixed inset-y-0 left-0 z-40 w-[232px] flex-col overflow-y-auto bg-ink pb-4 lg:sticky lg:top-0 lg:flex lg:h-screen lg:w-[96px] lg:shrink-0`}
      >
        <Link to="/admin" onClick={() => setOpen(false)} className="m-3 grid shrink-0 place-items-center rounded-xl bg-paper p-2" aria-label="Tổng quan quản trị">
          <span className="mark-stack w-9">
            {['red', 'gold', 'blue'].map((color) => (
              <img key={color} src={`/assets/home/mark/mark-${color}.png`} alt="" />
            ))}
          </span>
        </Link>
        <ul>
          {sections.map((section) => {
            const active = section === current
            return (
              <li key={section.label}>
                <Link
                  to={section.items[0]!.to}
                  aria-current={active ? 'true' : undefined}
                  onClick={() => setOpen(false)}
                  className={`flex min-h-12 items-center gap-3 px-4 py-2 text-[14px] font-bold transition-colors lg:min-h-[60px] lg:flex-col lg:justify-center lg:gap-0.5 lg:px-1 lg:text-center lg:text-[12px] lg:leading-tight ${
                    active ? 'bg-apc-blue text-paper' : 'text-paper/75 hover:bg-paper/10 hover:text-paper'
                  }`}
                >
                  <span aria-hidden className="material-symbols-outlined w-6 shrink-0 overflow-hidden text-[24px] leading-none">
                    {section.icon}
                  </span>
                  {section.label}
                </Link>
              </li>
            )
          })}
        </ul>
      </nav>
      {open && <button type="button" aria-label="Đóng menu" className="fixed inset-0 z-30 bg-ink/50 lg:hidden" onClick={() => setOpen(false)} />}

      <div className="min-w-0 flex-1">
        <header className="sticky top-0 z-20 bg-paper">
          <div className="flex min-h-[52px] items-center gap-3 px-3 sm:px-4">
            <button
              type="button"
              className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-ink text-paper lg:hidden"
              aria-label="Mở menu quản trị"
              aria-expanded={open}
              aria-controls="admin-menu"
              onClick={() => setOpen(true)}
            >
              <span aria-hidden className="material-symbols-outlined">menu</span>
            </button>
            <div className="admin-crumbs min-w-0 flex-1">
              <Breadcrumb items={crumbs} />
            </div>
            <Link to="/" className={`${topLinkClass} max-sm:hidden`}>
              Trang web
            </Link>
            <Link to="/portal" className={topLinkClass}>
              Portal
            </Link>
            <span className="max-w-[180px] truncate text-[14px] font-bold max-md:hidden">{user?.fullName}</span>
            <button
              type="button"
              className={topLinkClass}
              onClick={async () => {
                // Về trang công khai trước (FLOW-10), để route guard của trang đang mở không đẩy sang /login.
                navigate('/')
                await logout()
              }}
            >
              Đăng xuất
            </button>
          </div>
          {current && current.items.length > 1 && (
            <nav aria-label={current.label} className="flex gap-1 overflow-x-auto bg-soft px-3 py-1.5 sm:px-4">
              {current.items.map((item) => (
                <NavLink key={item.to} to={item.to} className={tabClass}>
                  {item.label}
                </NavLink>
              ))}
            </nav>
          )}
        </header>
        <div id="admin-content" className="px-3 pb-10 pt-3 sm:px-4">
          <Outlet />
        </div>
      </div>
    </div>
  )
}
