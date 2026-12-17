import { type FormEvent, useEffect, useState } from 'react'
import { generatePath, Link, matchPath, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'

import { recordTabClass } from '../components/buttonClass'
import { inputClass } from '../components/formClass'
import { Icon } from '../components/Icon'
import { TabCount } from '../components/Record'
import { useApi } from '../hooks/useApi'
import { useAuth } from '../hooks/useAuth'
import { ADMIN_ROLES, hasAnyRole } from '../lib/auth'
import { type MenuGroup, menuPages, type RailSection, TAB_ICONS, visibleMenu } from '../lib/menu'

const tabClass = ({ isActive }: { isActive: boolean }) =>
  `inline-flex min-h-9 items-center gap-1.5 whitespace-nowrap rounded-md px-3 text-[15px] font-bold transition-colors ${
    isActive ? 'bg-apc-blue-pale text-apc-blue-deep' : 'text-ink hover:bg-soft'
  }`
const iconButtonClass = 'grid h-10 w-10 shrink-0 place-items-center rounded-md text-muted hover:bg-soft hover:text-ink'

/** Tìm nhanh ở mọi trang (nút kính lúp hoặc Ctrl K), mở danh sách `target` với từ khóa. */
function QuickSearch({ target, hint, hidden }: { target: string; hint: string; hidden: boolean }) {
  const navigate = useNavigate()
  const [open, setOpen] = useState(false)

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
    if (q) navigate(`${target}?${new URLSearchParams({ q })}`)
  }

  // Trang hồ sơ nhường hàng trên cùng cho tab của hồ sơ, chỉ còn mở bằng Ctrl K.
  if (!open && hidden) return null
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

/** Số đếm trên tab khai báo trong menu; đổi trang thì đọc lại vì số có thể vừa đổi ở tab khác. */
function MenuTabCount({ path, pick }: { path: string; pick: (record: Record<string, unknown>) => number }) {
  const { data } = useApi<Record<string, unknown>>(path)
  const value = data ? pick(data) : 0
  return value > 0 ? <TabCount value={value} /> : null
}

type AreaLayoutProps = {
  /** tên khu: "Quản trị", "Portal" */
  title: string
  /** đường dẫn gốc: /admin, /portal */
  root: string
  menu: readonly MenuGroup[]
  rail: readonly RailSection[]
}

/**
 * Khung chung của /portal và /admin (Sitemap mục 7, 8, 10), không có header và footer của trang web: thanh icon dọc theo
 * phân hệ; một hàng trên cùng gồm tìm nhanh, tab các mục của phân hệ và tài khoản; rồi tới thẳng nội dung. Không ghi tên
 * trang: mục đang mở đã sáng trên menu. Menu sửa trong src/lib/menu.ts. Quy tắc bố cục trang: DESIGN.md.
 */
export function AreaLayout({ title, root, menu, rail }: AreaLayoutProps) {
  const { user, logout } = useAuth()
  const { pathname } = useLocation()
  const navigate = useNavigate()
  const [open, setOpen] = useState(false)
  const admin = root === '/admin'

  const visible = visibleMenu(menu, user).flatMap((group) => group.items)
  const sections = rail
    .map((section) => ({ ...section, items: section.paths.flatMap((path) => visible.find((item) => item.to === path) ?? []) }))
    .filter((section) => section.items.length > 0)
  const pages = menuPages(menu)
  const hit = pages.find(({ page }) => matchPath({ path: page.to, end: true }, pathname))
  // Trang hồ sơ (thành viên, sự kiện, đợt tuyển): hàng tab đổi thành nút về danh sách và các mục của hồ sơ đó.
  const record = [hit, pages.find(({ page }) => page === hit?.parent)].find((entry) => entry?.page.view === 'page')
  const params = matchPath({ path: record?.page.to ?? '', end: false }, pathname)?.params ?? {}
  const recordTabs = (record?.parent?.children ?? []).filter((page) => page.tab && record?.page.tab && hasAnyRole(user, page.roles))
  // Phân hệ đang mở: mục có đường dẫn dài nhất khớp với trang (để /portal không khớp mọi trang con của nó).
  const openItem = visible.filter((item) => pathname === item.to || (item.to !== root && pathname.startsWith(`${item.to}/`))).sort((a, b) => b.to.length - a.to.length)[0]
  const current = sections.find((section) => openItem && section.items.includes(openItem))
  // Quản trị chỉ có quyền kỹ thuật thì không xem được danh sách thành viên, nên tìm tài khoản.
  const search = !admin
    ? { target: '/portal/members', hint: 'Tìm thành viên theo tên' }
    : hasAnyRole(user, ['DEPARTMENT_MANAGER', 'BOARD'])
      ? { target: '/admin/members', hint: 'Tìm thành viên theo tên, MSSV' }
      : { target: '/admin/accounts', hint: 'Tìm tài khoản theo tên' }

  return (
    <div className="admin-area flex min-h-screen bg-paper">
      <a href="#area-content" className="sr-only focus:not-sr-only focus:fixed focus:left-2 focus:top-2 focus:z-50 focus:bg-paper focus:p-3">
        Tới nội dung
      </a>
      <nav
        id="area-menu"
        aria-label={`Menu ${title.toLowerCase()}`}
        className={`${open ? 'flex' : 'hidden'} fixed inset-y-0 left-0 z-40 w-[232px] flex-col overflow-y-auto bg-ink pb-4 lg:sticky lg:top-0 lg:flex lg:h-screen lg:w-[92px] lg:shrink-0`}
      >
        <Link to={root} onClick={() => setOpen(false)} className="mx-auto my-3 grid shrink-0 place-items-center rounded-lg bg-paper p-2" aria-label={`Tổng quan ${title.toLowerCase()}`}>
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
              aria-label={`Mở menu ${title.toLowerCase()}`}
              aria-expanded={open}
              aria-controls="area-menu"
              onClick={() => setOpen(true)}
            >
              <Icon name="menu" />
            </button>
            <QuickSearch {...search} hidden={!!record} />
            {record?.parent && (
              <nav aria-label={record.page.label} className="flex min-w-0 gap-0.5 overflow-x-auto max-md:order-last max-md:w-full">
                <Link to={record.parent.to} className={`${iconButtonClass} border border-[#9fb0c6]`} aria-label={`Về ${record.parent.label}`} title={`Về ${record.parent.label}`}>
                  <Icon name="arrow_back" />
                </Link>
                {recordTabs.map((page) => (
                  <NavLink key={page.to} to={generatePath(page.to, params)} end={page !== record?.page} className={({ isActive }) => recordTabClass(isActive)}>
                    {page.tab}
                    {page.count && <MenuTabCount key={pathname} path={generatePath(page.count.from, params)} pick={page.count.pick} />}
                  </NavLink>
                ))}
                <div id="record-tabs" className="contents" />
              </nav>
            )}
            {!record && current && current.items.length > 1 && (
              <nav aria-label={current.label} className="flex min-w-0 gap-0.5 overflow-x-auto max-md:order-last max-md:w-full">
                {current.items.map((item) => (
                  <NavLink key={item.to} to={item.to} end={item.to === root} className={tabClass}>
                    <Icon name={TAB_ICONS[item.to] ?? 'chevron_right'} className="text-[20px]" />
                    {item.label}
                  </NavLink>
                ))}
              </nav>
            )}
            <div id="record-actions" className="ml-auto shrink-0" hidden={!record} />
            <div className={`ml-auto shrink-0 items-center ${record ? 'hidden' : 'flex'}`}>
              <Link to="/" className={iconButtonClass} aria-label="Trang web" title="Trang web">
                <Icon name="public" />
              </Link>
              {admin ? (
                <Link to="/portal" className={iconButtonClass} aria-label="Portal thành viên" title="Portal thành viên">
                  <Icon name="badge" />
                </Link>
              ) : (
                hasAnyRole(user, ADMIN_ROLES) && (
                  <Link to="/admin" className={iconButtonClass} aria-label="Quản trị" title="Quản trị">
                    <Icon name="admin_panel_settings" />
                  </Link>
                )
              )}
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
        <div id="area-content" className="px-2 pb-10 pt-2">
          <Outlet />
        </div>
      </div>
    </div>
  )
}
