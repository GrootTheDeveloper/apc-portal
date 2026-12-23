import { matchRoutes, Navigate, Outlet, type RouteObject } from 'react-router-dom'

import { RequireAuth } from './components/RequireAuth'
import { PageTitle } from './components/Seo'
import { RouteErrorBoundary } from './components/RouteErrorBoundary'
import { RouteFocus } from './components/RouteFocus'
import { RouteProgress } from './components/RouteProgress'
import { RootLayout } from './layouts/RootLayout'
import { ADMIN_ROLES } from './lib/auth'
import { ADMIN_MENU, type MenuGroup, type MenuItem, menuPages, PORTAL_MENU } from './lib/menu'
import { HomePage } from './pages/home/HomePage'
import { NotFound } from './pages/NotFound'
import { PortalHome } from './pages/portal/PortalHome'

// MỌI route của web khai báo ở đây (A3). `isAppPath` bên dưới đọc thẳng cây này để kiểm `returnTo`,
// nên thêm route mới chỉ cần khai báo một lần. Trang portal/quản trị khai báo trong src/lib/menu.ts
// (menu và route sinh từ cùng một mảng). Trang nào cũng tải lười, khung portal và quản trị cũng vậy, trừ trang chủ.

/** Route con của /portal hoặc /admin sinh từ menu: mỗi trang tự chặn theo `roles` của nó. Mục chưa có trang thì chưa có route. */
function areaRoutes(menu: readonly MenuGroup[], root: string): RouteObject[] {
  return menuPages(menu).flatMap(({ page }) => {
    if (!page.page) return []
    const path = page.to === root ? undefined : page.to.slice(root.length + 1)
    return {
      ...(path ? { path } : {}),
      element: (
        <RequireAuth roles={page.roles} alumni={page.alumni} onlyFor={page.onlyFor} compact>
          {/* Đứng trước nội dung: trang có Seo riêng (tên bài, tên người) thì tên đó đè lên. */}
          <PageTitle title={page.title ?? page.label} />
          <Outlet />
        </RequireAuth>
      ),
      children: [{ index: true, lazy: page.page }],
    }
  })
}

/**
 * Route của /admin và /portal: trang con (chi tiết, tạo, sửa) lồng trong trang cha và mở thành modal (AdminListShell); trang con có
 * `view` là trang riêng.
 */
function modalRoutes(items: readonly MenuItem[], root: string): RouteObject[] {
  return items.flatMap((item) => {
    const { page: loadPage, children = [] } = item
    const modals = children.filter((child) => !child.view)
    const pages = modalRoutes(children.filter((child) => child.view), root)
    if (!loadPage || modals.length === 0) return [...areaRoutes([{ label: item.label, items: [{ ...item, children: [] }] }], root), ...pages]
    return [
      {
        path: item.to.slice(root.length + 1),
        lazy: async () => {
          const [{ Component: Page }, { AdminListShell }] = await Promise.all([loadPage(), import('./layouts/AdminListShell')])
          return {
            Component: () => (
              <RequireAuth roles={item.roles} alumni={item.alumni} onlyFor={item.onlyFor} compact>
                <PageTitle title={item.title ?? item.label} />
                <AdminListShell item={{ ...item, children: modals }}>
                  <Page />
                </AdminListShell>
              </RequireAuth>
            ),
          }
        },
        children: areaRoutes([{ label: item.label, items: modals }], item.to),
      },
      ...pages,
    ]
  })
}

