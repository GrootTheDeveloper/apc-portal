import { type FormEvent, useEffect, useState } from 'react'
import { generatePath, Link, matchPath, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'

import { inputClass } from '../components/formClass'
import { useAuth } from '../hooks/useAuth'
import { hasAnyRole } from '../lib/auth'
import { ADMIN_ICONS, ADMIN_MENU, ADMIN_RAIL, menuPages, visibleMenu } from '../lib/menu'

const tabClass = ({ isActive }: { isActive: boolean }) =>
  `inline-flex min-h-9 items-center gap-1.5 whitespace-nowrap rounded-md px-3 text-[15px] font-bold transition-colors ${
    isActive ? 'bg-apc-blue-pale text-apc-blue-deep' : 'text-ink hover:bg-soft'
  }`
const iconButtonClass = 'grid h-10 w-10 shrink-0 place-items-center rounded-md text-muted hover:bg-soft hover:text-ink'

function Icon({ name, className = 'text-[22px]' }: { name: string; className?: string }) {
  return (
    <span aria-hidden className={`material-symbols-outlined shrink-0 overflow-hidden leading-none ${className}`}>
      {name}
    </span>
  )
}

/** Tìm nhanh ở mọi trang (nút kính lúp hoặc Ctrl K): người quản lý tìm thành viên; chỉ có quyền kỹ thuật thì tìm tài khoản. */
function QuickSearch() {
  const { user } = useAuth()
  const navigate = useNavigate()
  const [open, setOpen] = useState(false)
  const members = hasAnyRole(user, ['DEPARTMENT_MANAGER', 'BOARD'])
  const hint = members ? 'Tìm thành viên theo tên, MSSV' : 'Tìm tài khoản theo tên'

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (!(event.ctrlKey || event.metaKey) || event.key.toLowerCase() !== 'k') return
      event.preventDefault()
      setOpen(true)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const q = String(new FormData(event.currentTarget).get('q')).trim()
    setOpen(false)
    if (q) navigate(`${members ? '/admin/members' : '/admin/accounts'}?${new URLSearchParams({ q })}`)
  }

  if (!open) {
    return (
      <button type="button" className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-soft text-ink hover:bg-apc-blue-pale" aria-label={hint} title={`${hint} (Ctrl K)`} onClick={() => setOpen(true)}>
        <Icon name="search" />
      </button>
    )
  }
  return (
    <form role="search" aria-label="Tìm nhanh" onSubmit={handleSubmit} className="w-[300px] min-w-0 shrink">
      <input
        autoFocus
        name="q"
        type="search"
        aria-label={hint}
        placeholder={hint}
        maxLength={120}
        className={inputClass}
        onBlur={() => setOpen(false)}
        onKeyDown={(event) => event.key === 'Escape' && setOpen(false)}
      />
    </form>
  )
}

/**
 * Khung riêng của /admin/* (Sitemap mục 8, 10), không có header và footer của trang web: thanh icon dọc theo phân hệ;
 * thanh trên một hàng gồm tìm nhanh, tab các mục của phân hệ và tài khoản; rồi tới thẳng nội dung. Không ghi tên trang:
 * mục đang mở đã sáng trên menu. Menu sửa ở `ADMIN_MENU`, `ADMIN_RAIL`, `ADMIN_ICONS` trong src/lib/menu.ts.
 */
