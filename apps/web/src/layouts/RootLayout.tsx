import { useEffect, useRef } from 'react'
import { Outlet, useLocation, useNavigationType } from 'react-router-dom'

import { JoinBand } from '../components/JoinBand'
import { RoundBanner } from '../components/RoundBanner'
import { Toaster } from '../components/Toaster'
import { UnsavedGuard } from '../components/UnsavedGuard'
import { useApi } from '../hooks/useApi'
import { useBackPlace } from '../hooks/useBackPlace'
import { useFreshVersion } from '../hooks/useFreshVersion'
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
import { SiteTabs } from './SiteTabs'

/** Hai đường dẫn cùng một danh sách: danh sách ↔ trang con của nó. */
const samePage = (a: string, b: string) => a.startsWith(`${b}/`) || b.startsWith(`${a}/`)

// Portal, quản trị có khung riêng; điểm danh, khảo sát và trang giấy là một trang gọn: đều không dùng header và footer của trang web.
const OWN_FRAME = /^\/(admin|portal|check-in|vao|survey|certificates)(\/|$)/
// Trang chủ có dải lớn riêng; trang tuyển, đăng nhập và tài khoản không cần nhắc nộp đơn. Trang 404 tự ẩn dải bằng CSS.
const NO_BANNER = /^\/($|(recruitment|login|forgot-password|reset-password|account)(\/|$))/

/** Layout dùng chung của trang công khai: menu, dải đợt tuyển, nội dung route, dải mời gia nhập, chân trang. */
export function RootLayout() {
  const { pathname, search, hash, key } = useLocation()
  const navigationType = useNavigationType()
  useReveal(pathname)
  useBackPlace()
  useFreshVersion(pathname)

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

  // Sang trang khác (hoặc bấm lại link trang đang mở) thì đứng ngay ở đầu trang. Nút Lùi/Tiến (POP) thì useBackPlace đưa về chỗ cũ;
  // chỉ đổi bộ lọc hay số trang trên URL thì không cuộn.
  const last = useRef({ pathname, search, key })
  useEffect(() => {
    const { current: previous } = last
    last.current = { pathname, search, key }
    if (previous.key === key || navigationType === 'POP' || (hash && document.getElementById(hash.slice(1)))) return
    if (previous.pathname === pathname && previous.search !== search) return
    // Portal, quản trị: chi tiết mở thành modal, danh sách phía sau giữ nguyên vị trí.
    if (/^\/(admin|portal)\/./.test(pathname) && samePage(previous.pathname, pathname)) return
    // instant: trượt lên từ từ thì trang mới trông như đang trôi.
    window.scrollTo({ top: 0, behavior: 'instant' })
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
        {/* Trang cá nhân, bài viết, buổi sự kiện trên điện thoại: ảnh bìa phải sát thanh đầu trang, dải mời đã có ở cuối. */}
        {round && !NO_BANNER.test(pathname) && <RoundBanner round={round} className={/^\/(people|news|events)\/[^/]+$/.test(pathname) ? 'max-sm:hidden' : ''} />}
        {/* Chờ biết có dải đợt tuyển hay không rồi mới vẽ, để dải hiện ra không đẩy cả trang xuống. */}
        <div id="noi-dung" tabIndex={-1} className={`scroll-mt-20 outline-none ${rounds.loading && !NO_BANNER.test(pathname) ? 'hold-paint' : ''}`}>
          <Outlet context={{ round, rounds, about } satisfies SiteContext} />
        </div>
        <JoinBand path={pathname} round={round} />
      </div>
      <SiteFooter email={about.data?.contactEmail ?? 'apc.sot@umt.edu.vn'} fanpage={about.data?.fanpage} />
      <SiteTabs />
      <UnsavedGuard />
      <Toaster />
    </SiteStateContext>
  )
}

/** React tự đưa thẻ này lên <head>: bản nháp, hoặc CLB đang tắt "Cho Google tìm thấy". */
const NoIndex = () => <meta name="robots" content="noindex, nofollow" />
