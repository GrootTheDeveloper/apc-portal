import { type FormEvent, type RefObject, useEffect, useRef, useState } from 'react'
import { generatePath, Link, matchPath, NavLink, Outlet, type Params, useLocation, useNavigate } from 'react-router-dom'

import { AreaSwitch } from '../components/AreaSwitch'
import { inputClass } from '../components/formClass'
import { Icon } from '../components/Icon'
import { PersonAvatar } from '../components/PersonAvatar'
import { revealActiveTab } from '../components/revealActiveTab'
import { useApi } from '../hooks/useApi'
import { useAuth } from '../hooks/useAuth'
import { useMediaMatch } from '../hooks/useMediaMatch'
import { hasAnyRole } from '../lib/auth'
import { ADMIN_BOTTOM, isUnder, type MenuGroup, type MenuItem, menuPages, visibleMenu } from '../lib/menu'
import { AccountMenu } from './AccountMenu'
import { type MyProfile, myTitle, useMyProfile } from './myProfile'

const SEARCH_BUTTON = 'grid h-11 w-11 shrink-0 place-items-center rounded-[7px] max-lg:order-1 max-lg:ml-auto lg:h-10 lg:w-10'
const BOTTOM_ITEM = 'grid min-h-[59px] place-items-center content-center gap-0.5 whitespace-nowrap text-[12.5px] font-bold focus-visible:outline-apc-gold-soft focus-visible:outline-offset-[-3px] min-[360px]:text-[13.5px]'

/** Ctrl K ở bất cứ trang nào. Đang mở hộp thoại thì thôi, vì hộp che mất ô tìm. */
function useSearchKey(open: () => void) {
  const latest = useRef(open)
  useEffect(() => {
    latest.current = open
  })
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (!(event.ctrlKey || event.metaKey) || event.key.toLowerCase() !== 'k') return
      event.preventDefault()
      if (!document.querySelector('dialog[open]')) latest.current()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])
}

/** Kính lúp mở trang tìm toàn CLB; đang ở trang đó thì đưa con trỏ về ô tìm. */
function SearchLink({ active }: { active: boolean }) {
  const navigate = useNavigate()
  function open() {
    if (!active) return navigate('/admin/search')
    const input = document.querySelector<HTMLInputElement>('#admin-search')
    input?.focus()
    input?.select()
  }
  useSearchKey(open)
  return (
    <button type="button" className={`${SEARCH_BUTTON} ${active ? 'bg-ink text-paper' : 'bg-soft text-ink hover:bg-apc-blue-pale'}`} aria-label="Tìm toàn CLB" aria-current={active ? 'page' : undefined} title="Tìm toàn CLB (Ctrl K)" onClick={open}>
      <Icon name="search" />
    </button>
  )
}

/** Tài khoản chỉ có quyền kỹ thuật không xem được dữ liệu của CLB, nên kính lúp chỉ tìm tài khoản. */
function QuickSearch() {
  const target = '/admin/accounts'
  const hint = 'Tìm tài khoản theo tên'
  const navigate = useNavigate()
  const [open, setOpen] = useState(false)
  const button = useRef<HTMLButtonElement>(null)
  useSearchKey(() => setOpen(true))

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const q = String(new FormData(event.currentTarget).get('q')).trim()
    setOpen(false)
    if (q) navigate(`${target}?${new URLSearchParams({ q })}`)
  }

  return (
    <>
      <button
        ref={button}
        type="button"
        className={`${SEARCH_BUTTON} bg-soft text-ink hover:bg-apc-blue-pale`}
        aria-label={hint}
        title={`${hint} (Ctrl K)`}
        onClick={() => setOpen(true)}
      >
        <Icon name="search" />
      </button>
      {/* Ô tìm phủ lên hàng đầu nên các tab không bị xô khi mở. */}
      {open && (
        <form role="search" aria-label="Tìm nhanh" onSubmit={handleSubmit} className="absolute inset-x-2 top-1.5 z-10 bg-paper lg:left-4 lg:right-auto lg:w-[320px]">
          <input
            autoFocus
            name="q"
            type="search"
            aria-label={hint}
            placeholder={hint}
            maxLength={120}
            className={inputClass}
            onBlur={() => setOpen(false)}
            onKeyDown={(event) => {
              if (event.key !== 'Escape') return
              setOpen(false)
              button.current?.focus()
            }}
          />
        </form>
      )}
    </>
  )
}

