import type { ComponentType } from 'react'
import { matchPath } from 'react-router-dom'

import { hasAnyRole, type Me, portalHome, type Role } from './auth'

// Menu portal và quản trị — MỘT chỗ khai báo cho cả menu lẫn route (A3).
// Thêm trang: thêm một phần tử vào nhóm phù hợp. Router (src/routes.tsx) tự tạo route, tự chặn theo `roles`,
// và `returnTo` sau đăng nhập tự chấp nhận đường dẫn đó. Chưa có `page` thì mục chưa hiện, mở thẳng đường dẫn ra 404.
//
//   { label: 'Sự kiện', to: '/admin/events', roles: MANAGER_OR_BOARD,
//     page: () => import('../pages/admin/events/list/AdminEventListPage').then((m) => ({ Component: m.AdminEventListPage })) }
//
// Trang con không nằm trong menu (chi tiết, tạo mới, sửa) khai báo ở `children` của mục cha, cùng quy tắc.
// Route theo docs/04-sitemap.md mục 7 (thành viên), 8 (quản trị); vai trò theo mục 7.1 và 10.

export type PageLoader = () => Promise<{ Component: ComponentType }>

export type MenuPage = {
  label: string
  /** đường dẫn đầy đủ, ví dụ `/admin/events/:id` */
  to: string
  /** ai được mở; người khác thấy trang 403 */
  roles: readonly Role[]
  /** cựu thành viên cũng mở được; chỉ dành cho trang riêng của chính mình */
  alumni?: true
  /** điều kiện hẹp hơn `roles` để thấy mục và mở được trang, khi quyền không chỉ theo vai (sửa website). Quyền thật do API kiểm */
  onlyFor?: (user: Me) => boolean
  page?: PageLoader
}

export type MenuItem = MenuPage & {
  /** tên trang trên tab trình duyệt khi nhãn menu quá ngắn, ví dụ nhãn "Danh sách" */
  title?: string
  /** icon Material Symbols trên hàng tab */
  icon?: string
  /** ai thấy mục này trên menu, khi hẹp hơn số người được mở trang */
  menuRoles?: readonly Role[]
  /**
   * Trang con không hiện trên menu, kế thừa nhóm của mục cha. Ở quản trị, trang con mở thành modal trên trang cha;
   * `view: 'page'` là hồ sơ nhiều mục (thành viên, sự kiện, đợt tuyển) hoặc trang soạn dài, nên mở thành trang riêng;
   * `view: 'sub'` cũng là trang riêng nhưng giữ hàng tab của mục cha (một năm trong Các năm);
   * `view: 'full'` chiếm trọn màn, không có khung quản trị (sửa website).
   */
  children?: readonly MenuItem[]
  view?: 'page' | 'sub' | 'full'
  /** với `view: 'page'`: giữ hàng tab của nhóm sau nút quay lại, vd trang soạn bài */
  keepTabs?: boolean
  /** modal hẹp cho màn ít thông tin, ví dụ tài khoản */
  narrow?: boolean
  /** nhãn trên hàng tab của trang hồ sơ, ví dụ Thông tin, Giữ chỗ, Điểm danh */
  tab?: string
  /** số đếm cạnh nhãn tab, lấy từ một trường của API hồ sơ */
  count?: { from: string; pick: (record: Record<string, unknown>) => number }
  /** tên tab tùy theo hồ sơ đang mở, null là ẩn; đọc cùng API với `count` của các tab bên cạnh, chưa tải xong thì nhận {} */
  tabFor?: (record: Record<string, unknown>) => string | null
}

export type MenuGroup = { label: string; icon?: string; items: readonly MenuItem[] }

const MEMBER = ['MEMBER'] as const
const ADMIN_AREA = ['DEPARTMENT_MANAGER', 'BOARD', 'TECH_ADMIN'] as const
const MANAGER_OR_BOARD = ['DEPARTMENT_MANAGER', 'BOARD'] as const
const BOARD_OR_TECH = ['BOARD', 'TECH_ADMIN'] as const
const BOARD = ['BOARD'] as const

/** Ban Chủ nhiệm và Trưởng ban Truyền thông. */
const editsWeb = (user: Me) => !!user.canPublishWeb

const isContest = (event: Record<string, unknown>) => event.eventType === 'Cuộc thi'

