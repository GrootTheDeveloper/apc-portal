import type { ComponentType } from 'react'

import { hasAnyRole, type Me, type Role } from './auth'

// Menu portal và quản trị — MỘT chỗ khai báo cho cả menu lẫn route (A3).
// Thêm trang: thêm một phần tử vào nhóm phù hợp. Router (src/routes.tsx) tự tạo route, tự chặn theo `roles`,
// và `returnTo` sau đăng nhập tự chấp nhận đường dẫn đó. Chưa có `page` thì route hiện trang "đang xây dựng".
//
//   { label: 'Sự kiện', to: '/admin/events', roles: MANAGER_OR_BOARD,
//     page: () => import('../pages/admin/events/list/AdminEventListPage').then((m) => ({ Component: m.AdminEventListPage })) }
//
// Trang con không nằm trong menu (chi tiết, tạo mới, sửa) khai báo ở `children` của mục cha, cùng quy tắc.
// Route theo docs/04-sitemap.md mục 7 (thành viên), 8 (quản trị); vai trò theo mục 7.1 và 10.
// Nhóm Hệ thống (/admin/system/*) và Retention (/admin/data-retention) không thuộc bản phát hành đầu (PRD §13.1).

export type PageLoader = () => Promise<{ Component: ComponentType }>

export type MenuPage = {
  label: string
  /** đường dẫn đầy đủ, ví dụ `/admin/events/:id` */
  to: string
  /** ai được mở; người khác thấy trang 403 */
  roles: readonly Role[]
  page?: PageLoader
}

export type MenuItem = MenuPage & {
  /**
   * Trang con không hiện trên menu, kế thừa nhóm của mục cha. Ở quản trị, trang con mở thành modal trên trang cha;
   * `view: 'page'` là hồ sơ nhiều mục (thành viên, sự kiện, đợt tuyển) nên mở thành trang riêng.
   */
  children?: readonly MenuItem[]
  view?: 'page'
  /** modal hẹp cho màn ít thông tin, ví dụ tài khoản */
  narrow?: boolean
  /** nhãn trên hàng tab của trang hồ sơ, ví dụ Thông tin · Đăng ký · Điểm danh */
  tab?: string
  /** số đếm cạnh nhãn tab, lấy từ một trường của API hồ sơ */
  count?: { from: string; pick: (record: Record<string, unknown>) => number }
}

export type MenuGroup = { label: string; items: readonly MenuItem[] }

const MEMBER = ['MEMBER'] as const
const ADMIN_AREA = ['DEPARTMENT_MANAGER', 'BOARD', 'TECH_ADMIN'] as const
const MANAGER_OR_BOARD = ['DEPARTMENT_MANAGER', 'BOARD'] as const
const BOARD_OR_TECH = ['BOARD', 'TECH_ADMIN'] as const
const BOARD = ['BOARD'] as const

// Tài khoản và vai trò mở được từ ba nơi: danh sách tài khoản, danh sách thành viên, hồ sơ thành viên.
const ACCOUNT_PAGE: PageLoader = () => import('../pages/admin/accounts/detail/AccountDetailPage').then((m) => ({ Component: m.AccountDetailPage }))
const ACCOUNT_ROLES_PAGE: PageLoader = () => import('../pages/admin/accounts/roles/AccountRolesPage').then((m) => ({ Component: m.AccountRolesPage }))

