import { useEffect, useRef } from 'react'
import { Link, resolvePath, useLocation } from 'react-router-dom'

export type SubTab = { to: string; label: string; count?: number }

/**
 * Tab cấp hai gạch chân, mỗi tab là một link (`/admin/recruitment?tab=results`). Tab đang mở là tab có đường dẫn khớp và
 * mọi tham số trong `to` đều khớp với URL; tab không có tham số là tab mặc định.
 */
export function SubTabs({ label, tabs }: { label: string; tabs: readonly SubTab[] }) {
  const { pathname, search } = useLocation()
  const nav = useRef<HTMLElement>(null)
  const query = new URLSearchParams(search)
  const current = tabs
    .map((tab) => {
      const path = resolvePath(tab.to, pathname)
      const params = [...new URLSearchParams(path.search)]
      return { tab, size: params.length, match: path.pathname === pathname && params.every(([key, value]) => query.get(key) === value) }
    })
    .filter(({ match }) => match)
    .sort((a, b) => b.size - a.size)[0]?.tab

  // Điện thoại: hàng tab cuộn ngang, đưa tab đang mở vào tầm nhìn.
  useEffect(() => {
    const link = nav.current?.querySelector<HTMLElement>('[aria-current]')
    if (link) nav.current?.scrollTo({ left: link.offsetLeft - 40, behavior: 'instant' })
  }, [current?.to])

  return (
    <nav ref={nav} aria-label={label} className="sub-tabs">
      {tabs.map((tab) => (
        <Link key={tab.to} to={tab.to} aria-current={tab === current ? 'page' : undefined}>
          {tab.label}
          {tab.count !== undefined && ` ${tab.count}`}
        </Link>
      ))}
    </nav>
  )
}