export const appRoutes: RouteObject[] = [
  {
    path: '/',
    element: (
      <>
        <RootLayout />
        <RouteFocus />
        <RouteProgress />
      </>
    ),
    // Lần mở đầu tiên chờ tải mã của trang thì để trống, như lúc chưa tải xong web.
    HydrateFallback: () => null,
    // Lỗi render hoặc lỗi tải trang lười ở bất kỳ route con nào cũng dồn về đây thay vì màn hình trắng (C6).
    errorElement: <RouteErrorBoundary />,
    children: [
      { index: true, element: <HomePage /> },
      { path: 'about', lazy: () => import('./pages/about/AboutPage').then((m) => ({ Component: m.AboutPage })) },
      { path: 'about/years', lazy: () => import('./pages/about/years/YearsPage').then((m) => ({ Component: m.YearsPage })) },
      { path: 'news', lazy: () => import('./pages/news/list/NewsListPage').then((m) => ({ Component: m.NewsListPage })) },
      { path: 'news/:slug', lazy: () => import('./pages/news/detail/NewsDetailPage').then((m) => ({ Component: m.NewsDetailPage })) },
      // Hai địa chỉ tra cứu cũ đã nằm trong email gửi trước đây. Route tĩnh khai báo trước route động (Sitemap §15.1).
      { path: 'events/registration-lookup', element: <Navigate to="/lookup" replace /> },
      { path: 'events/:slug/register', lazy: () => import('./pages/events/register/EventRegisterPage').then((m) => ({ Component: m.EventRegisterPage })) },
      { path: 'events', lazy: () => import('./pages/events/list/EventsListPage').then((m) => ({ Component: m.EventsListPage })) },
      { path: 'events/:slug', lazy: () => import('./pages/events/detail/EventDetailPage').then((m) => ({ Component: m.EventDetailPage })) },
      { path: 'contests', lazy: () => import('./pages/contests/ContestPage').then((m) => ({ Component: m.ContestPage })) },
      { path: 'contests/:slug', lazy: () => import('./pages/contests/ContestPage').then((m) => ({ Component: m.ContestPage })) },
      { path: 'projects', lazy: () => import('./pages/projects/list/ProjectListPage').then((m) => ({ Component: m.ProjectListPage })) },
      { path: 'projects/:slug', lazy: () => import('./pages/projects/detail/ProjectDetailPage').then((m) => ({ Component: m.ProjectDetailPage })) },
      { path: 'recruitment', lazy: () => import('./pages/recruitment/list/RecruitmentListPage').then((m) => ({ Component: m.RecruitmentListPage })) },
      { path: 'recruitment/application-lookup', element: <Navigate to="/lookup" replace /> },
      { path: 'recruitment/remind', lazy: () => import('./pages/recruitment/remind/RemindPage').then((m) => ({ Component: m.RemindPage })) },
      { path: 'recruitment/:slug', lazy: () => import('./pages/recruitment/detail/RecruitmentDetailPage').then((m) => ({ Component: m.RecruitmentDetailPage })) },
      { path: 'recruitment/:slug/apply', lazy: () => import('./pages/recruitment/apply/RecruitmentApplyPage').then((m) => ({ Component: m.RecruitmentApplyPage })) },
      { path: 'privacy', lazy: () => import('./pages/privacy/PrivacyPage').then((m) => ({ Component: m.PrivacyPage })) },
      { path: 'lookup', lazy: () => import('./pages/lookup/LookupPage').then((m) => ({ Component: m.LookupPage })) },
      { path: 'check-in', lazy: () => import('./pages/checkIn/CheckInPage').then((m) => ({ Component: m.CheckInPage })) },
      // Địa chỉ gõ tay trên màn chiếu, và link có sẵn mã: cất mã rồi về /check-in, không để mã lại trên thanh địa chỉ.
      { path: 'vao', lazy: () => import('./pages/checkIn/CheckInRedirect').then((m) => ({ Component: m.CheckInRedirect })) },
      { path: 'check-in/:code', lazy: () => import('./pages/checkIn/CheckInRedirect').then((m) => ({ Component: m.CheckInRedirect })) },
      { path: 'people', lazy: () => import('./pages/people/PeoplePage').then((m) => ({ Component: m.PeoplePage })) },
      { path: 'people/:code', lazy: () => import('./pages/people/PersonPage').then((m) => ({ Component: m.PersonPage })) },
      // Link ngắn trong mã QR của thẻ thành viên.
      { path: 'm/:code', lazy: () => import('./pages/people/ShortLink').then((m) => ({ Component: m.ShortLink })) },
      // Mở từ mã QR trên màn chiếu, trên giấy, hoặc từ vé của khách.
      { path: 'survey', lazy: () => import('./pages/survey/SurveyPage').then((m) => ({ Component: m.SurveyPage })) },
      { path: 'certificates/:code?', lazy: () => import('./pages/certificates/CertificatePage').then((m) => ({ Component: m.CertificatePage })) },
      { path: 'search', lazy: () => import('./pages/search/SearchPage').then((m) => ({ Component: m.SearchPage })) },
      { path: 'login', lazy: () => import('./pages/auth/login/LoginPage').then((m) => ({ Component: m.LoginPage })) },
      { path: 'forgot-password', lazy: () => import('./pages/auth/forgotPassword/ForgotPasswordPage').then((m) => ({ Component: m.ForgotPasswordPage })) },
      { path: 'reset-password', lazy: () => import('./pages/auth/resetPassword/ResetPasswordPage').then((m) => ({ Component: m.ResetPasswordPage })) },
      {
        path: 'account/activate',
        element: (
          <RequireAuth gate="activation">
            <PageTitle title="Đặt mật khẩu" />
            <Outlet />
          </RequireAuth>
        ),
        children: [{ index: true, lazy: () => import('./pages/account/activate/ActivatePage').then((m) => ({ Component: m.ActivatePage })) }],
      },
      // Các trang 2 lớp thuộc B3
      {
        path: 'account/setup-two-factor',
        element: (
          <RequireAuth gate="two-factor">
            <PageTitle title="Xác minh 2 bước" />
            <Outlet />
          </RequireAuth>
        ),
        children: [{ index: true, lazy: () => import('./pages/auth/twoFactor/SetupTwoFactorPage').then((m) => ({ Component: m.SetupTwoFactorPage })) }],
      },
      {
        path: 'account/recovery-codes',
        element: (
          <RequireAuth gate="two-factor">
            <PageTitle title="Mã dự phòng" />
            <Outlet />
          </RequireAuth>
        ),
        children: [{ index: true, lazy: () => import('./pages/auth/twoFactor/RecoveryCodesPage').then((m) => ({ Component: m.RecoveryCodesPage })) }],
      },
      {
        path: 'account/two-factor',
        element: (
          <RequireAuth gate="two-factor">
            <PageTitle title="Nhập mã đăng nhập" />
            <Outlet />
          </RequireAuth>
        ),
        children: [{ index: true, lazy: () => import('./pages/auth/twoFactor/TwoFactorChallengePage').then((m) => ({ Component: m.TwoFactorChallengePage })) }],
      },
      {
        path: 'portal',
        lazy: () =>
          import('./layouts/PortalLayout').then(({ PortalLayout }) => ({
            Component: () => (
              <RequireAuth alumni>
                <PortalLayout />
              </RequireAuth>
            ),
          })),
        children: [
          { index: true, element: <PortalHome /> },
          ...modalRoutes(PORTAL_MENU.flatMap((group) => group.items), '/portal'),
          // Lịch sử hoạt động đã gộp vào Hành trình.
          { path: 'activity-history', element: <Navigate to="/portal/journey" replace /> },
          // Yêu cầu dữ liệu đã gộp vào trang Quyền riêng tư; link cũ còn trong thông báo.
          { path: 'data-requests/*', element: <Navigate to="/portal/privacy#requests" replace /> },
          { path: '*', element: <NotFound compact home="/portal" /> },
        ],
      },
      {
        path: 'admin',
        lazy: () =>
          import('./layouts/AdminLayout').then(({ AdminLayout }) => ({
            Component: () => (
              <RequireAuth roles={ADMIN_ROLES}>
                <AdminLayout />
              </RequireAuth>
            ),
          })),
        children: [
          ...modalRoutes(ADMIN_MENU.flatMap((group) => group.items), '/admin'),
          { path: 'organization/profile', element: <Navigate to="/admin/website/settings" replace /> },
          // Xem thử các khối dùng chung, chỉ có ở bản phát triển.
          ...(import.meta.env.DEV ? [{ path: 'ui', lazy: () => import('./pages/admin/ui/BlocksPage').then((m) => ({ Component: m.BlocksPage })) }] : []),
          { path: '*', element: <NotFound compact home="/admin" /> },
        ],
      },
      { path: '*', element: <NotFound /> },
    ],
  },
]

/** Đường dẫn có route thật (không rơi vào trang 404 `*`). Dùng cho `safeReturnTo` sau đăng nhập. */
export function isAppPath(pathname: string): boolean {
  const matches = matchRoutes(appRoutes, pathname)
  const last = matches?.at(-1)?.route
  return !!last && last.path !== '*'
}

/** Tải sẵn mã của trang sắp mở (rê chuột vào link), để bấm là có ngay. */
export function preloadPage(pathname: string) {
  // Trình duyệt nhớ cả lần tải hỏng, nên đang mất mạng thì đừng tải trước.
  if (!navigator.onLine) return
  for (const { route } of matchRoutes(appRoutes, pathname) ?? []) {
    // Tải hỏng thì thôi: lúc bấm thật, RouteErrorBoundary lo tải lại trang.
    if (typeof route.lazy === 'function') route.lazy().catch(() => {})
  }
}
