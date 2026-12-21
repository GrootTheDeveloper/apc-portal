import { Fragment, useRef } from 'react'
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'

import { Icon } from '../components/Icon'
import { PersonAvatar } from '../components/PersonAvatar'
import { useAuth } from '../hooks/useAuth'
import { ADMIN_ROLES, hasAnyRole } from '../lib/auth'
import { menuPages, PORTAL_ACCOUNT, PORTAL_BOTTOM, PORTAL_MENU, PORTAL_TABS, TAB_ICONS } from '../lib/menu'

const labelOf = new Map(menuPages(PORTAL_MENU).map(({ page }) => [page.to, page.label]))

/** Menu cá nhân dưới ảnh đại diện: các trang của riêng mình, sang quản trị, về trang web, đăng xuất. */
function AccountMenu() {
  const { user, logout } = useAuth()
  const navigate = useNavigate()
  const menu = useRef<HTMLDetailsElement>(null)
  const close = () => {
    if (menu.current) menu.current.open = false
  }
  return (
    <details
      ref={menu}
      className="portal-account"
      onBlur={(event) => !event.currentTarget.contains(event.relatedTarget) && close()}
      onKeyDown={(event) => {
        if (event.key !== 'Escape' || !menu.current?.open) return
        close()
        menu.current.querySelector('summary')?.focus()
      }}
    >
      <summary aria-label={`Menu của ${user?.fullName ?? 'tôi'}`}>
        <span className="max-w-[180px] truncate max-lg:hidden">{user?.fullName}</span>
        <PersonAvatar name={user?.fullName ?? '?'} size={40} />
        <Icon name="arrow_drop_down" className="text-[20px]" />
      </summary>
      <div tabIndex={-1}>
        {PORTAL_ACCOUNT.map((group) => (
          <Fragment key={group.label}>
            <p>{group.label}</p>
            <ul>
              {group.paths.map((path) => (
                <li key={path}>
                  <Link to={path} onClick={close}>
                    <Icon name={TAB_ICONS[path] ?? 'chevron_right'} className="text-[20px]" />
                    {labelOf.get(path)}
                  </Link>
                </li>
              ))}
            </ul>
          </Fragment>
        ))}
        <p>Khác</p>
        <ul>
          {hasAnyRole(user, ADMIN_ROLES) && (
            <li>
              <Link to="/admin">
                <Icon name="admin_panel_settings" className="text-[20px]" />
                Quản trị
              </Link>
            </li>
          )}
          <li>
            <Link to="/">
              <Icon name="public" className="text-[20px]" />
              Trang web
            </Link>
          </li>
          <li>
            <button
              type="button"
              onClick={async () => {
                // Về trang công khai trước (FLOW-10), để route guard của trang đang mở không đẩy sang /login.
                navigate('/')
                await logout()
              }}
            >
              <Icon name="logout" className="text-[20px]" />
              Đăng xuất
            </button>
          </li>
        </ul>
      </div>
    </details>
  )
}

/** Trang vào từ menu cá nhân (trừ hồ sơ) không nằm trên hàng tab: có cột mục bên trái để biết đang ở đâu. */
const SIDE_PATHS = PORTAL_ACCOUNT.flatMap((group) => group.paths).filter((path) => path !== '/portal/profile')

function AccountNav() {
  return (
    <nav aria-label="Trang cá nhân" className="w-[220px] shrink-0 max-lg:hidden">
      {PORTAL_ACCOUNT.map((group) => (
        <Fragment key={group.label}>
          <p className="portal-h2 px-3 pb-1 pt-3 first:pt-0">{group.label}</p>
          <ul className="grid gap-0.5">
            {group.paths.map((path) => (
              <li key={path}>
                <NavLink
                  to={path}
                  className={({ isActive }) => `flex min-h-11 items-center rounded-lg px-3 font-bold ${isActive ? 'bg-[#DCE9FA] text-[#0B4A94]' : 'text-ink hover:bg-soft'}`}
                >
                  {labelOf.get(path)}
                </NavLink>
              </li>
            ))}
          </ul>
        </Fragment>
      ))}
    </nav>
  )
}

/**
 * Khung các trang /portal/* (Sitemap mục 7): hàng tab ngang và menu cá nhân; nội dung rộng tối đa 1280px. Điện thoại
 * thay hàng tab bằng logo ở trên và thanh dưới. Khác với khung quản trị (AreaLayout) vì đây là chỗ của thành viên, không phải
 * công cụ quản lý. Mục trên tab, thanh dưới và menu cá nhân sửa ở src/lib/menu.ts. Quy tắc bố cục: DESIGN.md.
 */
export function PortalLayout() {
  const { pathname } = useLocation()
  const inAccount = SIDE_PATHS.some((path) => pathname === path || pathname.startsWith(`${path}/`))
  return (
    <div className="admin-area portal-area min-h-screen bg-paper">
      <a href="#area-content" className="sr-only focus:not-sr-only focus:fixed focus:left-2 focus:top-2 focus:z-50 focus:bg-paper focus:p-3">
        Tới nội dung
      </a>
      <header className="sticky top-0 z-20 bg-paper">
        <div className="mx-auto flex max-w-[1280px] items-center gap-3 px-4 py-1.5 md:px-8 md:pb-2 md:pt-6">
          <Link to="/portal/feed" className="shrink-0 md:hidden" aria-label="Bảng tin">
            <span className="mark-stack block w-[28px]">
              {['red', 'gold', 'blue'].map((color) => (
                <img key={color} src={`/assets/home/mark/mark-${color}.png`} alt="" />
              ))}
            </span>
          </Link>
          <nav aria-label="Menu portal" className="flex min-w-0 gap-1 overflow-x-auto max-md:hidden">
            {PORTAL_TABS.map((tab) => (
              <NavLink
                key={tab.to}
                to={tab.to}
                className={({ isActive }) =>
                  `inline-flex min-h-11 items-center whitespace-nowrap rounded-lg px-3.5 text-[16px] font-bold transition-colors ${
                    isActive ? 'bg-apc-blue text-paper' : 'text-apc-blue hover:bg-soft'
                  }`
                }
              >
                {tab.label}
              </NavLink>
            ))}
          </nav>
          <div className="ml-auto shrink-0">
            <AccountMenu />
          </div>
        </div>
      </header>
      <div id="area-content" className="mx-auto max-w-[1280px] px-4 pb-24 pt-2 md:px-8 md:pb-10">
        {inAccount ? (
          <div className="flex items-start gap-6 md:pt-2">
            <AccountNav />
            <div className="min-w-0 flex-1">
              <Outlet />
            </div>
          </div>
        ) : (
          <Outlet />
        )}
      </div>
      <nav aria-label="Menu dưới" className="fixed inset-x-0 bottom-0 z-20 grid grid-cols-5 border-t border-[var(--line)] bg-paper md:hidden">
        {PORTAL_BOTTOM.map((tab) => (
          <NavLink
            key={tab.to}
            to={tab.to}
            className={({ isActive }) => `grid min-h-14 place-items-center content-center gap-0.5 text-[12px] font-bold ${isActive ? 'text-apc-blue' : 'text-ink'}`}
          >
            <Icon name={TAB_ICONS[tab.to] ?? 'chevron_right'} className="text-[22px]" />
            {tab.label}
          </NavLink>
        ))}
      </nav>
    </div>
  )
}