/** Các tab của một hồ sơ, khai báo trong menu. Tên tab và số đếm đọc từ API hồ sơ; đổi trang thì đọc lại vì số có thể vừa đổi ở tab khác. */
function RecordTabs({ record, tabs, params, pathname }: { record: MenuItem; tabs: readonly MenuItem[]; params: Params; pathname: string }) {
  const source = tabs.find((page) => page.count)?.count?.from
  const { data, reload } = useApi<Record<string, unknown>>(source ? generatePath(source, params) : null)
  const seen = useRef(pathname)
  useEffect(() => {
    if (seen.current === pathname) return
    seen.current = pathname
    reload()
  })
  return tabs.map((page) => {
    const label = page.tabFor ? page.tabFor(data ?? {}) : page.tab
    const count = data && page.count ? page.count.pick(data) : 0
    if (!label) return null
    return (
      <NavLink key={page.to} to={generatePath(page.to, params)} end={page !== record}>
        {page.icon && <Icon name={page.icon} className="text-[19px]" />}
        <span>
          {label}
          {count > 0 && ` ${count}`}
        </span>
      </NavLink>
    )
  })
}

type PhoneMenuProps = { dialog: RefObject<HTMLDialogElement | null>; title: string; sections: MenuGroup[]; current: MenuGroup | undefined; profile: MyProfile | undefined; open: boolean; onClose: () => void }

/** Menu trên điện thoại: phủ kín màn, mục đang mở xổ sẵn các trang con. Là <dialog> nên Esc đóng được và Tab không ra ngoài. */
function PhoneMenu({ dialog, title, sections, current, profile, open, onClose }: PhoneMenuProps) {
  const { user } = useAuth()
  // Chỉ hỏi khi mở menu, để các trang khác không gọi thêm.
  const today = useApi<{ tasks: { kind: string; count: number }[] }>(open ? '/admin/today' : null).data
  const newApplications = today?.tasks.find((task) => task.kind === 'APPLICATIONS')?.count ?? 0
  const { key } = useLocation()
  const close = () => dialog.current?.close()
  // Bấm Lùi thì trang phía sau đã đổi; xoay ngang thì thanh trái hiện ra. Cả hai lúc đó menu không được khóa trang nữa.
  useEffect(() => dialog.current?.close(), [dialog, key])
  useMediaMatch('(min-width: 1024px)', close)
  const rowClass = 'flex min-h-[50px] w-full items-center gap-3 rounded-[11px] px-3 text-[16.5px] font-extrabold'
  return (
    <dialog ref={dialog} aria-label={`Menu ${title.toLowerCase()}`} className="area-drawer" onClose={onClose}>
      <div className="mb-2.5 flex items-center gap-2.5">
        <PersonAvatar name={user?.fullName ?? '?'} src={profile?.avatarUrl} />
        <p className="min-w-0 flex-1 font-extrabold leading-snug">
          <span className="block truncate">{user?.fullName}</span>
          <span className="text-[14.5px] font-semibold text-apc-blue-pale">{user?.tester ? 'Tester' : myTitle(user, profile)}</span>
        </p>
        <button type="button" aria-label="Đóng menu" className="grid h-11 w-11 shrink-0 place-items-center rounded-[10px] bg-paper/15" onClick={close}>
          <Icon name="close" />
        </button>
      </div>
      <nav aria-label="Các mục quản trị">
        {sections.map((section) => {
          const content = (
            <>
              <Icon name={section.icon ?? 'chevron_right'} className="text-[24px]" />
              <span className="flex-1">{section.label}</span>
              {newApplications > 0 && section.items.some((item) => item.to === '/admin/recruitment') && (
                <span>
                  {newApplications}
                  <span className="sr-only"> đơn mới</span>
                </span>
              )}
            </>
          )
          if (section !== current || section.items.length === 1)
            return (
              <Link key={section.label} to={section.items[0]!.to} onClick={close} aria-current={section === current ? 'true' : undefined} className={`${rowClass} ${section === current ? 'bg-apc-gold text-ink' : ''}`}>
                {content}
              </Link>
            )
          return (
            <details key={section.label} open className="group">
              <summary className={`${rowClass} cursor-pointer list-none bg-apc-gold text-ink [&::-webkit-details-marker]:hidden`}>
                {content}
                <Icon name="expand_more" className="text-[24px] group-open:rotate-180" />
              </summary>
              <ul className="mb-1.5 mt-[3px]">
                {section.items.map((item) => (
                  <li key={item.to}>
                    <NavLink
                      to={item.to}
                      end={section.items.some((other) => other !== item && isUnder(other.to, item.to))}
                      onClick={close}
                      className={({ isActive }) => `flex min-h-11 items-center rounded-[9px] pl-12 pr-3 text-[16px] ${isActive ? 'bg-apc-gold-soft font-extrabold text-ink' : 'font-bold'}`}
                    >
                      {item.label}
                    </NavLink>
                  </li>
                ))}
              </ul>
            </details>
          )
        })}
      </nav>
      <Link to="/portal" onClick={close} className={`${rowClass} mt-3 bg-paper/15`}>
        <Icon name="person" className="text-[24px]" />
        Về trang của tôi
        <Icon name="arrow_forward" className="ml-auto" />
      </Link>
    </dialog>
  )
}