// Tài khoản và vai trò mở được từ ba nơi: danh sách tài khoản, danh sách thành viên, hồ sơ thành viên.
const ACCOUNT_PAGE: PageLoader = () => import('../pages/admin/accounts/detail/AccountDetailPage').then((m) => ({ Component: m.AccountDetailPage }))
const ACCOUNT_ROLES_PAGE: PageLoader = () => import('../pages/admin/accounts/roles/AccountRolesPage').then((m) => ({ Component: m.AccountRolesPage }))

// Gộp hai hồ sơ mở được từ hộp liên hệ và từ hồ sơ thành viên.
const MERGE_PAGE: PageLoader = () => import('../pages/admin/members/contacts/MergePage').then((m) => ({ Component: m.MergePage }))

/** Trang sửa hồ sơ: trên điện thoại chiếm trọn màn, không có thanh menu (PortalLayout). */
export const PROFILE_EDIT = '/portal/profile/edit'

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
        to: '/portal/notifications',
        roles: MEMBER,
        page: () => import('../pages/portal/notifications/NotificationsPage').then((m) => ({ Component: m.NotificationsPage })),
      },
      {
        label: 'Thông báo nội bộ',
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
            view: 'page',
          },
          {
            label: 'Báo bị ghi vắng',
            to: '/portal/events/:id/appeal',
            roles: MEMBER,
            page: () => import('../pages/portal/events/appeal/AppealPage').then((m) => ({ Component: m.AppealPage })),
            view: 'page',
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
            narrow: true,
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
            view: 'page',
          },
        ],
      },
    ],
  },
  {
    label: 'Tài khoản',
    items: [
      {
        label: 'Tôi',
        to: '/portal/me',
        roles: MEMBER,
        alumni: true,
        page: () => import('../pages/portal/me/MePage').then((m) => ({ Component: m.MePage })),
      },
      {
        label: 'Hồ sơ của tôi',
        to: '/portal/profile',
        roles: MEMBER,
        alumni: true,
        page: () =>
          import('../pages/portal/profile/ProfilePage').then((m) => ({ Component: m.ProfilePage })),
        children: [
          {
            label: 'Sửa hồ sơ',
            to: PROFILE_EDIT,
            roles: MEMBER,
            alumni: true,
            page: () => import('../pages/portal/profile/ProfileEditPage').then((m) => ({ Component: m.ProfileEditPage })),
            view: 'page',
          },
          {
            label: 'Thành tích của tôi',
            to: '/portal/profile/achievements',
            roles: MEMBER,
            alumni: true,
            page: () => import('../pages/portal/achievements/AchievementsPage').then((m) => ({ Component: m.AchievementsPage })),
            view: 'page',
          },
          {
            label: 'Dự án của tôi',
            to: '/portal/projects/:id',
            roles: MEMBER,
            page: () => import('../pages/portal/projects/MyProjectPage').then((m) => ({ Component: m.MyProjectPage })),
            view: 'page',
          },
        ],
      },
      {
        label: 'Hành trình',
        to: '/portal/journey',
        roles: MEMBER,
        alumni: true,
        page: () => import('../pages/portal/journey/JourneyPage').then((m) => ({ Component: m.JourneyPage })),
        children: [
          {
            label: 'Bản tóm tắt hoạt động',
            to: '/portal/journey/summary',
            roles: MEMBER,
            alumni: true,
            page: () => import('../pages/portal/journey/SummaryPage').then((m) => ({ Component: m.SummaryPage })),
            view: 'page',
          },
          {
            label: 'Giấy xác nhận',
            to: '/portal/certificates/:id',
            roles: MEMBER,
            alumni: true,
            page: () => import('../pages/portal/certificates/PortalCertificatePage').then((m) => ({ Component: m.PortalCertificatePage })),
            view: 'page',
          },
        ],
      },
      {
        label: 'Ban của tôi',
        to: '/portal/department',
        roles: MEMBER,
        page: () => import('../pages/portal/department/DepartmentPage').then((m) => ({ Component: m.DepartmentPage })),
      },
      { label: 'Thẻ của tôi', to: '/portal/card', roles: MEMBER, page: () => import('../pages/portal/card/PortalCardPage').then((m) => ({ Component: m.PortalCardPage })) },
      { label: 'Quyền riêng tư', to: '/portal/privacy', roles: MEMBER, alumni: true, page: () => import('../pages/portal/privacy/PortalPrivacyPage').then((m) => ({ Component: m.PortalPrivacyPage })) },
      {
        label: 'Lời mời lên web',
        to: '/portal/featured-invite',
        roles: MEMBER,
        page: () => import('../pages/portal/featured-invite/FeaturedInvitePage').then((m) => ({ Component: m.FeaturedInvitePage })),
      },
      {
        label: 'Trang của cựu thành viên',
        to: '/portal/alumni',
        roles: MEMBER,
        alumni: true,
        onlyFor: (user) => !!user.alumni,
        page: () => import('../pages/portal/alumni/AlumniPage').then((m) => ({ Component: m.AlumniPage })),
      },
      {
        label: 'Vai trò và phạm vi của tôi',
        to: '/portal/account/roles',
        roles: MEMBER,
        page: () =>
          import('../pages/portal/roles/MyRolesPage').then((m) => ({ Component: m.MyRolesPage })),
      },
      {
        label: 'Mật khẩu và bảo mật',
        to: '/portal/account/security',
        roles: MEMBER,
        alumni: true,
        page: () =>
          import('../pages/portal/account/security/SecurityPage').then((m) => ({ Component: m.SecurityPage })),
      },
    ],
  },
]

