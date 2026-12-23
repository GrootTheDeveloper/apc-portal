// Bảng "Ai làm được gì" ở trang Phân quyền. Chỉ để đọc: quyền thật nằm ở từng route. permissions.test.ts gọi API bằng cả
// bốn vai rồi so với bảng này, nên đổi quyền ở đâu thì sửa ô tương ứng ở đây. Chỉ ghi việc API đang làm được.

/** `department`: chỉ ban mình; `press`: chỉ trưởng ban Truyền thông; `view`: xem, không sửa; `incident`: kèm mã sự cố. */
export type Level = 'yes' | 'department' | 'press' | 'view' | 'incident' | 'no'

/** `note`: ngoại lệ mà bốn cột không nói hết. */
export type PermissionRow = { key: string; label: string; note?: string; board: Level; manager: Level; tech: Level; member: Level }
export type PermissionGroup = { label: string; icon: string; rows: PermissionRow[] }

const row = (key: string, label: string, board: Level, manager: Level = 'no', tech: Level = 'no', member: Level = 'no'): PermissionRow => ({ key, label, board, manager, tech, member })

export const PERMISSIONS: PermissionGroup[] = [
  {
    label: 'Tuyển mới và thành viên',
    icon: 'person_add',
    rows: [
      { ...row('application.read', 'Xem đơn tuyển', 'yes', 'department'), note: 'Trưởng ban Nhân sự xem được mọi đơn' },
      row('application.invite', 'Mời thẳng một bạn vào phỏng vấn', 'yes', 'department'),
      row('application.import', 'Nhập đơn từ tệp', 'yes'),
      row('application.convert', 'Nhận thành viên vào CLB', 'yes'),
      row('member.read', 'Xem số Zalo và hồ sơ quản lý', 'yes', 'department'),
      row('member.status', 'Chuyển tạm nghỉ, ra trường, rời CLB', 'yes'),
      row('follow_up.record', 'Ghi kết quả hỏi thăm', 'yes', 'view'),
      row('contact.manage', 'Xem và ghi cựu thành viên, khách quen, đối tác', 'yes'),
    ],
  },
  {
    label: 'Sự kiện',
    icon: 'event',
    rows: [
      row('event.create', 'Tạo buổi', 'yes', 'department'),
      row('event.publish_department', 'Công bố buổi riêng của ban', 'yes', 'department'),
      row('event.publish_club', 'Công bố buổi cho cả CLB và khách', 'yes'),
      row('event.attendance', 'Điểm danh', 'yes', 'department'),
      row('event.attendance_finalized', 'Sửa điểm danh đã chốt', 'yes', 'view'),
      row('contest.score', 'Nhập điểm, chọn giải cuộc thi', 'yes', 'department'),
      row('contest.publish', 'Báo kết quả cuộc thi', 'yes'),
      row('contest.certificate', 'Cấp giấy của cuộc thi', 'yes'),
    ],
  },
  {
    label: 'Website',
    icon: 'language',
    rows: [
      row('post.draft', 'Viết bài nháp', 'yes', 'department'),
      row('post.publish', 'Đăng bài lên web', 'yes', 'press'),
      row('website.update', 'Sửa website', 'yes', 'press'),
    ],
  },
  {
    label: 'Tài liệu',
    icon: 'folder_open',
    rows: [
      row('document.upload', 'Đưa tài liệu lên', 'yes', 'department'),
      row('document.archive', 'Cất tài liệu', 'yes', 'department'),
    ],
  },
  { label: 'Email', icon: 'mail', rows: [row('message.update', 'Sửa mẫu thư', 'yes')] },
  {
    label: 'Dự án',
    icon: 'rocket_launch',
    rows: [
      row('project.draft', 'Soạn dự án chưa lên web', 'yes', 'department'),
      row('project.publish', 'Đưa dự án lên web', 'yes'),
      row('project.internal', 'Sửa mốc, người làm và thông tin vận hành', 'yes', 'department'),
      { ...row('project.log', 'Ghi nhật ký dự án', 'yes'), note: 'Bạn nào đang làm dự án thì ghi được nhật ký của dự án đó' },
    ],
  },
  {
    label: 'Năm học và bàn giao',
    icon: 'handshake',
    rows: [
      row('year.rollover', 'Sang năm mới, thêm năm cũ', 'yes'),
      row('handover.update', 'Soạn và lên lịch bàn giao', 'yes'),
      row('shared_asset.update', 'Xem và sửa đồ dùng chung', 'yes'),
      row('ledger.update', 'Xem và ghi sổ thu chi', 'yes'),
    ],
  },
  {
    label: 'Dữ liệu cá nhân',
    icon: 'shield_person',
    rows: [row('data_request.process', 'Xử lý yêu cầu xem, sửa hoặc xóa dữ liệu', 'yes')],
  },
  {
    label: 'An toàn và bảo mật',
    icon: 'shield',
    rows: [
      row('account.lock', 'Khóa tài khoản', 'yes', 'no', 'incident'),
      row('account.reset_password', 'Cấp lại mật khẩu', 'yes'),
      row('account.two_factor_reset', 'Đặt lại bảo mật 2 bước (cần hai người)', 'yes', 'no', 'yes'),
      row('audit.read', 'Xem nhật ký', 'yes', 'no', 'view'),
      row('account.revoke_all', 'Đăng xuất cả CLB khi có sự cố', 'yes', 'no', 'yes'),
      row('system.read', 'Xem trang Hệ thống, ghi lần thử khôi phục', 'view', 'no', 'yes'),
    ],
  },
]
