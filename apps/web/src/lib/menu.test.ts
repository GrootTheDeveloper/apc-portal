import { describe, expect, it } from 'vitest'

import { ADMIN_ROLES, hasAnyRole, hasRole, type Me, type RoleGrant, roleTitle } from './auth'
import { ADMIN_MENU, isPortalLinkActive, landingPage, type MenuGroup, menuPages, PORTAL_ACCOUNT, PORTAL_BOTTOM, PORTAL_MENU, PORTAL_TABS, portalAccount, portalTabs, visibleMenu } from './menu'

// Giống /auth/me: luôn có MEMBER kèm ban của người dùng.
const person = (roles: RoleGrant[]): Me => ({
  id: 'u',
  username: 'u',
  fullName: 'Người dùng',
  status: 'ACTIVE',
  departmentId: 'dept-a',
  roles: [{ role: 'MEMBER', departmentId: 'dept-a' }, ...roles],
  mustChangePassword: false,
  twoFactor: null,
})

const member = person([])
const manager = person([{ role: 'DEPARTMENT_MANAGER', departmentId: 'dept-a' }])
const press: Me = { ...manager, canPublishWeb: true }
const board: Me = { ...person([{ role: 'BOARD', departmentId: null }]), canPublishWeb: true }
const tech = person([{ role: 'TECH_ADMIN', departmentId: null }])
const groups = (user: Me | null, menu: readonly MenuGroup[] = ADMIN_MENU) => visibleMenu(menu, user).map((g) => g.label)
const tabs = (user: Me | null) => Object.fromEntries(visibleMenu(ADMIN_MENU, user).map((g) => [g.label, g.items.map((item) => item.label)]))

describe('roles', () => {
  it('gives every signed-in account MEMBER and nobody anything when signed out', () => {
    expect(hasRole(member, 'MEMBER')).toBe(true)
    expect(hasRole(null, 'MEMBER')).toBe(false)
    expect(hasAnyRole(member, ADMIN_ROLES)).toBe(false)
    expect(hasAnyRole(manager, ADMIN_ROLES)).toBe(true)
  })

  it('names the highest role next to the person', () => {
    expect(roleTitle(member)).toBe('Thành viên')
    expect(roleTitle(manager, 'Ban Truyền thông')).toBe('Trưởng ban Truyền thông')
    expect(roleTitle(manager)).toBe('Trưởng ban')
    expect(roleTitle(board)).toBe('Ban Chủ nhiệm')
    expect(roleTitle(tech)).toBe('Giữ quyền kỹ thuật')
  })
})

describe('portal menu (Sitemap mục 7.1)', () => {
  it('shows the main and account groups to every member', () => {
    for (const user of [member, manager, board, tech]) expect(groups(user, PORTAL_MENU)).toEqual(['Portal', 'Tài khoản'])
    expect(visibleMenu(PORTAL_MENU, null)).toEqual([])
  })
})

describe('admin menu by role (Sitemap mục 10)', () => {
  it('hides every admin group from a plain member', () => {
    expect(groups(member)).toEqual([])
    expect(groups(null)).toEqual([])
  })

  it('shows department managers their scoped pages, not BOARD-only ones, and no Email group', () => {
    expect(tabs(manager)).toEqual({
      'Tổng quan': ['Hôm nay', 'Kế hoạch năm', 'Đánh giá'],
      'Thành viên': ['Danh sách', 'Tuyển'],
      'Sự kiện': ['Sự kiện'],
      Website: ['Bài viết', 'Dự án'],
      'Tài liệu': ['Tài liệu'],
    })
    // Không có mục trên menu nhưng vẫn mở được thư của ban mình qua link.
    const email = menuPages(ADMIN_MENU).find(({ page }) => page.to === '/admin/email-deliveries')!.page
    expect(hasAnyRole(manager, email.roles)).toBe(true)
  })

  it('shows the website pages to a manager who may edit the website', () => {
    expect(tabs(press).Website).toEqual(['Website', 'Bài viết', 'Dự án', 'Thiết lập'])
  })

  it('shows TECH_ADMIN only technical pages', () => {
    expect(tabs(tech)).toEqual({ 'Tổng quan': ['Hôm nay'], Email: ['Đã gửi'], 'Tài khoản': ['Tài khoản', 'Phân quyền', 'Nhật ký', 'Hệ thống'] })
  })

  it('shows the board every page that is built', () => {
    expect(groups(board)).toEqual(['Tổng quan', 'Thành viên', 'Sự kiện', 'Website', 'Email', 'Tài liệu', 'Tài khoản'])
    expect(Object.values(tabs(board)).flat()).toEqual(ADMIN_MENU.flatMap((group) => group.items.filter((item) => item.page).map((item) => item.label)))
  })

  it('keeps an entry without a page out of the menu until the page is added', () => {
    const soon: MenuGroup[] = [{ label: 'Tổng quan', items: [{ label: 'Sắp có', to: '/admin/soon', roles: ['BOARD'] }] }]
    expect(visibleMenu(soon, board)).toEqual([])
    expect(visibleMenu([{ ...soon[0]!, items: [{ ...soon[0]!.items[0]!, page: async () => ({ Component: () => null }) }] }], board)).toHaveLength(1)
  })

  it('gives every group and top-level page an icon', () => {
    for (const group of ADMIN_MENU) for (const entry of [group, ...group.items]) expect(entry.icon, entry.label).toBeTruthy()
  })
})