// Mỗi nhóm là một mục trên thanh trái, các mục trong nhóm là hàng tab (Sitemap mục 10). Mục chưa có `page` thì chưa hiện
// và chưa có route: làm xong trang chỉ cần thêm dòng `page:`.
export const ADMIN_MENU: readonly MenuGroup[] = [
  {
    label: 'Tổng quan',
    icon: 'space_dashboard',
    items: [
      {
        label: 'Hôm nay',
        icon: 'today',
        to: '/admin',
        roles: ADMIN_AREA,
        page: () => import('../pages/admin/home/AdminHomePage').then((m) => ({ Component: m.AdminHomePage })),
        children: [
          {
            label: 'Tìm toàn CLB',
            to: '/admin/search',
            roles: MANAGER_OR_BOARD,
            view: 'sub',
            page: () => import('../pages/admin/search/AdminSearchPage').then((m) => ({ Component: m.AdminSearchPage })),
          },
        ],
      },
      {
        label: 'Kế hoạch năm',
        icon: 'event_note',
        to: '/admin/plan',
        roles: MANAGER_OR_BOARD,
        page: () => import('../pages/admin/plan/AdminPlanPage').then((m) => ({ Component: m.AdminPlanPage })),
      },
      {
        label: 'Sơ kết',
        icon: 'summarize',
        to: '/admin/reports',
        roles: BOARD,
        page: () => import('../pages/admin/reports/AdminReportPage').then((m) => ({ Component: m.AdminReportPage })),
      },
      {
        label: 'Đánh giá',
        icon: 'workspace_premium',
        to: '/admin/reviews',
        roles: MANAGER_OR_BOARD,
        page: () => import('../pages/admin/reviews/AdminReviewsPage').then((m) => ({ Component: m.AdminReviewsPage })),
      },
      {
        label: 'Các năm',
        icon: 'history_edu',
        to: '/admin/years',
        roles: BOARD,
        page: () => import('../pages/admin/years/AdminYearsPage').then((m) => ({ Component: m.AdminYearsPage })),
        children: [
          {
            label: 'Một năm học',
            to: '/admin/years/:startYear',
            roles: BOARD,
            page: () => import('../pages/admin/years/AdminYearPage').then((m) => ({ Component: m.AdminYearPage })),
            view: 'sub',
          },
          {
            label: 'Thêm năm cũ',
            to: '/admin/years/import',
            roles: BOARD,
            narrow: true,
            page: () => import('../pages/admin/years/import/AdminYearImportPage').then((m) => ({ Component: m.AdminYearImportPage })),
          },
          {
            label: 'Sang năm mới',
            to: '/admin/years/rollover',
            roles: BOARD,
            page: () => import('../pages/admin/years/rollover/AdminRolloverPage').then((m) => ({ Component: m.AdminRolloverPage })),
            view: 'sub',
            children: [
              {
                label: 'Bàn giao nhiệm kỳ',
                to: '/admin/years/:startYear/handover',
                roles: BOARD,
                page: () => import('../pages/admin/years/handover/AdminHandoverPage').then((m) => ({ Component: m.AdminHandoverPage })),
                view: 'page',
                keepTabs: true,
              },
            ],
          },
        ],
      },
      {
        label: 'Thu chi',
        title: 'Sổ thu chi',
        icon: 'payments',
        to: '/admin/ledger',
        roles: BOARD,
        page: () => import('../pages/admin/ledger/AdminLedgerPage').then((m) => ({ Component: m.AdminLedgerPage })),
      },
    ],
  },
  {
    label: 'Thành viên',
    icon: 'groups',
    items: [
      {
        label: 'Danh sách',
        title: 'Thành viên',
        icon: 'groups',
        to: '/admin/members',
        roles: MANAGER_OR_BOARD,
        page: () =>
          import('../pages/admin/members/list/AdminMemberListPage').then((m) => ({ Component: m.AdminMemberListPage })),
        children: [
          // Đứng trước trang hồ sơ vì `:id` cũng khớp với `new`.
          {
            label: 'Thêm thành viên',
            to: '/admin/members/new',
            roles: BOARD,
            narrow: true,
            page: () => import('../pages/admin/members/new/AdminMemberNewPage').then((m) => ({ Component: m.AdminMemberNewPage })),
          },
          {
            label: 'Thêm liên hệ',
            to: '/admin/members/contacts/new',
            roles: BOARD,
            narrow: true,
            page: () => import('../pages/admin/members/contacts/ContactNewPage').then((m) => ({ Component: m.ContactNewPage })),
          },
          {
            label: 'Thông tin liên hệ',
            to: '/admin/members/contacts/:id',
            roles: BOARD,
            narrow: true,
            page: () => import('../pages/admin/members/contacts/ContactDetailPage').then((m) => ({ Component: m.ContactDetailPage })),
          },
          {
            label: 'Gộp với người khác',
            to: '/admin/members/contacts/:id/merge',
            roles: BOARD,
            narrow: true,
            page: MERGE_PAGE,
          },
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
                label: 'Sửa vai',
                to: '/admin/members/:id/account/roles',
                roles: BOARD,
                narrow: true,
                page: ACCOUNT_ROLES_PAGE,
              },
              {
                label: 'Gộp với người khác',
                to: '/admin/members/:id/merge',
                roles: BOARD,
                narrow: true,
                page: MERGE_PAGE,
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
            label: 'Sửa vai',
            to: '/admin/members/account/:id/roles',
            roles: BOARD,
            narrow: true,
            page: ACCOUNT_ROLES_PAGE,
          },
        ],
      },
      {
        label: 'Thành tích',
        title: 'Thành tích tự thêm',
        icon: 'workspace_premium',
        to: '/admin/members/achievements',
        roles: BOARD,
        page: () => import('../pages/admin/members/achievements/AdminAchievementsPage').then((m) => ({ Component: m.AdminAchievementsPage })),
      },
      {
        label: 'Tuyển',
        title: 'Tuyển thành viên',
        icon: 'person_add',
        to: '/admin/recruitment',
        roles: MANAGER_OR_BOARD,
        page: () => import('../pages/admin/recruitment/AdminRecruitmentPage').then((m) => ({ Component: m.AdminRecruitmentPage })),
        children: [
          // Mở, sửa, đóng đợt là hộp trên trang này: `?edit=new`, `?edit=<id>` (RoundDialog).
          {
            label: 'Xem trước đợt tuyển',
            to: '/admin/recruitment/:id/preview',
            roles: MANAGER_OR_BOARD,
            page: () => import('../pages/admin/recruitment/AdminRecruitmentPreviewPage').then((m) => ({ Component: m.AdminRecruitmentPreviewPage })),
            view: 'page',
          },
          {
            label: 'Chi tiết đơn tuyển',
            to: '/admin/recruitment/:id/applications/:applicationId',
            roles: MANAGER_OR_BOARD,
            page: () =>
              import('../pages/admin/recruitment/applications/AdminApplicationDetailPage').then((m) => ({
                Component: m.AdminApplicationDetailPage,
              })),
          },
          {
            label: 'Sửa câu hỏi',
            to: '/admin/recruitment/:id/questions',
            roles: BOARD,
            page: () => import('../pages/admin/recruitment/QuestionsPage').then((m) => ({ Component: m.QuestionsPage })),
            view: 'page',
            tab: 'Sửa câu hỏi',
            icon: 'quiz',
          },
        ],
      },
      {
        label: 'Ban',
        title: 'Các ban',
        icon: 'diversity_3',
        to: '/admin/organization/departments',
        roles: BOARD,
        page: () =>
          import('../pages/admin/organization/departments/AdminDepartmentsListPage').then((m) => ({
            Component: m.AdminDepartmentsListPage,
          })),
        children: [
          {
            label: 'Thêm ban',
            to: '/admin/organization/departments/new',
            roles: BOARD,
            narrow: true,
            page: () =>
              import('../pages/admin/organization/departments/AdminDepartmentEditPage').then((m) => ({
                Component: m.AdminDepartmentEditPage,
              })),
          },
          {
            label: 'Sửa ban',
            to: '/admin/organization/departments/:id',
            roles: BOARD,
            narrow: true,
            page: () =>
              import('../pages/admin/organization/departments/AdminDepartmentEditPage').then((m) => ({
                Component: m.AdminDepartmentEditPage,
              })),
          },
        ],
      },
      {
        label: 'Dữ liệu cá nhân',
        icon: 'shield_person',
        to: '/admin/data-requests',
        roles: BOARD,
        page: () => import('../pages/admin/data-requests/AdminDataRequestListPage').then((m) => ({ Component: m.AdminDataRequestListPage })),
        children: [
          { label: 'Ghi yêu cầu', to: '/admin/data-requests/new', roles: BOARD, narrow: true, page: () => import('../pages/admin/data-requests/AdminDataRequestNewPage').then((m) => ({ Component: m.AdminDataRequestNewPage })) },
          { label: 'Xử lý yêu cầu', to: '/admin/data-requests/:id', roles: BOARD, narrow: true, page: () => import('../pages/admin/data-requests/AdminDataRequestDetailPage').then((m) => ({ Component: m.AdminDataRequestDetailPage })) },
        ],
      },
    ],
  },
  {
    label: 'Sự kiện',
    icon: 'event',
    items: [
      {
        label: 'Sự kiện',
        icon: 'event',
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
            narrow: true,
          },
          {
            label: 'Chi tiết sự kiện',
            to: '/admin/events/:id',
            roles: MANAGER_OR_BOARD,
            page: () =>
              import('../pages/admin/events/AdminEventDetailPage').then((m) => ({ Component: m.AdminEventDetailPage })),
            view: 'page',
            tab: 'Thông tin',
            icon: 'info',
            children: [
              {
                label: 'Xem như khách',
                to: '/admin/events/:id/preview',
                roles: MANAGER_OR_BOARD,
                page: () =>
                  import('../pages/admin/events/AdminEventPreviewPage').then((m) => ({ Component: m.AdminEventPreviewPage })),
              },
            ],
          },
          {
            label: 'Chuẩn bị',
            to: '/admin/events/:id/prep',
            roles: MANAGER_OR_BOARD,
            page: () => import('../pages/admin/events/prep/AdminEventPrepPage').then((m) => ({ Component: m.AdminEventPrepPage })),
            view: 'page',
            tab: 'Chuẩn bị',
            icon: 'checklist',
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
            tab: 'Giữ chỗ',
            tabFor: (event) => (isContest(event) ? 'Thí sinh' : 'Giữ chỗ'),
            icon: 'group',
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
            icon: 'how_to_reg',
          },
          {
            label: 'Kết quả thi',
            to: '/admin/events/:id/results',
            roles: MANAGER_OR_BOARD,
            page: () => import('../pages/admin/events/contest/AdminContestResultsPage').then((m) => ({ Component: m.AdminContestResultsPage })),
            view: 'page',
            tab: 'Kết quả',
            tabFor: (event) => (isContest(event) ? 'Kết quả' : null),
            icon: 'leaderboard',
          },
          {
            label: 'Tổng kết',
            to: '/admin/events/:id/summary',
            roles: MANAGER_OR_BOARD,
            page: () => import('../pages/admin/events/summary/AdminEventSummaryPage').then((m) => ({ Component: m.AdminEventSummaryPage })),
            view: 'page',
            tab: 'Tổng kết',
            icon: 'insights',
          },
        ],
      },
    ],
  },
  {
    label: 'Website',
    icon: 'language',
    items: [
      {
        label: 'Website',
        icon: 'language',
        to: '/admin/website',
        roles: MANAGER_OR_BOARD,
        onlyFor: editsWeb,
        page: () => import('../pages/admin/website/AdminWebsitePage').then((m) => ({ Component: m.AdminWebsitePage })),
        children: [
          {
            label: 'Sửa website',
            to: '/admin/website/edit/:page',
            roles: MANAGER_OR_BOARD,
            onlyFor: editsWeb,
            page: () => import('../pages/admin/website/SiteEditorPage').then((m) => ({ Component: m.SiteEditorPage })),
            view: 'full',
          },
          {
            label: 'Nội dung nổi bật',
            to: '/admin/organization/featured-content',
            roles: MANAGER_OR_BOARD,
            onlyFor: editsWeb,
            page: () =>
              import('../pages/admin/organization/featured/AdminFeaturedContentPage').then((m) => ({
                Component: m.AdminFeaturedContentPage,
              })),
            view: 'sub',
          },
        ],
      },
      {
        label: 'Gương mặt',
        title: 'Gương mặt trên web',
        icon: 'face',
        to: '/admin/website/faces',
        roles: BOARD,
        page: () => import('../pages/admin/website/faces/AdminFacesPage').then((m) => ({ Component: m.AdminFacesPage })),
      },
      {
        label: 'Bài viết',
        title: 'Bài viết và thông báo',
        icon: 'article',
        to: '/admin/content/posts',
        roles: MANAGER_OR_BOARD,
        page: () => import('../pages/admin/content/AdminPostListPage').then((m) => ({ Component: m.AdminPostListPage })),
        children: [
          {
            label: 'Viết bài mới',
            to: '/admin/content/posts/new',
            roles: MANAGER_OR_BOARD,
            page: () => import('../pages/admin/content/AdminPostCreatePage').then((m) => ({ Component: m.AdminPostCreatePage })),
            view: 'page',
            keepTabs: true,
          },
          {
            label: 'Sửa bài viết',
            to: '/admin/content/posts/:id',
            roles: MANAGER_OR_BOARD,
            page: () => import('../pages/admin/content/AdminPostEditPage').then((m) => ({ Component: m.AdminPostEditPage })),
            view: 'page',
            keepTabs: true,
          },
          {
            label: 'Xem trước bài viết',
            to: '/admin/content/posts/:id/preview',
            roles: MANAGER_OR_BOARD,
            page: () => import('../pages/admin/content/AdminPostPreviewPage').then((m) => ({ Component: m.AdminPostPreviewPage })),
            view: 'page',
            keepTabs: true,
          },
        ],
      },
      {
        label: 'Dự án',
        icon: 'rocket_launch',
        to: '/admin/content/projects',
        roles: MANAGER_OR_BOARD,
        page: () => import('../pages/admin/projects/AdminProjectListPage').then((m) => ({ Component: m.AdminProjectListPage })),
        children: [
          {
            label: 'Thêm dự án',
            to: '/admin/content/projects/new',
            roles: MANAGER_OR_BOARD,
            page: () => import('../pages/admin/projects/AdminProjectCreatePage').then((m) => ({ Component: m.AdminProjectCreatePage })),
            view: 'page',
          },
          {
            label: 'Sửa dự án',
            to: '/admin/content/projects/:id',
            roles: MANAGER_OR_BOARD,
            page: () => import('../pages/admin/projects/AdminProjectEditPage').then((m) => ({ Component: m.AdminProjectEditPage })),
            view: 'page',
            tab: 'Hiện trên web',
            icon: 'language',
          },
          {
            label: 'Nội bộ dự án',
            to: '/admin/content/projects/:id/internal',
            roles: MANAGER_OR_BOARD,
            page: () => import('../pages/admin/projects/AdminProjectInternalPage').then((m) => ({ Component: m.AdminProjectInternalPage })),
            view: 'page',
            tab: 'Nội bộ',
            icon: 'home',
          },
          {
            label: 'Xem trước dự án',
            to: '/admin/content/projects/:id/preview',
            roles: MANAGER_OR_BOARD,
            page: () => import('../pages/admin/projects/AdminProjectPreviewPage').then((m) => ({ Component: m.AdminProjectPreviewPage })),
            view: 'page',
            keepTabs: true,
          },
        ],
      },
      {
        label: 'Thiết lập',
        title: 'Thiết lập website',
        icon: 'settings',
        to: '/admin/website/settings',
        roles: MANAGER_OR_BOARD,
        onlyFor: editsWeb,
        page: () => import('../pages/admin/website/SiteSettingsPage').then((m) => ({ Component: m.SiteSettingsPage })),
      },
    ],
  },
  {
    label: 'Email',
    icon: 'mail',
    items: [
      {
        label: 'Soạn thư',
        icon: 'send',
        to: '/admin/mailings',
        roles: BOARD,
        page: () => import('../pages/admin/mailings/AdminMailingListPage').then((m) => ({ Component: m.AdminMailingListPage })),
        children: [
          // `:id` nhận cả `new`, nên lưu lần đầu không phải dựng lại trang.
          {
            label: 'Một thư',
            to: '/admin/mailings/:id',
            roles: BOARD,
            page: () => import('../pages/admin/mailings/AdminMailingPage').then((m) => ({ Component: m.AdminMailingPage })),
            view: 'page',
            keepTabs: true,
          },
        ],
      },
      {
        label: 'Mẫu lời nhắn',
        icon: 'edit_note',
        to: '/admin/message-templates',
        roles: BOARD,
        page: () =>
          import('../pages/admin/message-templates/AdminMessageTemplatesPage').then((m) => ({ Component: m.AdminMessageTemplatesPage })),
      },
      {
        label: 'Đã gửi',
        title: 'Email đã gửi',
        icon: 'outbox',
        to: '/admin/email-deliveries',
        roles: ADMIN_AREA,
        // Trưởng ban vẫn mở được thư của ban mình qua link, chỉ không có mục trên menu.
        menuRoles: BOARD_OR_TECH,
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
    label: 'Tài liệu',
    icon: 'folder_open',
    items: [
      {
        label: 'Tài liệu',
        icon: 'folder_open',
        to: '/admin/documents',
        roles: MANAGER_OR_BOARD,
        page: () => import('../pages/admin/documents/list/AdminDocumentsListPage').then((m) => ({ Component: m.AdminDocumentsListPage })),
        children: [
          {
            label: 'Tải tài liệu lên',
            to: '/admin/documents/upload',
            roles: MANAGER_OR_BOARD,
            narrow: true,
            page: () => import('../pages/admin/documents/upload/AdminDocumentUploadPage').then((m) => ({ Component: m.AdminDocumentUploadPage })),
          },
          {
            label: 'Chi tiết tài liệu',
            to: '/admin/documents/:id',
            roles: MANAGER_OR_BOARD,
            narrow: true,
            page: () => import('../pages/admin/documents/detail/AdminDocumentDetailPage').then((m) => ({ Component: m.AdminDocumentDetailPage })),
          },
        ],
      },
    ],
  },
  {
    label: 'Tài khoản',
    icon: 'manage_accounts',
    items: [
      {
        label: 'Tài khoản',
        icon: 'manage_accounts',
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
            label: 'Sửa vai',
            to: '/admin/accounts/:id/roles',
            roles: BOARD_OR_TECH,
            narrow: true,
            page: ACCOUNT_ROLES_PAGE,
          },
        ],
      },
      {
        label: 'Phân quyền',
        icon: 'admin_panel_settings',
        to: '/admin/access-control',
        roles: BOARD_OR_TECH,
        page: () => import('../pages/admin/access-control/AccessControlPage').then((m) => ({ Component: m.AccessControlPage })),
        children: [{ label: 'Sửa vai', to: '/admin/access-control/:id', roles: BOARD_OR_TECH, narrow: true, page: ACCOUNT_ROLES_PAGE }],
      },
      {
        label: 'Đồ dùng chung',
        icon: 'inventory_2',
        to: '/admin/shared-assets',
        roles: BOARD,
        page: () => import('../pages/admin/shared-assets/SharedAssetsPage').then((m) => ({ Component: m.SharedAssetsPage })),
      },
      {
        label: 'Nhật ký',
        icon: 'history',
        to: '/admin/audit-logs',
        roles: BOARD_OR_TECH,
        page: () => import('../pages/admin/audit-logs/AuditLogsListPage').then((m) => ({ Component: m.AuditLogsListPage })),
        children: [
          {
            label: 'Chi tiết nhật ký',
            to: '/admin/audit-logs/:id',
            roles: BOARD_OR_TECH,
            page: () => import('../pages/admin/audit-logs/AuditLogDetailPage').then((m) => ({ Component: m.AuditLogDetailPage })),
          },
        ],
      },
      {
        label: 'Hệ thống',
        icon: 'monitor_heart',
        to: '/admin/system',
        roles: BOARD_OR_TECH,
        page: () => import('../pages/admin/system/AdminSystemPage').then((m) => ({ Component: m.AdminSystemPage })),
      },
    ],
  },
]