// Sitemap mục 7.1: điều hướng chính + menu tài khoản.
export const PORTAL_MENU: readonly MenuGroup[] = [
  {
    label: 'Portal',
    items: [
      {
        label: 'Bảng tin',
        to: '/portal/feed',
        roles: MEMBER,
        page: () => import('../pages/portal/feed/PortalFeedPage').then((m) => ({ Component: m.PortalFeedPage })),
      },
      {
        label: 'Thông báo',
        to: '/portal/announcements',
        roles: MEMBER,
        page: () =>
          import('../pages/portal/announcements/list/PortalAnnouncementsListPage').then((m) => ({
            Component: m.PortalAnnouncementsListPage,
          })),
        children: [
          {
            label: 'Chi tiết thông báo',
            to: '/portal/announcements/:id',
            roles: MEMBER,
            page: () =>
              import('../pages/portal/announcements/detail/PortalAnnouncementDetailPage').then((m) => ({
                Component: m.PortalAnnouncementDetailPage,
              })),
          },
        ],
      },
      {
        label: 'Sự kiện',
        to: '/portal/events',
        roles: MEMBER,
        page: () => import('../pages/portal/events/list/PortalEventsListPage').then((m) => ({ Component: m.PortalEventsListPage })),
        children: [
          {
            label: 'Chi tiết sự kiện',
            to: '/portal/events/:id',
            roles: MEMBER,
            page: () =>
              import('../pages/portal/events/detail/PortalEventDetailPage').then((m) => ({ Component: m.PortalEventDetailPage })),
          },
        ],
      },
      {
        label: 'Tài liệu',
        to: '/portal/documents',
        roles: MEMBER,
        page: () => import('../pages/portal/documents/PortalDocumentsListPage').then((m) => ({ Component: m.PortalDocumentsListPage })),
        children: [
          {
            label: 'Chi tiết tài liệu',
            to: '/portal/documents/:id',
            roles: MEMBER,
            page: () => import('../pages/portal/documents/detail/PortalDocumentDetailPage').then((m) => ({ Component: m.PortalDocumentDetailPage })),
          },
        ],
      },
      {
        label: 'Thành viên',
        to: '/portal/members',
        roles: MEMBER,
        page: () =>
          import('../pages/portal/members/list/MemberDirectoryListPage').then((m) => ({
            Component: m.MemberDirectoryListPage,
          })),
        children: [
          {
            label: 'Hồ sơ thành viên',
            to: '/portal/members/:id',
            roles: MEMBER,
            page: () =>
              import('../pages/portal/members/detail/MemberDirectoryDetailPage').then((m) => ({
                Component: m.MemberDirectoryDetailPage,
              })),
          },
        ],
      },
    ],
  },
  {
    label: 'Tài khoản',
    items: [
      {
        label: 'Hồ sơ của tôi',
        to: '/portal/profile',
        roles: MEMBER,
        page: () =>
          import('../pages/portal/profile/ProfilePage').then((m) => ({ Component: m.ProfilePage })),
      },
      {
        label: 'Hành trình',
        to: '/portal/journey',
        roles: MEMBER,
        page: () => import('../pages/portal/journey/JourneyPage').then((m) => ({ Component: m.JourneyPage })),
      },
      {
        label: 'Lịch sử hoạt động',
        to: '/portal/activity-history',
        roles: MEMBER,
        page: () =>
          import('../pages/portal/activity/ActivityHistoryPage').then((m) => ({ Component: m.ActivityHistoryPage })),
      },
      {
        label: 'Ban của tôi',
        to: '/portal/department',
        roles: MEMBER,
        page: () => import('../pages/portal/department/DepartmentPage').then((m) => ({ Component: m.DepartmentPage })),
      },
      { label: 'Thẻ của tôi', to: '/portal/card', roles: MEMBER, page: () => import('../pages/portal/card/PortalCardPage').then((m) => ({ Component: m.PortalCardPage })) },
      { label: 'Quyền riêng tư', to: '/portal/privacy', roles: MEMBER, page: () => import('../pages/portal/privacy/PortalPrivacyPage').then((m) => ({ Component: m.PortalPrivacyPage })) },
      {
        label: 'Dữ liệu cá nhân',
        to: '/portal/data-requests',
        roles: MEMBER,
        page: () => import('../pages/portal/data-requests/PortalDataRequestPages').then((m) => ({ Component: m.PortalDataRequestListPage })),
        children: [
          { label: 'Gửi yêu cầu', to: '/portal/data-requests/new', roles: MEMBER, page: () => import('../pages/portal/data-requests/PortalDataRequestPages').then((m) => ({ Component: m.PortalDataRequestNewPage })) },
          { label: 'Chi tiết yêu cầu', to: '/portal/data-requests/:id', roles: MEMBER, page: () => import('../pages/portal/data-requests/PortalDataRequestPages').then((m) => ({ Component: m.PortalDataRequestDetailPage })) },
        ],
      },
      {
        label: 'Vai trò và phạm vi của tôi',
        to: '/portal/account/roles',
        roles: MEMBER,
        page: () =>
          import('../pages/portal/roles/MyRolesPage').then((m) => ({ Component: m.MyRolesPage })),
      },
      {
        label: 'Bảo mật tài khoản',
        to: '/portal/account/security',
        roles: MEMBER,
        page: () =>
          import('../pages/portal/account/security/SecurityPage').then((m) => ({ Component: m.SecurityPage })),
      },
    ],
  },
]

