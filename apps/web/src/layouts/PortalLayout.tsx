import type { CSSProperties } from 'react'
import { Link, Outlet, useLocation } from 'react-router-dom'

import { AreaSwitch } from '../components/AreaSwitch'
import { Icon } from '../components/Icon'
import { PersonAvatar } from '../components/PersonAvatar'
import { PortalBack } from '../components/PortalBack'
import { useAuth } from '../hooks/useAuth'
import { portalHome } from '../lib/auth'
import { isPortalLinkActive, isUnder, PORTAL_BOTTOM, portalTabs, PROFILE_EDIT } from '../lib/menu'
import { AccountMenu } from './AccountMenu'
import { MyProfileContext, MyProfileReloadContext, useMyProfileApi } from './myProfile'
import { NoticeBell } from './NoticeBell'
import { NoticesContext, useLoadNotices } from './notices'

/**
 * Khung các trang /portal/* (Sitemap mục 7). Máy tính: logo, năm mục, nút chuyển khu, chuông, menu dưới tên. Điện thoại
 * (dưới 1024px): logo, chuông, ảnh ở trên và thanh dưới năm mục, mục đầu về trang chủ như thanh dưới của trang khách; các trang riêng của mình gom vào trang Tôi. Nội dung rộng
 * tối đa 1520px. Cựu thành viên chỉ có các trang riêng của mình: không chuông, không thanh dưới. Các mục sửa ở src/lib/menu.ts. Quy tắc bố cục: DESIGN.md.
 */