describe('portal links', () => {
  it('point only at pages declared in the portal menu', () => {
    const items = PORTAL_MENU.flatMap((group) => group.items.map((item) => item.to))
    for (const link of [...PORTAL_TABS, ...PORTAL_BOTTOM, ...PORTAL_ACCOUNT]) expect(items).toContain(link.to)
    expect(PORTAL_BOTTOM.map((link) => link.label)).toEqual(['Bảng tin', 'Sự kiện', 'Ban'])
  })

  it('lights up Ban on the club directory, and only one tab at a time', () => {
    const active = (pathname: string) => PORTAL_TABS.filter((tab) => isPortalLinkActive(pathname, tab)).map((tab) => tab.label)
    expect(active('/portal/members/abc')).toEqual(['Ban'])
    expect(active('/portal/events/abc')).toEqual(['Sự kiện'])
    expect(active('/portal/privacy')).toEqual([])
  })

  it('cựu thành viên chỉ thấy và chỉ mở được các trang riêng của mình', () => {
    const alumna = { ...member, alumni: true }
    const own = ['/portal/profile', '/portal/journey', '/portal/privacy', '/portal/account/security']
    expect(portalAccount(alumna).map((link) => link.to)).toEqual(own)
    expect(portalTabs(alumna).map((link) => link.to)).toEqual(own)
    expect(portalTabs(member)).toBe(PORTAL_TABS)
    const open = [...menuPages(PORTAL_MENU), ...menuPages(ADMIN_MENU)].filter(({ page }) => page.alumni).map(({ page }) => page.to)
    expect(open.toSorted()).toEqual([...own, '/portal/alumni', '/portal/certificates/:id', '/portal/journey/summary', '/portal/me', '/portal/profile/achievements', '/portal/profile/edit'].toSorted())
  })

  it('cựu thành viên đăng nhập xong không rơi vào trang bị chặn', () => {
    const alumna = { ...member, alumni: true }
    for (const blocked of ['/portal', '/portal/feed?post=1', '/portal/events/abc', '/portal/certificates', '/admin/members']) expect(landingPage(alumna, blocked)).toBe('/portal/alumni')
    for (const open of ['/portal/journey?tab=certificates', '/portal/certificates/abc', '/portal/privacy#requests', '/news?page=2', '/check-in']) expect(landingPage(alumna, open)).toBe(open)
    expect(landingPage(member, '/portal/events/abc')).toBe('/portal/events/abc')
  })
})

describe('menu as the single source of pages', () => {
  it('lists every page with its group, including children', () => {
    const extra: MenuGroup[] = [
      {
        label: 'Sự kiện',
        items: [
          {
            label: 'Sự kiện',
            to: '/admin/events',
            roles: ['BOARD'],
            children: [{ label: 'Chi tiết sự kiện', to: '/admin/events/:id', roles: ['BOARD'] }],
          },
        ],
      },
    ]
    expect(menuPages(extra).map(({ page, parent }) => [page.to, parent?.to ?? null])).toEqual([
      ['/admin/events', null],
      ['/admin/events/:id', '/admin/events'],
    ])
  })

  it('has no duplicate paths', () => {
    const all = [...menuPages(PORTAL_MENU), ...menuPages(ADMIN_MENU)].map(({ page }) => page.to)
    expect(new Set(all).size).toBe(all.length)
  })
})