export type PortalLink = { label: string; to: string; icon: string; /** đường dẫn khác cũng làm sáng mục này */ also?: string }

/** Hàng mục của khung thành viên trên máy tính. Danh bạ cả CLB nằm trong mục Ban. */
export const PORTAL_TABS: readonly PortalLink[] = [
  { label: 'Bảng tin', to: '/portal/feed', icon: 'dynamic_feed' },
  { label: 'Sự kiện', to: '/portal/events', icon: 'event' },
  { label: 'Hành trình', to: '/portal/journey', icon: 'route', also: '/portal/certificates' },
  { label: 'Ban', to: '/portal/department', icon: 'groups', also: '/portal/members' },
  { label: 'Thẻ của tôi', to: '/portal/card', icon: 'badge' },
]

/** Ba mục đầu của thanh dưới trên điện thoại; mục thứ tư là Tôi, sáng ở mọi trang riêng của mình. */
export const PORTAL_BOTTOM: readonly PortalLink[] = PORTAL_TABS.filter((tab) => ['/portal/feed', '/portal/events', '/portal/department'].includes(tab.to))

/** Thanh dưới của quản trị trên điện thoại: bốn trang đầu tiên người đó mở được. Ba trang cuối dành cho người chỉ giữ quyền kỹ thuật. */
export const ADMIN_BOTTOM = ['/admin', '/admin/members', '/admin/events', '/admin/content/posts', '/admin/accounts', '/admin/audit-logs', '/admin/system']

