import { useEffect, useRef } from 'react'
import { Outlet, useLocation, useNavigationType } from 'react-router-dom'

import { useReveal } from '../hooks/useReveal'
import { Navbar } from './Navbar'
import { SiteFooter } from './SiteFooter'

/** Hai đường dẫn quản trị cùng một danh sách: danh sách ↔ trang con của nó. */
const samePage = (a: string, b: string) => a.startsWith(`${b}/`) || b.startsWith(`${a}/`)

/**
 * Layout dùng chung: Navbar + nội dung route (Outlet) + SiteFooter. Mỗi trang tự bọc <main> của mình.
 * Nội dung nằm trong `.site-body` (nền đặc, z-index cao hơn) để footer dính đáy lộ ra như kéo rèm khi cuộn hết trang.
 */
export function RootLayout() {
  const { pathname, search, hash, key } = useLocation()
  const navigationType = useNavigationType()
  useReveal(pathname)

  // Link như /#activities từ trang khác: trình duyệt tìm anchor trước khi React render, nên tự cuộn sau khi render.
  useEffect(() => {
    // instant: cuộn mượt bị ngắt khi ảnh còn đang tải làm đổi layout.
    if (hash) document.getElementById(hash.slice(1))?.scrollIntoView({ behavior: 'instant' })
  }, [pathname, hash])

  // Sang trang khác (hoặc bấm lại link trang đang mở) thì lướt lên đầu trang. Nút Lùi/Tiến (POP) giữ vị trí cũ do trình
  // duyệt khôi phục; chỉ đổi bộ lọc hay số trang trên URL thì không cuộn.
  const last = useRef({ pathname, search, key })
  useEffect(() => {
    const { current: previous } = last
    last.current = { pathname, search, key }
    if (previous.key === key || navigationType === 'POP' || hash) return
    if (previous.pathname === pathname && previous.search !== search) return
    // Quản trị: chi tiết mở thành modal, danh sách phía sau giữ nguyên vị trí.
    if (pathname.startsWith('/admin/') && previous.pathname.startsWith('/admin/') && samePage(previous.pathname, pathname)) return
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }, [pathname, search, hash, key, navigationType])

  // Khu quản trị có khung riêng (AdminLayout), không dùng header và footer của trang web.
  if (pathname === '/admin' || pathname.startsWith('/admin/')) return <Outlet />

  return (
    <>
      <div id="top" className="site-body">
        <Navbar />
        <Outlet />
      </div>
      <SiteFooter />
      {/* mốc cuối trang cho cuộn hít (home.css) */}
      <div aria-hidden className="snap-end h-px" />
    </>
  )
}
