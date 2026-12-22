import { matchRoutes, Navigate, Outlet, type RouteObject } from 'react-router-dom'

import { RequireAuth } from './components/RequireAuth'
import { RouteErrorBoundary } from './components/RouteErrorBoundary'
import { AdminLayout } from './layouts/AdminLayout'
import { AdminListShell } from './layouts/AdminListShell'
import { PortalLayout } from './layouts/PortalLayout'
import { RootLayout } from './layouts/RootLayout'
import { ADMIN_ROLES } from './lib/auth'
import { ADMIN_MENU, type MenuGroup, type MenuItem, menuPages, PORTAL_MENU } from './lib/menu'
import { AboutPage } from './pages/about/AboutPage'
import { ActivatePage } from './pages/account/activate/ActivatePage'
import { RecoveryCodesPage } from './pages/auth/twoFactor/RecoveryCodesPage'
import { SetupTwoFactorPage } from './pages/auth/twoFactor/SetupTwoFactorPage'
import { TwoFactorChallengePage } from './pages/auth/twoFactor/TwoFactorChallengePage'
import { AreaPlaceholder } from './pages/area/AreaPlaceholder'
import { EventDetailPage } from './pages/events/detail/EventDetailPage'
import { RegistrationLookupPage } from './pages/events/lookup/RegistrationLookupPage'
import { EventRegisterPage } from './pages/events/register/EventRegisterPage'
import { EventsListPage } from './pages/events/list/EventsListPage'
import { HomePage } from './pages/home/HomePage'
import { NewsDetailPage } from './pages/news/detail/NewsDetailPage'
import { NewsListPage } from './pages/news/list/NewsListPage'
import { NotFound } from './pages/NotFound'
import { PublicMemberPage } from './pages/member/PublicMemberPage'
import { PrivacyPage } from './pages/privacy/PrivacyPage'
import { SearchPage } from './pages/search/SearchPage'
import { ProjectDetailPage } from './pages/projects/detail/ProjectDetailPage'
import { ProjectListPage } from './pages/projects/list/ProjectListPage'
import { RecruitmentDetailPage } from './pages/recruitment/detail/RecruitmentDetailPage'
import { RecruitmentListPage } from './pages/recruitment/list/RecruitmentListPage'
import { RecruitmentApplyPage } from './pages/recruitment/apply/RecruitmentApplyPage'
import { RecruitmentLookupPage } from './pages/recruitment/lookup/RecruitmentLookupPage'

// MỌI route của web khai báo ở đây (A3). `isAppPath` bên dưới đọc thẳng cây này để kiểm `returnTo`,
// nên thêm route mới chỉ cần khai báo một lần. Trang portal/quản trị khai báo trong src/lib/menu.ts
// (menu và route sinh từ cùng một mảng).

/** Route con của /portal hoặc /admin sinh từ menu: mỗi trang tự chặn theo `roles` của nó. */
function areaRoutes(menu: readonly MenuGroup[], root: string): RouteObject[] {
  return menuPages(menu).map(({ page }) => {
    const path = page.to === root ? undefined : page.to.slice(root.length + 1)
    const content: RouteObject = page.page
      ? { index: true, lazy: page.page }
      : { index: true, element: <AreaPlaceholder title={page.label} /> }
    return {
      ...(path ? { path } : {}),
      element: (
        <RequireAuth roles={page.roles} compact>
          <Outlet />
        </RequireAuth>
      ),
      children: [content],
    }
  })
}

/**
 * Route của /admin và /portal: trang con (chi tiết, tạo, sửa) lồng trong trang cha và mở thành modal (AdminListShell); trang con có
 * `view: 'page'` là trang riêng.
 */
function modalRoutes(items: readonly MenuItem[], root: string): RouteObject[] {
  return items.flatMap((item) => {
    const { page: loadPage, children = [] } = item
    const modals = children.filter((child) => child.view !== 'page')
    const pages = modalRoutes(children.filter((child) => child.view === 'page'), root)
    if (!loadPage || modals.length === 0) return [...areaRoutes([{ label: item.label, items: [{ ...item, children: [] }] }], root), ...pages]
    return [
      {
        path: item.to.slice(root.length + 1),
        lazy: async () => {
          const { Component: Page } = await loadPage()
          return {
            Component: () => (
              <RequireAuth roles={item.roles} compact>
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
    element: <RootLayout />,
    // Lỗi render hoặc lỗi tải trang lười ở bất kỳ route con nào cũng dồn về đây thay vì màn hình trắng (C6).
    errorElement: <RouteErrorBoundary />,
    children: [
      { index: true, element: <HomePage /> },
      { path: 'about', element: <AboutPage /> },
      { path: 'news', element: <NewsListPage /> },
      { path: 'news/:slug', element: <NewsDetailPage /> },
      // Route tĩnh khai báo trước route động /events/:slug (Sitemap §15.1).
      { path: 'events/registration-lookup', element: <RegistrationLookupPage /> },
      { path: 'events/:slug/register', element: <EventRegisterPage /> },
      { path: 'events', element: <EventsListPage /> },
      { path: 'events/:slug', element: <EventDetailPage /> },
      { path: 'projects', element: <ProjectListPage /> },
      { path: 'projects/:slug', element: <ProjectDetailPage /> },
      { path: 'recruitment', element: <RecruitmentListPage /> },
      { path: 'recruitment/application-lookup', element: <RecruitmentLookupPage /> },
      { path: 'recruitment/:slug', element: <RecruitmentDetailPage /> },
      { path: 'recruitment/:slug/apply', element: <RecruitmentApplyPage /> },
      { path: 'privacy', element: <PrivacyPage /> },
      { path: 'm/:code', element: <PublicMemberPage /> },
      { path: 'search', element: <SearchPage /> },
      // Trang đăng nhập tải lười để tránh vòng import (LoginPage dùng `isAppPath` của file này).
      { path: 'login', lazy: () => import('./pages/auth/login/LoginPage').then((m) => ({ Component: m.LoginPage })) },
      {
        path: 'account/activate',
        element: (
          <RequireAuth gate="activation">
            <ActivatePage />
          </RequireAuth>
        ),
      },
      // Các trang 2 lớp thuộc B3
      {
        path: 'account/setup-two-factor',
        element: (
          <RequireAuth gate="two-factor">
            <SetupTwoFactorPage />
          </RequireAuth>
        ),
      },
      {
        path: 'account/recovery-codes',
        element: (
          <RequireAuth gate="two-factor">
            <RecoveryCodesPage />
          </RequireAuth>
        ),
      },
      {
        path: 'account/two-factor',
        element: (
          <RequireAuth gate="two-factor">
            <TwoFactorChallengePage />
          </RequireAuth>
        ),
      },
      {
        path: 'portal',
        element: (
          <RequireAuth>
            <PortalLayout />
          </RequireAuth>
        ),
        children: [{ index: true, element: <Navigate to="/portal/feed" replace /> }, ...modalRoutes(PORTAL_MENU.flatMap((group) => group.items), '/portal'), { path: '*', element: <NotFound compact home="/portal" /> }],
      },
      {
        path: 'admin',
        element: (
          <RequireAuth roles={ADMIN_ROLES}>
            <AdminLayout />
          </RequireAuth>
        ),
        children: [...modalRoutes(ADMIN_MENU.flatMap((group) => group.items), '/admin'), { path: '*', element: <NotFound compact home="/admin" /> }],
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