export function AdminLayout() {
  const { user, logout } = useAuth()
  const { pathname } = useLocation()
  const navigate = useNavigate()
  const [open, setOpen] = useState(false)

  const groups = visibleMenu(ADMIN_MENU, user)
  // Thứ tự tab theo `groups` của từng phân hệ.
  const sections = ADMIN_RAIL.map((section) => ({
    ...section,
    items: section.groups.flatMap((label) => groups.find((group) => group.label === label)?.items ?? []),
  })).filter((section) => section.items.length > 0)
  const pages = menuPages(ADMIN_MENU)
  const hit = pages.find(({ page }) => matchPath({ path: page.to, end: true }, pathname))
  // Trang hồ sơ (thành viên, sự kiện, đợt tuyển): hàng tab đổi thành nút về danh sách và các mục của hồ sơ đó.
  const record = [hit, pages.find(({ page }) => page === hit?.parent)].find((entry) => entry?.page.view === 'page')
  const params = matchPath({ path: record?.page.to ?? '', end: false }, pathname)?.params ?? {}
  const recordTabs = (record?.parent?.children ?? []).filter((page) => page.tab && record?.page.tab && hasAnyRole(user, page.roles))
  const current = hit && sections.find((section) => section.groups.includes(hit.group.label))

  return (
    <div className="admin-area flex min-h-screen bg-paper">
      <a href="#admin-content" className="sr-only focus:not-sr-only focus:fixed focus:left-2 focus:top-2 focus:z-50 focus:bg-paper focus:p-3">
        Tới nội dung
      </a>
      <nav
        id="admin-menu"
        aria-label="Menu quản trị"
        className={`${open ? 'flex' : 'hidden'} fixed inset-y-0 left-0 z-40 w-[232px] flex-col overflow-y-auto bg-ink pb-4 lg:sticky lg:top-0 lg:flex lg:h-screen lg:w-[92px] lg:shrink-0`}
      >
        <Link to="/admin" onClick={() => setOpen(false)} className="mx-auto my-3 grid shrink-0 place-items-center rounded-lg bg-paper p-2" aria-label="Tổng quan quản trị">
          <span className="mark-stack w-8">
            {['red', 'gold', 'blue'].map((color) => (
              <img key={color} src={`/assets/home/mark/mark-${color}.png`} alt="" />
            ))}
          </span>
        </Link>
        <ul>
          {sections.map((section) => (
            <li key={section.label}>
              <Link
                to={section.items[0]!.to}
                aria-current={section === current ? 'true' : undefined}
                onClick={() => setOpen(false)}
                className={`flex min-h-12 items-center gap-3 px-4 py-2 text-[14px] font-bold transition-colors lg:min-h-[58px] lg:flex-col lg:justify-center lg:gap-0.5 lg:px-1 lg:text-center lg:text-[12px] lg:leading-tight ${
                  section === current ? 'text-apc-gold' : 'text-paper/70 hover:text-paper'
                }`}
              >
                <Icon name={section.icon} className="w-6 text-[24px]" />
                {section.label}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
      {open && <button type="button" aria-label="Đóng menu" className="fixed inset-0 z-30 bg-ink/50 lg:hidden" onClick={() => setOpen(false)} />}

      <div className="min-w-0 flex-1">
        <header className="sticky top-0 z-20 bg-paper px-2">
          <div className="flex min-h-[52px] items-center gap-1 max-md:flex-wrap max-md:py-1.5">
            <button
              type="button"
              className={`${iconButtonClass} lg:hidden`}
              aria-label="Mở menu quản trị"
              aria-expanded={open}
              aria-controls="admin-menu"
              onClick={() => setOpen(true)}
            >
              <Icon name="menu" />
            </button>
            <QuickSearch />
            {record?.parent && (
              <nav aria-label={record.page.label} className="flex min-w-0 gap-0.5 overflow-x-auto max-md:order-last max-md:w-full">
                <Link to={record.parent.to} className={`${iconButtonClass} border border-[#9fb0c6]`} aria-label={`Về ${record.parent.label}`} title={`Về ${record.parent.label}`}>
                  <Icon name="arrow_back" />
                </Link>
                {recordTabs.map((page) => (
                  <NavLink key={page.to} to={generatePath(page.to, params)} end={page !== record?.page} className={tabClass}>
                    {page.tab}
                  </NavLink>
                ))}
              </nav>
            )}
            {!record && current && current.items.length > 1 && (
              <nav aria-label={current.label} className="flex min-w-0 gap-0.5 overflow-x-auto max-md:order-last max-md:w-full">
                {current.items.map((item) => (
                  <NavLink key={item.to} to={item.to} className={tabClass}>
                    <Icon name={ADMIN_ICONS[item.to] ?? 'chevron_right'} className="text-[20px]" />
                    {item.label}
                  </NavLink>
                ))}
              </nav>
            )}
            <div className="ml-auto flex shrink-0 items-center">
              <Link to="/" className={iconButtonClass} aria-label="Trang web" title="Trang web">
                <Icon name="public" />
              </Link>
              <Link to="/portal" className={iconButtonClass} aria-label="Portal thành viên" title="Portal thành viên">
                <Icon name="badge" />
              </Link>
              <button
                type="button"
                className={iconButtonClass}
                aria-label="Đăng xuất"
                title="Đăng xuất"
                onClick={async () => {
                  // Về trang công khai trước (FLOW-10), để route guard của trang đang mở không đẩy sang /login.
                  navigate('/')
                  await logout()
                }}
              >
                <Icon name="logout" />
              </button>
              <Link to="/portal/profile" className="ml-1 flex items-center gap-2 rounded-md px-1 py-1 text-[14px] text-muted hover:bg-soft" title={user?.fullName}>
                <span className="max-w-[180px] truncate max-md:hidden">{user?.fullName}</span>
                <span aria-hidden className="grid h-8 w-8 place-items-center rounded-full bg-apc-blue-pale font-bold text-apc-blue-deep">
                  {user?.fullName.trim().split(' ').at(-1)?.charAt(0).toUpperCase()}
                </span>
              </Link>
            </div>
          </div>
        </header>
        <div id="admin-content" className="px-2 pb-10 pt-2">
          <Outlet />
        </div>
      </div>
    </div>
  )
}