// Sitemap mục 10: một nhóm chỉ hiện khi người dùng thấy ít nhất một mục con.
export const ADMIN_MENU: readonly MenuGroup[] = [
  {
    label: 'Tổng quan quản trị',
    items: [
      {
        label: 'Tổng quan quản trị',
        to: '/admin',
        roles: ADMIN_AREA,
        page: () => import('../pages/admin/home/AdminHomePage').then((m) => ({ Component: m.AdminHomePage })),
      },
    ],
  },
  {
    label: 'Tuyển thành viên',
    items: [
      {
        label: 'Đợt tuyển',
        to: '/admin/recruitment',
        roles: MANAGER_OR_BOARD,
        page: () => import('../pages/admin/recruitment/AdminRecruitmentListPage').then((m) => ({ Component: m.AdminRecruitmentListPage })),
        children: [
          {
            label: 'Tạo đợt tuyển',
            to: '/admin/recruitment/new',
            roles: BOARD,
            page: () => import('../pages/admin/recruitment/AdminRecruitmentNewPage').then((m) => ({ Component: m.AdminRecruitmentNewPage })),
          },
          {
            label: 'Chi tiết đợt tuyển',
            to: '/admin/recruitment/:id',
            roles: MANAGER_OR_BOARD,
            page: () => import('../pages/admin/recruitment/AdminRecruitmentDetailPage').then((m) => ({ Component: m.AdminRecruitmentDetailPage })),
            view: 'page',
            tab: 'Thông tin',
            children: [
              {
                label: 'Sửa đợt tuyển',
                to: '/admin/recruitment/:id/edit',
                roles: BOARD,
                page: () => import('../pages/admin/recruitment/AdminRecruitmentEditPage').then((m) => ({ Component: m.AdminRecruitmentEditPage })),
              },
              {
                label: 'Xem trước đợt tuyển',
                to: '/admin/recruitment/:id/preview',
                roles: MANAGER_OR_BOARD,
                page: () => import('../pages/admin/recruitment/AdminRecruitmentPreviewPage').then((m) => ({ Component: m.AdminRecruitmentPreviewPage })),
              },
            ],
          },
          {
            label: 'Danh sách hồ sơ ứng tuyển',
            to: '/admin/recruitment/:id/applications',
            roles: MANAGER_OR_BOARD,
            page: () =>
              import('../pages/admin/recruitment/applications/AdminApplicationListPage').then((m) => ({
                Component: m.AdminApplicationListPage,
              })),
            view: 'page',
            tab: 'Hồ sơ ứng tuyển',
            count: { from: '/admin/recruitment/:id', pick: (round) => Number((round._count as { applications?: number } | undefined)?.applications ?? 0) },
            children: [
              {
                label: 'Chi tiết hồ sơ ứng tuyển',
                to: '/admin/recruitment/:id/applications/:applicationId',
                roles: MANAGER_OR_BOARD,
                page: () =>
                  import('../pages/admin/recruitment/applications/AdminApplicationDetailPage').then((m) => ({
                    Component: m.AdminApplicationDetailPage,
                  })),
              },
            ],
          },
        ],
      },
    ],
  },
  {
    label: 'Thành viên',
    items: [
      {
        label: 'Danh sách thành viên',
        to: '/admin/members',
        roles: MANAGER_OR_BOARD,
        page: () =>
          import('../pages/admin/members/list/AdminMemberListPage').then((m) => ({ Component: m.AdminMemberListPage })),
        children: [
          {
            label: 'Chi tiết thành viên',
            to: '/admin/members/:id',
            roles: MANAGER_OR_BOARD,
            page: () =>
              import('../pages/admin/members/detail/AdminMemberDetailPage').then((m) => ({
                Component: m.AdminMemberDetailPage,
              })),
            view: 'page',
            // Mở từ hồ sơ thì hiện trên hồ sơ, mở từ danh sách thì hiện trên danh sách (hai mục dưới).
            children: [
              {
                label: 'Tài khoản',
                to: '/admin/members/:id/account',
                roles: BOARD,
                narrow: true,
                page: ACCOUNT_PAGE,
              },
              {
                label: 'Vai trò và phạm vi',
                to: '/admin/members/:id/account/roles',
                roles: BOARD,
                narrow: true,
                page: ACCOUNT_ROLES_PAGE,
              },
            ],
          },
          {
            label: 'Tài khoản',
            to: '/admin/members/account/:id',
            roles: BOARD,
            narrow: true,
            page: ACCOUNT_PAGE,
          },
          {
            label: 'Vai trò và phạm vi',
            to: '/admin/members/account/:id/roles',
            roles: BOARD,
            narrow: true,
            page: ACCOUNT_ROLES_PAGE,
          },
          {
            label: 'Nhập thành viên từ CSV',
            to: '/admin/members/import',
            roles: BOARD,
            page: () => import('../pages/admin/members/import/AdminMemberImportPage').then((m) => ({ Component: m.AdminMemberImportPage })),
          },
        ],
      },
    ],
  },
  {
    label: 'Tài khoản',
    items: [
      {
        label: 'Tài khoản',
        to: '/admin/accounts',
        roles: BOARD_OR_TECH,
        page: () => import('../pages/admin/accounts/list/AccountListPage').then((m) => ({ Component: m.AccountListPage })),
        children: [
          {
            label: 'Chi tiết tài khoản',
            to: '/admin/accounts/:id',
            roles: BOARD_OR_TECH,
            narrow: true,
            page: ACCOUNT_PAGE,
          },
          {
            label: 'Vai trò và phạm vi',
            to: '/admin/accounts/:id/roles',
            roles: BOARD_OR_TECH,
            narrow: true,
            page: ACCOUNT_ROLES_PAGE,
          },
        ],
      },
    ],
  },
  {
    label: 'Phân quyền',
    items: [
      {
        label: 'Phân quyền',
        to: '/admin/access-control',
        roles: BOARD_OR_TECH,
        page: () => import('../pages/admin/access-control/AccessControlPage').then((m) => ({ Component: m.AccessControlPage })),
      },
    ],
  },
  {
    label: 'Sự kiện',
    items: [
      {
        label: 'Sự kiện',
        to: '/admin/events',
        roles: MANAGER_OR_BOARD,
        page: () =>
          import('../pages/admin/events/AdminEventListPage').then((m) => ({ Component: m.AdminEventListPage })),
        children: [
          {
            label: 'Tạo sự kiện',
            to: '/admin/events/new',
            roles: MANAGER_OR_BOARD,
            page: () =>
              import('../pages/admin/events/AdminEventNewPage').then((m) => ({ Component: m.AdminEventNewPage })),
          },
          {
            label: 'Chi tiết sự kiện',
            to: '/admin/events/:id',
            roles: MANAGER_OR_BOARD,
            page: () =>
              import('../pages/admin/events/AdminEventDetailPage').then((m) => ({ Component: m.AdminEventDetailPage })),
            view: 'page',
            tab: 'Thông tin',
            children: [
              {
                label: 'Xem trước sự kiện',
                to: '/admin/events/:id/preview',
                roles: MANAGER_OR_BOARD,
                page: () =>
                  import('../pages/admin/events/AdminEventPreviewPage').then((m) => ({ Component: m.AdminEventPreviewPage })),
              },
            ],
          },
          {
            label: 'Danh sách đăng ký',
            to: '/admin/events/:id/registrations',
            roles: MANAGER_OR_BOARD,
            page: () =>
              import('../pages/admin/events/registrations/AdminEventRegistrationsPage').then((m) => ({
                Component: m.AdminEventRegistrationsPage,
              })),
            view: 'page',
            tab: 'Đăng ký',
            count: { from: '/admin/events/:id', pick: (event) => Number(event.registeredCount) },
          },
          {
            label: 'Điểm danh',
            to: '/admin/events/:id/attendance',
            roles: MANAGER_OR_BOARD,
            page: () =>
              import('../pages/admin/events/attendance/AdminEventAttendancePage').then((m) => ({
                Component: m.AdminEventAttendancePage,
              })),
            view: 'page',
            tab: 'Điểm danh',
          },
        ],
      },
    ],
  },
  {
    label: 'Bài viết và thông báo',
    items: [
      {
        label: 'Bài viết và thông báo',
        to: '/admin/content/posts',
        roles: MANAGER_OR_BOARD,
        page: () => import('../pages/admin/content/AdminPostListPage').then((m) => ({ Component: m.AdminPostListPage })),
        children: [
          {
            label: 'Viết bài mới',
            to: '/admin/content/posts/new',
            roles: MANAGER_OR_BOARD,
            page: () => import('../pages/admin/content/AdminPostCreatePage').then((m) => ({ Component: m.AdminPostCreatePage })),
          },
          {
            label: 'Sửa bài viết',
            to: '/admin/content/posts/:id',
            roles: MANAGER_OR_BOARD,
            page: () => import('../pages/admin/content/AdminPostEditPage').then((m) => ({ Component: m.AdminPostEditPage })),
          },
          {
            label: 'Xem trước bài viết',
            to: '/admin/content/posts/:id/preview',
            roles: MANAGER_OR_BOARD,
            page: () => import('../pages/admin/content/AdminPostPreviewPage').then((m) => ({ Component: m.AdminPostPreviewPage })),
          },
        ],
      },
    ],
  },
  {
    label: 'Dự án và sản phẩm',
    items: [
      {
        label: 'Dự án và sản phẩm',
        to: '/admin/content/projects',
        roles: MANAGER_OR_BOARD,
        page: () => import('../pages/admin/content/AdminProjectListPage').then((m) => ({ Component: m.AdminProjectListPage })),
        children: [
          { label: 'Thêm dự án', to: '/admin/content/projects/new', roles: MANAGER_OR_BOARD, page: () => import('../pages/admin/content/AdminProjectCreatePage').then((m) => ({ Component: m.AdminProjectCreatePage })) },
          { label: 'Sửa dự án', to: '/admin/content/projects/:id', roles: MANAGER_OR_BOARD, page: () => import('../pages/admin/content/AdminProjectEditPage').then((m) => ({ Component: m.AdminProjectEditPage })) },
          { label: 'Xem trước', to: '/admin/content/projects/:id/preview', roles: MANAGER_OR_BOARD, page: () => import('../pages/admin/content/AdminProjectPreviewPage').then((m) => ({ Component: m.AdminProjectPreviewPage })) },
        ],
      },
    ],
  },
  {
    label: 'Tài liệu',
    items: [{
      label: 'Tài liệu',
      to: '/admin/documents',
      roles: MANAGER_OR_BOARD,
      page: () => import('../pages/admin/documents/list/AdminDocumentsListPage').then((m) => ({ Component: m.AdminDocumentsListPage })),
      children: [
        {
          label: 'Tải tài liệu lên',
          to: '/admin/documents/upload',
          roles: MANAGER_OR_BOARD,
          page: () => import('../pages/admin/documents/upload/AdminDocumentUploadPage').then((m) => ({ Component: m.AdminDocumentUploadPage })),
        },
        {
          label: 'Chi tiết tài liệu',
          to: '/admin/documents/:id',
          roles: MANAGER_OR_BOARD,
          page: () => import('../pages/admin/documents/detail/AdminDocumentDetailPage').then((m) => ({ Component: m.AdminDocumentDetailPage })),
        },
        {
          label: 'Các phiên bản tài liệu',
          to: '/admin/documents/:id/versions',
          roles: MANAGER_OR_BOARD,
          page: () => import('../pages/admin/documents/versions/AdminDocumentVersionsPage').then((m) => ({ Component: m.AdminDocumentVersionsPage })),
        },
      ],
    }],
  },
  {
    label: 'Tổ chức',
    items: [
      {
        label: 'Thông tin APC',
        to: '/admin/organization/profile',
        roles: BOARD,
        page: () =>
          import('../pages/admin/organization/profile/AdminOrganizationProfilePage').then((m) => ({
            Component: m.AdminOrganizationProfilePage,
          })),
      },
      {
        label: 'Ban chuyên môn',
        to: '/admin/organization/departments',
        roles: BOARD,
        page: () =>
          import('../pages/admin/organization/departments/AdminDepartmentsListPage').then((m) => ({
            Component: m.AdminDepartmentsListPage,
          })),
        children: [
          {
            label: 'Tạo Ban chuyên môn',
            to: '/admin/organization/departments/new',
            roles: BOARD,
            page: () =>
              import('../pages/admin/organization/departments/AdminDepartmentEditPage').then((m) => ({
                Component: m.AdminDepartmentEditPage,
              })),
          },
          {
            label: 'Chỉnh sửa Ban chuyên môn',
            to: '/admin/organization/departments/:id',
            roles: BOARD,
            page: () =>
              import('../pages/admin/organization/departments/AdminDepartmentEditPage').then((m) => ({
                Component: m.AdminDepartmentEditPage,
              })),
          },
        ],
      },
      {
        label: 'Nội dung nổi bật',
        to: '/admin/organization/featured-content',
        roles: BOARD,
        page: () =>
          import('../pages/admin/organization/featured/AdminFeaturedContentPage').then((m) => ({
            Component: m.AdminFeaturedContentPage,
          })),
      },
    ],
  },
  {
    label: 'Email giao dịch',
    items: [
      {
        label: 'Email giao dịch',
        to: '/admin/email-deliveries',
        roles: ADMIN_AREA,
        page: () =>
          import('../pages/admin/email-deliveries/AdminEmailDeliveriesListPage').then((m) => ({
            Component: m.AdminEmailDeliveriesListPage,
          })),
        children: [
          {
            label: 'Chi tiết email',
            to: '/admin/email-deliveries/:id',
            roles: ADMIN_AREA,
            page: () =>
              import('../pages/admin/email-deliveries/AdminEmailDeliveryDetailPage').then((m) => ({
                Component: m.AdminEmailDeliveryDetailPage,
              })),
          },
        ],
      },
    ],
  },
  {
    label: 'Dữ liệu cá nhân',
    items: [
      {
        label: 'Dữ liệu cá nhân',
        to: '/admin/data-requests',
        roles: BOARD,
        page: () => import('../pages/admin/data-requests/AdminDataRequestPages').then((m) => ({ Component: m.AdminDataRequestListPage })),
        children: [
          { label: 'Xử lý yêu cầu', to: '/admin/data-requests/:id', roles: BOARD, page: () => import('../pages/admin/data-requests/AdminDataRequestPages').then((m) => ({ Component: m.AdminDataRequestDetailPage })) },
        ],
      },
    ],
  },
  {
    label: 'Audit log',
    items: [
      {
        label: 'Audit log',
        to: '/admin/audit-logs',
        roles: BOARD_OR_TECH,
        page: () => import('../pages/admin/audit-logs/AuditLogsListPage').then((m) => ({ Component: m.AuditLogsListPage })),
        children: [
          {
            label: 'Chi tiết audit log',
            to: '/admin/audit-logs/:id',
            roles: BOARD_OR_TECH,
            page: () => import('../pages/admin/audit-logs/AuditLogDetailPage').then((m) => ({ Component: m.AuditLogDetailPage })),
          },
        ],
      },
    ],
  },
]