export function PortalLayout() {
  const { user } = useAuth()
  const { pathname } = useLocation()
  const { data: profile, reload } = useMyProfileApi()
  const alumni = user?.alumni === true
  const notices = useLoadNotices(!alumni)
  const onMe = pathname === '/portal/me' || pathname === '/portal/alumni'
  // Đang điền form dài: điện thoại nhường cả màn cho form, trang tự có nút quay lại và nút lưu dính đáy.
  const focused = pathname === PROFILE_EDIT
  // Trang riêng của mình: không thuộc ba mục đầu của thanh dưới, cũng không phải thông báo (vào từ chuông).
  const mine = !PORTAL_BOTTOM.some((link) => isPortalLinkActive(pathname, link)) && !['/portal/notifications', '/portal/announcements'].some((to) => isUnder(pathname, to))
  // Các trang con này tự có đường quay lại trang cha của mình.
  const ownBack = ['/portal/profile/achievements', '/portal/projects', '/portal/journey/summary', '/portal/certificates', '/portal/account/roles'].some((to) => isUnder(pathname, to))
  // Trang gốc của thanh dưới không có đường quay lại, nên tên trang đứng cạnh logo.
  const here = onMe ? 'Tôi' : PORTAL_BOTTOM.find((tab) => tab.to === pathname || tab.also === pathname)?.label
  const bottomClass = (active: boolean) =>
    `grid min-h-[58px] place-items-center content-center gap-0.5 whitespace-nowrap text-[12.5px] font-bold min-[360px]:text-[13.5px] ${active ? 'text-apc-blue' : 'text-ink'}`

  return (
    <MyProfileContext.Provider value={profile}>
    <NoticesContext.Provider value={notices}>
      <div className="admin-area portal-area min-h-screen bg-paper max-sm:[--portal-header:3.75rem]" style={focused || alumni ? ({ '--tabbar': '0px' } as CSSProperties) : undefined}>
        <a href="#area-content" className="sr-only focus:not-sr-only focus:fixed focus:left-2 focus:top-2 focus:z-50 focus:bg-paper focus:p-3">
          Tới nội dung
        </a>
        <header className={`sticky top-0 z-20 bg-paper max-sm:h-[var(--portal-header)] ${focused ? 'max-lg:hidden' : ''}`}>
          <div className="mx-auto flex max-w-[1520px] items-center gap-3 px-4 py-2 lg:box-content lg:px-8 lg:pb-3 lg:pt-5 2xl:px-10">
            {/* PortalBack đặt đường quay lại của trang con vào đây trên điện thoại, logo nhường chỗ. */}
            <div id="portal-back" className="flex min-w-0 empty:hidden" />
            <Link to={portalHome(user)} className="portal-logo flex min-h-11 min-w-11 shrink-0 items-center lg:-mr-2.5" aria-label={alumni ? 'Về trang của bạn' : 'Về Bảng tin'}>
              <span className="mark-stack block w-7 lg:w-8">
                {['red', 'gold', 'blue'].map((color) => (
                  <img key={color} src={`/assets/home/mark/mark-${color}.png`} alt="" />
                ))}
              </span>
            </Link>
            {here && <b aria-hidden className="portal-here min-w-0 truncate font-display text-[21px] font-bold lg:hidden">{here}</b>}
            <nav aria-label="Menu thành viên" className="flex min-w-0 gap-1 overflow-x-auto max-lg:hidden">
              {portalTabs(user).map((tab) => {
                const active = isPortalLinkActive(pathname, tab)
                return (
                  <Link
                    key={tab.to}
                    to={tab.to}
                    aria-current={active ? 'page' : undefined}
                    className={`inline-flex min-h-11 items-center whitespace-nowrap rounded-lg px-3.5 text-[16px] font-bold transition-colors ${
                      active ? 'bg-apc-blue text-paper focus-visible:outline-offset-[-6px] focus-visible:outline-paper' : 'text-apc-blue hover:bg-soft focus-visible:outline-offset-[-3px]'
                    }`}
                  >
                    {tab.label}
                  </Link>
                )
              })}
            </nav>
            <div className="ml-auto flex shrink-0 items-center gap-2.5">
              <AreaSwitch current="me" className="max-lg:hidden" />
              {!alumni && <NoticeBell />}
              <Link to="/portal/me" aria-label="Trang của tôi" className="grid h-11 w-11 place-items-center lg:hidden">
                <PersonAvatar key={profile?.avatarUrl} name={user?.fullName ?? '?'} src={profile?.avatarUrl} size={40} />
              </Link>
              <AccountMenu profile={profile} className="max-lg:hidden" />
            </div>
          </div>
        </header>
        <div id="area-content" tabIndex={-1} className="mx-auto max-w-[1520px] px-4 pb-24 pt-1.5 outline-none lg:box-content lg:px-8 lg:pb-10 2xl:px-10">
          {mine && !onMe && !focused && !ownBack && (
            <PortalBack to="/portal/me" className="lg:hidden">Tôi</PortalBack>
          )}
          <MyProfileReloadContext.Provider value={reload}>
            <Outlet />
          </MyProfileReloadContext.Provider>
        </div>
        <nav
          aria-label="Menu dưới"
          className={`fixed inset-x-0 bottom-0 z-20 grid grid-cols-5 border-t border-[var(--line)] bg-paper pb-[env(safe-area-inset-bottom)] lg:hidden ${focused || alumni ? 'max-lg:hidden' : ''}`}
        >
          <Link to="/" className={bottomClass(false)}>
            <Icon name="home" className="text-[23px]" />
            Trang chủ
          </Link>
          {PORTAL_BOTTOM.map((tab) => {
            const active = isPortalLinkActive(pathname, tab)
            return (
              <Link key={tab.to} to={tab.to} aria-current={active ? 'page' : undefined} className={bottomClass(active)}>
                <Icon name={tab.icon} className="text-[23px]" />
                {tab.label}
              </Link>
            )
          })}
          <Link to="/portal/me" aria-current={mine ? 'page' : undefined} className={bottomClass(mine)}>
            <Icon name="person" className="text-[23px]" />
            Tôi
          </Link>
        </nav>
      </div>
    </NoticesContext.Provider>
    </MyProfileContext.Provider>
  )
}
