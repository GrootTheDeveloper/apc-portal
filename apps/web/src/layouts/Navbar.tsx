import { useEffect, useRef, useState } from 'react'
import { Link, NavLink, useLocation } from 'react-router-dom'

import { UmtojLink, UmtojNotice } from '../components/UmtojLink'
import { buttonClass } from '../components/buttonClass'
import { Icon } from '../components/Icon'
import { useAuth } from '../hooks/useAuth'
import { useMediaMatch } from '../hooks/useMediaMatch'
import { useNavScroll } from '../hooks/useNavScroll'
import { useSite } from '../hooks/useSite'
import { applyPath, type OpenRound, timeLeft } from './siteData'
import { SiteSearch } from './SiteSearch'

const NAV_LINKS = [
  { label: 'Giới thiệu', to: '/about' },
  { label: 'Gương mặt', to: '/people' },
  { label: 'Sự kiện', to: '/events' },
  { label: 'Tin tức', to: '/news' },
  { label: 'Dự án', to: '/projects' },
  { label: 'Gia nhập APC', to: '/recruitment' },
] as const

// Gạch chân đỏ chạy ra khi rê chuột, giữ nguyên ở trang đang mở.
const linkBase =
  "relative flex min-h-11 items-center gap-1 whitespace-nowrap text-[16px] font-extrabold transition-colors hover:text-apc-red after:absolute after:inset-x-0 after:bottom-0.5 after:h-[3px] after:origin-left after:bg-apc-red after:transition-transform after:duration-300 after:content-[''] hover:after:scale-x-100"
const phoneLinkClass = 'flex min-h-[54px] items-center font-display text-[25px] font-bold leading-tight hover:text-apc-red'

/**
 * Khách thấy Đăng nhập, người đã đăng nhập thấy Vào Portal. Đang hỏi thì chừa chỗ để menu không nhảy; hỏi không được thì dẫn vào
 * Portal, nơi có nút Thử lại, để người còn phiên không phải gõ lại mật khẩu.
 */
function AccountButton({ className = '', onNavigate }: { className?: string; onNavigate?: () => void }) {
  const { status, user } = useAuth()
  const known = user !== null || status === 'error'
  return (
    <Link to={known ? '/portal' : '/login'} onClick={onNavigate} className={buttonClass('outline', `mb-1 !min-h-[46px] !px-5 !text-[16px] ${status === 'loading' ? 'invisible' : ''} ${className}`)}>
      <Icon name={known ? 'person' : 'login'} className="text-[20px] xl:!hidden" />
      {known ? 'Vào Portal' : 'Đăng nhập'}
    </Link>
  )
}