export type RailSection = { label: string; icon: string; paths: readonly string[] }

/** Thanh icon dọc của khung quản trị: gom các mục của `ADMIN_MENU` (theo đường dẫn) thành từng phân hệ, đúng thứ tự tab. */
export const ADMIN_RAIL: readonly RailSection[] = [
  { label: 'Tổng quan', icon: 'space_dashboard', paths: ['/admin'] },
  { label: 'Thành viên', icon: 'groups', paths: ['/admin/members', '/admin/recruitment', '/admin/data-requests'] },
  { label: 'Sự kiện', icon: 'event', paths: ['/admin/events'] },
  { label: 'Nội dung', icon: 'article', paths: ['/admin/content/posts', '/admin/content/projects', '/admin/documents'] },
  { label: 'Tài khoản', icon: 'manage_accounts', paths: ['/admin/accounts', '/admin/access-control'] },
  { label: 'Tổ chức', icon: 'apartment', paths: ['/admin/organization/profile', '/admin/organization/departments', '/admin/organization/featured-content'] },
  { label: 'Hệ thống', icon: 'monitoring', paths: ['/admin/email-deliveries', '/admin/audit-logs'] },
]

/** Hàng tab của khung portal. Trang không nằm đây thì vào từ menu cá nhân (`PORTAL_ACCOUNT`). */
export const PORTAL_TABS: readonly { label: string; to: string }[] = [
  { label: 'Bảng tin', to: '/portal/feed' },
  { label: 'Sự kiện', to: '/portal/events' },
  { label: 'Hành trình', to: '/portal/journey' },
  { label: 'Ban của tôi', to: '/portal/department' },
  { label: 'Thành viên', to: '/portal/members' },
  { label: 'Thẻ của tôi', to: '/portal/card' },
]