/** Menu mở ra khi bấm vào tên. Trang Tôi trên điện thoại dùng cùng danh sách. */
export const PORTAL_ACCOUNT: readonly PortalLink[] = [
  { label: 'Hồ sơ của tôi', to: '/portal/profile', icon: 'person' },
  { label: 'Hành trình', to: '/portal/journey', icon: 'route' },
  { label: 'Thẻ của tôi', to: '/portal/card', icon: 'badge' },
  { label: 'Tài liệu', to: '/portal/documents', icon: 'folder_open' },
  { label: 'Quyền riêng tư', to: '/portal/privacy', icon: 'shield_person' },
  { label: 'Mật khẩu và bảo mật', to: '/portal/account/security', icon: 'lock' },
]

/** `pathname` là trang `to` hoặc trang con của nó. */
export const isUnder = (pathname: string, to: string) => pathname === to || pathname.startsWith(`${to}/`)

export const isPortalLinkActive = (pathname: string, link: PortalLink) => isUnder(pathname, link.to) || (!!link.also && isUnder(pathname, link.also))

/** Các nhóm người dùng được thấy, mỗi nhóm chỉ còn mục đã có trang và được thấy; nhóm rỗng bị bỏ. */
export function visibleMenu(menu: readonly MenuGroup[], user: Me | null): MenuGroup[] {
  return menu
    .map((group) => ({ ...group, items: group.items.filter((item) => item.page && hasAnyRole(user, item.menuRoles ?? item.roles) && (!item.onlyFor || (!!user && item.onlyFor(user)))) }))
    .filter((group) => group.items.length > 0)
}

