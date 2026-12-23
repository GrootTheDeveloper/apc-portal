import { Link, useLocation } from 'react-router-dom'

import { Icon } from '../components/Icon'
import { useAuth } from '../hooks/useAuth'

const TABS = [
  { to: '/', label: 'Trang chủ', icon: 'home' },
  { to: '/events', label: 'Sự kiện', icon: 'event' },
  { to: '/people', label: 'Gương mặt', icon: 'groups' },
  { to: '/news', label: 'Tin tức', icon: 'news' },
]
// Đang điền form thì nhường cả màn cho form.
const FORM = /^\/(login|forgot-password|reset-password|account)(\/|$)|\/(apply|register|remind)$/

const isActive = (to: string, pathname: string) => (to === '/' ? pathname === '/' : pathname === to || pathname.startsWith(`${to}/`) || (to === '/events' && /^\/contests(\/|$)/.test(pathname)))

/** Thanh dưới của trang khách trên điện thoại: các trang hay xem, khỏi phải mở Menu. Đã đăng nhập thì ô cuối về Portal. */
export function SiteTabs() {
  const { pathname } = useLocation()
  const { user } = useAuth()
  if (FORM.test(pathname)) return null
  const last = user ? { to: '/portal', label: 'Portal', icon: 'person' } : { to: '/recruitment', label: 'Gia nhập', icon: 'person_add' }
  return (
    <nav aria-label="Menu dưới" className="site-tabs fixed inset-x-0 bottom-0 z-40 grid grid-cols-5 border-t border-[#D5DDE8] bg-paper pb-[env(safe-area-inset-bottom)] lg:hidden">
      {[...TABS, last].map((tab) => {
        const active = isActive(tab.to, pathname)
        return (
          <Link
            key={tab.to}
            to={tab.to}
            aria-current={active ? 'page' : undefined}
            className={`grid min-h-[58px] place-items-center content-center gap-0.5 whitespace-nowrap text-[12.5px] font-bold focus-visible:outline-offset-[-3px] min-[360px]:text-[13.5px] ${active ? 'text-apc-red' : 'text-ink'}`}
          >
            <Icon name={tab.icon} className={`text-[23px] ${active ? '[font-variation-settings:"FILL"_1]' : ''}`} />
            {tab.label}
          </Link>
        )
      })}
    </nav>
  )
}
