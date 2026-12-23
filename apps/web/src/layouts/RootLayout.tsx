import { useEffect, useRef } from 'react'
import { Outlet, useLocation, useNavigationType } from 'react-router-dom'

import { JoinBand } from '../components/JoinBand'
import { RoundBanner } from '../components/RoundBanner'
import { Toaster } from '../components/Toaster'
import { UnsavedGuard } from '../components/UnsavedGuard'
import { useApi } from '../hooks/useApi'
import { useReveal } from '../hooks/useReveal'
import { SiteStateContext } from '../hooks/useSite'
import { useSiteSource } from '../hooks/useSiteSource'
import type { Page } from '../lib/api'
import type { AboutData } from '../pages/about/types'
import { roundPhase } from '../pages/recruitment/roundPhase'
import type { RecruitmentRound } from '../pages/recruitment/types'
import { Navbar } from './Navbar'
import type { SiteContext } from './siteData'
import { SiteFooter } from './SiteFooter'
import { SitePreviewBar } from './SitePreviewBar'

/** Hai đường dẫn cùng một danh sách: danh sách ↔ trang con của nó. */
const samePage = (a: string, b: string) => a.startsWith(`${b}/`) || b.startsWith(`${a}/`)

// Portal, quản trị có khung riêng; điểm danh, khảo sát và trang giấy là một trang gọn: đều không dùng header và footer của trang web.
const OWN_FRAME = /^\/(admin|portal|check-in|vao|survey|certificates)(\/|$)/
// Trang chủ có dải lớn riêng; trang tuyển, đăng nhập và tài khoản không cần nhắc nộp đơn. Trang 404 tự ẩn dải bằng CSS.
const NO_BANNER = /^\/($|(recruitment|login|forgot-password|reset-password|account)(\/|$))/

/**
 * Ảnh còn đang tải làm đổi bố cục thì trình duyệt ngắt cuộn mượt: trang đứng lại mà chưa tới đầu thì nhảy nốt lên. Người dùng tự
 * cuộn, bấm phím, hoặc trang tự cuộn xuống chỗ khác thì thôi.
 */
function settleAtTop() {
  const own = ['wheel', 'touchstart', 'pointerdown', 'keydown'] as const
  let before = window.scrollY
  const stop = () => {
    clearInterval(timer)
    for (const type of own) window.removeEventListener(type, stop)
  }
  const timer = setInterval(() => {
    const now = window.scrollY
    if (now > 0 && now < before) {
      before = now
      return
    }
    if (now > 0 && now === before) window.scrollTo({ top: 0, behavior: 'instant' })
    stop()
  }, 150)
  for (const type of own) window.addEventListener(type, stop, { passive: true })
  return stop
}

/** Layout dùng chung của trang công khai: menu, dải đợt tuyển, nội dung route, dải mời gia nhập, chân trang. */
export function RootLayout() {
  const { pathname, search, hash, key } = useLocation()
  const navigationType = useNavigationType()
  useReveal(pathname)

  const ownFrame = OWN_FRAME.test(pathname)
  const rounds = useApi<Page<RecruitmentRound>>(ownFrame ? null : '/public/recruitment-rounds')
  const loadedAbout = useApi<AboutData>(ownFrame ? null : '/public/about')
  const { state: siteState, about: draftAbout, preview } = useSiteSource(ownFrame)
  const about = draftAbout && loadedAbout.data ? { ...loadedAbout, data: { ...loadedAbout.data, ...draftAbout } } : loadedAbout
  const round = rounds.data && (rounds.data.items.find((item) => roundPhase(item) === 'open') ?? null)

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
    if (previous.key === key || navigationType === 'POP' || (hash && document.getElementById(hash.slice(1)))) return
    if (previous.pathname === pathname && previous.search !== search) return
    // Portal, quản trị: chi tiết mở thành modal, danh sách phía sau giữ nguyên vị trí.
    if (/^\/(admin|portal)\/./.test(pathname) && samePage(previous.pathname, pathname)) return
    // Không ghi `behavior`: CSS đã đặt cuộn mượt và tự tắt khi máy bật giảm chuyển động.
    window.scrollTo({ top: 0 })
    // Có hash thì trang mới tự cuộn tới mục đó khi tải xong.
    return hash ? undefined : settleAtTop()
  }, [pathname, search, hash, key, navigationType])

  if (ownFrame)
    return (
      <>
        <Outlet />
        {/* cùng cỡ nút với khung quản trị và portal */}
        <div className="admin-area">
          <UnsavedGuard />
          <Toaster />
        </div>
      </>
    )

  return (
    <SiteStateContext value={siteState}>
      {preview && <SitePreviewBar preview={preview} />}
      {(preview || !siteState.site.settings.indexable) && <NoIndex />}
      <div id="top" className="site-body">
        <a href="#noi-dung" className="sr-only focus:not-sr-only focus:fixed focus:left-2 focus:top-2 focus:z-[60] focus:bg-paper focus:p-3">
          Bỏ qua menu
        </a>
        <Navbar round={round} fanpage={about.data?.fanpage} />
        {round && !NO_BANNER.test(pathname) && <RoundBanner round={round} />}
        {/* Chờ biết có dải đợt tuyển hay không rồi mới vẽ, để dải hiện ra không đẩy cả trang xuống. */}
        <div id="noi-dung" tabIndex={-1} className={`scroll-mt-20 outline-none ${rounds.loading && !NO_BANNER.test(pathname) ? 'hold-paint' : ''}`}>
          <Outlet context={{ round, rounds, about } satisfies SiteContext} />
        </div>
        <JoinBand path={pathname} round={round} />
      </div>
      <SiteFooter email={about.data?.contactEmail ?? 'apc.sot@umt.edu.vn'} fanpage={about.data?.fanpage} />
      {/* mốc cuối trang cho cuộn hít (home.css) */}
      <div aria-hidden className="snap-end h-px" />
      <UnsavedGuard />
      <Toaster />
    </SiteStateContext>
  )
}

/** React tự đưa thẻ này lên <head>: bản nháp, hoặc CLB đang tắt "Cho Google tìm thấy". */
const NoIndex = () => <meta name="robots" content="noindex, nofollow" />