/** Đường dẫn đã có trang chưa, vd nút "Chuẩn bị" chỉ hiện khi tab đó đã làm xong. */
export const hasPage = (menu: readonly MenuGroup[], to: string) => menuPages(menu).some(({ page }) => page.to === to && !!page.page)

/** Mọi trang (kể cả trang con) của một menu, kèm nhóm và mục cha để dựng route và breadcrumb. */
export function menuPages(menu: readonly MenuGroup[]) {
  type Entry = { group: MenuGroup; parent: MenuItem | null; page: MenuItem }
  const walk = (group: MenuGroup, parent: MenuItem | null, items: readonly MenuItem[]): Entry[] =>
    items.flatMap((page) => [{ group, parent, page }, ...walk(group, page, page.children ?? [])])
  return menu.flatMap((group) => walk(group, null, group.items))
}

/** Trang quản trị này đã làm xong chưa: nút dẫn tới trang chưa có thì chưa hiện. */
export const adminPageReady = (to: string) => menuPages(ADMIN_MENU).some(({ page }) => page.to === to && !!page.page)

const alumniPages = new Set(menuPages(PORTAL_MENU).flatMap(({ page }) => (page.alumni ? [page.to] : [])))

/** Trang mở ra sau khi đăng nhập: cựu thành viên định vào trang không còn mở được thì về trang của mình. */
export function landingPage(user: Me | null, returnTo: string): string {
  const pathname = returnTo.split(/[?#]/, 1)[0]!
  if (!user?.alumni || !(isUnder(pathname, '/portal') || isUnder(pathname, '/admin'))) return returnTo
  return [...alumniPages].some((pattern) => matchPath(pattern, pathname)) ? returnTo : portalHome(user)
}

/** Menu dưới tên của một người: cựu thành viên chỉ còn các trang riêng của mình. */
export const portalAccount = (user: Me | null) => (user?.alumni ? PORTAL_ACCOUNT.filter((link) => alumniPages.has(link.to)) : PORTAL_ACCOUNT)

/** Hàng mục trên máy tính. Cựu thành viên không có Bảng tin, Sự kiện, Ban nên thấy thẳng các trang riêng của mình. */
export const portalTabs = (user: Me | null) => (user?.alumni ? portalAccount(user) : PORTAL_TABS)