export function Navbar({ round, fanpage }: { round: OpenRound; fanpage: string | undefined }) {
  const { scrolled, down } = useNavScroll()
  const { logo, umtojUrl } = useSite().site.settings
  const { key, pathname } = useLocation()
  // Trang cuộc thi nằm trong mục Sự kiện.
  const inEvents = (to: string) => to === '/events' && /^\/contests(\/|$)/.test(pathname)
  // Nhớ menu mở ở trang nào: sang trang khác bằng cách nào (kể cả nút Lùi) thì cũng tự đóng.
  const [openedAt, setOpenedAt] = useState<string | null>(null)
  const menuOpen = openedAt === key
  const toggle = useRef<HTMLButtonElement>(null)
  const [notice, setNotice] = useState(false)
  const closeMenu = () => setOpenedAt(null)
  useMediaMatch('(min-width: 1280px)', closeMenu)

  // Menu phủ kín màn: khóa cuộn trang phía sau, Esc thì đóng và trả tiêu điểm về nút Menu.
  useEffect(() => {
    if (!menuOpen) return
    const { overflow } = document.body.style
    document.body.style.overflow = 'hidden'
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      setOpenedAt(null)
      toggle.current?.focus()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => {
      document.body.style.overflow = overflow
      window.removeEventListener('keydown', onKeyDown)
    }
  }, [menuOpen])

  return (
    <header
      className={`site-nav sticky top-0 z-50 bg-paper${scrolled ? ' nav-scrolled' : ''}${down && !menuOpen ? ' nav-up' : ''}`}
      // Tab ra khỏi menu đang mở thì đóng, để tiêu điểm không nằm dưới lớp phủ.
      onBlur={(event) => menuOpen && event.relatedTarget && !event.currentTarget.contains(event.relatedTarget) && closeMenu()}
    >
      <div className="mx-auto flex h-[72px] w-full max-w-container-max items-center justify-between gap-6 px-4 md:px-8">
        <Link className="flex min-h-11 min-w-11 shrink-0 items-center gap-2 font-display text-[17px] font-bold leading-[1.05] text-apc-red-deep" to="/" onClick={closeMenu}>
          <span aria-hidden className="mark-stack w-7 xl:w-9">
            {logo ? <img src={`${logo}?w=480`} alt="" className="h-full object-contain" /> : ['red', 'gold', 'blue'].map((color) => <img key={color} src={`/assets/home/mark/mark-${color}.png`} alt="" />)}
          </span>
          <span className="max-xl:sr-only">
            Applied
            <br />
            Programming Club
          </span>
        </Link>
        <nav aria-label="Menu chính" className="hidden items-center gap-[22px] xl:flex">
          {NAV_LINKS.map((link) => (
            <NavLink key={link.to} to={link.to} className={({ isActive }) => `${linkBase} ${isActive || inEvents(link.to) ? 'text-apc-red' : 'after:scale-x-0'}`}>
              {link.label}
            </NavLink>
          ))}
          <UmtojLink className={`${linkBase} after:scale-x-0`} external={<span aria-hidden> ↗</span>}>
            UMTOJ
          </UmtojLink>
        </nav>
        <div className="hidden items-center gap-6 xl:flex">
          <Link to="/search" aria-label="Tìm kiếm trong APC" title="Tìm kiếm trong APC" className="grid h-[46px] w-[46px] place-items-center rounded-xl bg-soft hover:bg-apc-blue-pale">
            <Icon name="search" className="text-[26px]" />
          </Link>
          <AccountButton />
        </div>
        <button
          ref={toggle}
          type="button"
          className="-mr-1.5 inline-flex min-h-11 items-center gap-2 px-1.5 text-[15.5px] font-extrabold text-apc-blue xl:hidden"
          aria-expanded={menuOpen}
          aria-controls="mobile-menu"
          onClick={() => setOpenedAt(menuOpen ? null : key)}
        >
          <Icon name={menuOpen ? 'close' : 'menu'} className="text-[20px]" />
          {menuOpen ? 'Đóng' : 'Menu'}
        </button>
      </div>
      {notice && <UmtojNotice onClose={() => setNotice(false)} />}
      {menuOpen && (
        <div id="mobile-menu" className="absolute inset-x-0 top-full h-[calc(100dvh-72px)] overflow-y-auto overscroll-contain bg-paper px-4 pb-8 pt-1.5 md:px-8 xl:hidden">
          <SiteSearch onSearch={closeMenu} />
          <nav aria-label="Menu chính" className="my-3">
            {NAV_LINKS.map((link) => (
              <NavLink key={link.to} to={link.to} onClick={closeMenu} className={({ isActive }) => `${phoneLinkClass} ${isActive || inEvents(link.to) ? 'text-apc-red' : ''}`}>
                {link.label}
                <Icon name="chevron_right" className="ml-auto text-[26px] text-[#9FB0C6]" />
              </NavLink>
            ))}
            {umtojUrl ? (
              <a href={umtojUrl} target="_blank" rel="noopener noreferrer" onClick={closeMenu} className={phoneLinkClass}>
                UMTOJ
                <Icon name="north_east" className="ml-2 text-[22px] text-muted" />
              </a>
            ) : (
              <button
                type="button"
                aria-haspopup="dialog"
                className={`${phoneLinkClass} w-full text-left`}
                onClick={() => {
                  // Menu đóng trước, tiêu điểm đứng ở nút Menu để đóng hộp xong còn chỗ quay về.
                  closeMenu()
                  toggle.current?.focus()
                  setNotice(true)
                }}
              >
                UMTOJ
              </button>
            )}
          </nav>
          {round && (
            <div className="relative mb-4">
              <img alt="" src="/assets/mascot/song_vay.webp" width={316} height={420} className="pointer-events-none absolute bottom-full right-4 h-[104px] w-auto translate-y-1.5" />
              <Link to={applyPath(round)} onClick={closeMenu} className={buttonClass('primary', 'relative !min-h-14 w-full !px-4')}>
                Nộp đơn vào APC, {timeLeft(round.closesAt)}
              </Link>
            </div>
          )}
          <div className="grid gap-3">
            <AccountButton className="w-full" onNavigate={closeMenu} />
            <Link to="/lookup" onClick={closeMenu} className={buttonClass('outline', '!min-h-[46px] w-full !text-[16px]')}>
              <Icon name="confirmation_number" className="text-[20px]" />
              Xem lại đơn, vé
            </Link>
            {fanpage && (
              <a href={fanpage} target="_blank" rel="noopener noreferrer" className="mx-auto mt-1 inline-flex min-h-11 items-center gap-1.5 font-extrabold text-apc-blue underline underline-offset-2">
                <Icon name="chat" className="text-[20px]" />
                Nhắn fanpage
              </a>
            )}
          </div>
        </div>
      )}
    </header>
  )
}