/** Thanh dưới trên điện thoại. */
export const PORTAL_BOTTOM: readonly { label: string; to: string }[] = [
  { label: 'Bảng tin', to: '/portal/feed' },
  { label: 'Sự kiện', to: '/portal/events' },
  { label: 'Ban', to: '/portal/department' },
  { label: 'Thành viên', to: '/portal/members' },
  { label: 'Tôi', to: '/portal/profile' },
]

/** Menu cá nhân dưới ảnh đại diện. */
export const PORTAL_ACCOUNT: readonly { label: string; paths: readonly string[] }[] = [
  { label: 'Của tôi', paths: ['/portal/profile', '/portal/announcements', '/portal/documents', '/portal/activity-history'] },
  { label: 'Tài khoản', paths: ['/portal/privacy', '/portal/data-requests', '/portal/account/roles', '/portal/account/security'] },
]

/** Icon của từng mục trên hàng tab (Material Symbols). */
export const TAB_ICONS: Readonly<Record<string, string>> = {
  '/admin/members': 'groups',
  '/admin/recruitment': 'person_add',
  '/admin/data-requests': 'shield_person',
  '/admin/content/posts': 'article',
  '/admin/content/projects': 'deployed_code',
  '/admin/documents': 'folder_open',
  '/admin/accounts': 'manage_accounts',
  '/admin/access-control': 'key',
  '/admin/organization/profile': 'info',
  '/admin/organization/departments': 'account_tree',
  '/admin/organization/featured-content': 'star',
  '/admin/email-deliveries': 'mail',
  '/admin/audit-logs': 'history',
  '/portal/feed': 'dynamic_feed',
  '/portal/events': 'event',
  '/portal/department': 'diversity_3',
  '/portal/members': 'groups',
  '/portal/announcements': 'campaign',
  '/portal/documents': 'folder_open',
  '/portal/profile': 'person',
  '/portal/journey': 'route',
  '/portal/activity-history': 'history',
  '/portal/card': 'id_card',
  '/portal/privacy': 'visibility',
  '/portal/data-requests': 'shield_person',
  '/portal/account/roles': 'badge',
  '/portal/account/security': 'lock',
}

/** Các nhóm người dùng được thấy, mỗi nhóm chỉ còn mục được thấy; nhóm rỗng bị bỏ. */
export function visibleMenu(menu: readonly MenuGroup[], user: Me | null): MenuGroup[] {
  return menu
    .map((group) => ({ ...group, items: group.items.filter((item) => hasAnyRole(user, item.roles)) }))
    .filter((group) => group.items.length > 0)
}

/** Mọi trang (kể cả trang con) của một menu, kèm nhóm và mục cha để dựng route và breadcrumb. */
export function menuPages(menu: readonly MenuGroup[]) {
  type Entry = { group: MenuGroup; parent: MenuItem | null; page: MenuItem }
  const walk = (group: MenuGroup, parent: MenuItem | null, items: readonly MenuItem[]): Entry[] =>
    items.flatMap((page) => [{ group, parent, page }, ...walk(group, page, page.children ?? [])])
  return menu.flatMap((group) => walk(group, null, group.items))
}