type AreaLayoutProps = {
  /** tên khu, ví dụ "Quản trị" */
  title: string
  /** đường dẫn gốc, ví dụ /admin */
  root: string
  menu: readonly MenuGroup[]
}

/**
 * Khung của /admin (Sitemap mục 8, 10; portal có khung riêng ở PortalLayout), không có header và footer của trang web: thanh trái
 * theo nhóm; một hàng trên cùng gồm tìm nhanh, tab các trang của nhóm, nút chuyển khu và tài khoản; rồi tới thẳng nội dung.
 * Dưới 1024px thanh trái thành thanh dưới và menu phủ kín màn, hàng tab xuống dòng riêng. Menu sửa trong src/lib/menu.ts. Quy tắc bố
 * cục trang: DESIGN.md.
 */
export function AreaLayout({ title, root, menu }: AreaLayoutProps) {
  const { user } = useAuth()
  const { pathname, search: query, state } = useLocation()
  const profile = useMyProfile()
  const drawer = useRef<HTMLDialogElement>(null)
  const [open, setOpen] = useState(false)
  function openMenu() {
    drawer.current?.showModal()
    setOpen(true)
  }
  // Bộ lọc đang dùng của từng danh sách: từ hồ sơ bấm nút về thì còn nguyên.
  const [filters, setFilters] = useState<Record<string, { search: string; state: unknown }>>({})
  if (filters[pathname]?.search !== query || filters[pathname]?.state !== state) setFilters({ ...filters, [pathname]: { search: query, state } })

  const sections = visibleMenu(menu, user)
  const pages = menuPages(menu)
  // Đường dẫn khớp nguyên văn đứng trước: `/admin/members/achievements` cũng khớp `/admin/members/:id`.
  const hit = pages.find(({ page }) => page.to === pathname) ?? pages.find(({ page }) => matchPath({ path: page.to, end: true }, pathname))
  // Trang hồ sơ (thành viên, sự kiện, đợt tuyển): hàng tab đổi thành nút về danh sách và các mục của hồ sơ đó.
  const record = [hit, pages.find(({ page }) => page === hit?.parent)].find((entry) => entry?.page.view === 'page')
  const params = matchPath({ path: record?.page.to ?? '', end: false }, pathname)?.params ?? {}
  const recordTabs = (record?.parent?.children ?? []).filter((page) => page.page && page.tab && record?.page.tab && hasAnyRole(user, page.roles))
  const backLabel = record?.parent === record?.group.items[0] ? record?.group.label : record?.parent?.label
  // Nhóm đang mở: mục có đường dẫn dài nhất khớp với trang (để /admin không khớp mọi trang con của nó).
  const items = sections.flatMap((section) => section.items)
  const openItem = items
    .filter((item) => pathname === item.to || (item.to !== root && isUnder(pathname, item.to)))
    .sort((a, b) => b.to.length - a.to.length)[0]
  const bottom = ADMIN_BOTTOM.flatMap((to) => items.find((item) => item.to === to) ?? []).slice(0, 4)
  const current = sections.find((section) => (openItem ? section.items.includes(openItem) : section.label === hit?.group.label))
  const groupTabs = current?.items.map((item) => (
    <NavLink key={item.to} to={item.to} end={current.items.some((other) => other !== item && isUnder(other.to, item.to))}>
      {item.icon && <Icon name={item.icon} className="text-[19px]" />}
      {item.label}
    </NavLink>
  ))

  useEffect(revealActiveTab, [pathname])

  if (hit?.page.view === 'full')
    return (
      <div className="admin-area !p-0">
        <Outlet />
      </div>
    )

  return (
    <div className="admin-area area-shell flex min-h-screen bg-paper">
      <a href="#area-content" className="sr-only focus:not-sr-only focus:fixed focus:left-2 focus:top-2 focus:z-50 focus:bg-paper focus:p-3">
        Tới nội dung
      </a>
      <nav aria-label={`Menu ${title.toLowerCase()}`} className="sticky top-0 h-screen w-[84px] shrink-0 overflow-y-auto bg-ink pb-4 pt-3 max-lg:hidden">
        <Link to={root} className="mx-auto mb-2.5 grid h-[50px] w-11 place-items-center rounded-lg bg-paper" aria-label={`Về đầu khu ${title.toLowerCase()}`}>
          <span className="mark-stack w-[29px]">
            {['red', 'gold', 'blue'].map((color) => (
              <img key={color} src={`/assets/home/mark/mark-${color}.png`} alt="" />
            ))}
          </span>
        </Link>
        {sections.map((section) => (
          <Link
            key={section.label}
            to={section.items[0]!.to}
            aria-current={section === current ? 'true' : undefined}
            className={`grid justify-items-center gap-[3px] py-[9px] text-[13.5px] font-bold focus-visible:outline-offset-[-3px] ${section === current ? 'text-apc-gold' : 'text-[#C9D6E6] hover:text-paper'}`}
          >
            <Icon name={section.icon ?? 'chevron_right'} className="text-[24px]" />
            {section.label}
          </Link>
        ))}
      </nav>
      <PhoneMenu dialog={drawer} title={title} sections={sections} current={current} profile={profile} open={open} onClose={() => setOpen(false)} />

      <div className="min-w-0 flex-1">
        <header className="sticky top-0 z-20 bg-paper">
          <div className="relative flex items-center gap-1.5 px-2 pt-1.5 max-lg:flex-wrap lg:gap-1 lg:pb-1.5 lg:pl-4 lg:pr-5 lg:pt-2.5">
            <button
              type="button"
              className="grid h-11 w-11 shrink-0 place-items-center rounded-md hover:bg-soft lg:hidden"
              aria-label={`Mở menu ${title.toLowerCase()}`}
              aria-haspopup="dialog"
              aria-expanded={open}
              onClick={openMenu}
            >
              <Icon name="menu" />
            </button>
            {hasAnyRole(user, ['DEPARTMENT_MANAGER', 'BOARD']) ? <SearchLink active={pathname === '/admin/search'} /> : <QuickSearch />}
            {/* Điện thoại: hàng trên là tên trang hoặc nút về danh sách, các tab xuống hàng dưới. */}
            {record?.parent ? (
              <Link to={{ pathname: record.parent.to, search: filters[record.parent.to]?.search ?? '' }} state={filters[record.parent.to]?.state} data-back className="area-back">
                <Icon name="arrow_back" className="text-[20px]" />
                <span className="sr-only">Về </span>
                {backLabel}
              </Link>
            ) : (
              <b className="min-w-0 flex-1 truncate font-display text-[21px] font-bold lg:hidden">{openItem ? (openItem === current?.items[0] ? current?.label : openItem.label) : hit?.page.label}</b>
            )}
            {record?.parent ? (
              <nav aria-label={record.page.title ?? record.page.label} className="area-tabs">
                <RecordTabs record={record.page} tabs={recordTabs} params={params} pathname={pathname} />
                {record.page.keepTabs && groupTabs}
                <div id="record-tabs" className="contents" />
              </nav>
            ) : (
              current && (
                <nav aria-label={current.label} className={`area-tabs ${current.items.length === 1 ? 'max-lg:hidden' : ''}`}>
                  {groupTabs}
                </nav>
              )
            )}
            <div className="flex shrink-0 items-center gap-1 max-lg:order-2 lg:ml-auto">
              <AreaSwitch current="admin" />
              <AccountMenu profile={profile} showName={!record} className="max-lg:hidden" />
            </div>
          </div>
        </header>
        <div id="area-content" tabIndex={-1} className="px-4 pb-10 pt-2 outline-none lg:pr-5">
          <Outlet />
        </div>
      </div>
      <nav aria-label="Menu dưới" className="area-bottom fixed inset-x-0 bottom-0 z-20 grid auto-cols-fr grid-flow-col bg-ink pb-[env(safe-area-inset-bottom)] text-paper lg:hidden">
        {bottom.map((item) => (
          <Link key={item.to} to={item.to} aria-current={item === openItem ? 'page' : undefined} className={`${BOTTOM_ITEM} ${item === openItem ? 'text-apc-gold' : ''}`}>
            <Icon name={item.icon ?? 'chevron_right'} className={`text-[23px] ${item === openItem ? '[font-variation-settings:"FILL"_1]' : ''}`} />
            {item.to === '/admin/members' ? 'Thành viên' : item.label}
          </Link>
        ))}
        <button type="button" aria-haspopup="dialog" aria-expanded={open} onClick={openMenu} className={BOTTOM_ITEM}>
          <Icon name="more_horiz" className="text-[23px]" />
          Thêm
        </button>
      </nav>
    </div>
  )
}
