export type RoleName = 'MEMBER' | 'DEPARTMENT_MANAGER' | 'BOARD' | 'TECH_ADMIN'
export type MemberStatus = 'ACTIVE' | 'PAUSED' | 'LEFT' | 'ALUMNI'
export type AccountStatus = 'PENDING_ACTIVATION' | 'ACTIVE' | 'LOCKED' | 'INACTIVE'
export type AttendanceStatus = 'NOT_MARKED' | 'PRESENT' | 'EXCUSED' | 'ABSENT'

export const ROLE_LABEL: Record<RoleName, string> = {
  MEMBER: 'Thành viên',
  DEPARTMENT_MANAGER: 'Quản lý ban',
  BOARD: 'Ban Chủ nhiệm',
  TECH_ADMIN: 'Quản trị viên kỹ thuật',
}

export const MEMBER_STATUS_LABEL: Record<MemberStatus, string> = {
  ACTIVE: 'Đang hoạt động',
  PAUSED: 'Tạm nghỉ',
  LEFT: 'Đã rời CLB',
  ALUMNI: 'Cựu thành viên',
}

export const ACCOUNT_STATUS_LABEL: Record<AccountStatus, string> = {
  PENDING_ACTIVATION: 'Chờ kích hoạt',
  ACTIVE: 'Đang hoạt động',
  LOCKED: 'Bị khóa',
  INACTIVE: 'Ngừng hoạt động',
}

export const ATTENDANCE_STATUS_LABEL: Record<AttendanceStatus, string> = {
  NOT_MARKED: 'Chưa điểm danh',
  PRESENT: 'Có mặt',
  EXCUSED: 'Có phép',
  ABSENT: 'Vắng',
}

export type MemberListItem = {
  id: string
  fullName: string
  studentId: string | null
  className: string | null
  avatarUrl: string | null
  memberStatus: MemberStatus
  accountStatus: AccountStatus
  /** gửi lại khi sửa, để API báo 409 nếu người khác vừa sửa */
  updatedAt: string
  department: { id: string; name: string } | null
  roles: { role: RoleName; departmentId: string | null }[]
  /** trong năm học đang xem; null là chưa có buổi nào được tính */
  attendance: { present: number; held: number } | null
}

/** Điều cần để ý ở một người, cho cột Tình trạng; đang hoạt động bình thường thì trống. */
export function memberNotes({ memberStatus, accountStatus }: Pick<MemberListItem, 'memberStatus' | 'accountStatus'>): { text: string; className: string }[] {
  return [
    ...(memberStatus === 'ACTIVE' ? [] : [{ text: MEMBER_STATUS_LABEL[memberStatus], className: '' }]),
    ...(accountStatus === 'PENDING_ACTIVATION' ? [{ text: 'Chưa đăng nhập lần nào', className: 'admin-badge-gold' }] : []),
    ...(accountStatus === 'LOCKED' ? [{ text: 'Tài khoản bị khóa', className: 'admin-badge-red' }] : []),
    // Rời CLB thì tài khoản luôn ngừng theo, không cần nói hai lần.
    ...(accountStatus === 'INACTIVE' && memberStatus !== 'LEFT' ? [{ text: 'Tài khoản ngừng hoạt động', className: 'admin-badge-red' }] : []),
  ]
}

export type MemberDetail = {
  profile: {
    id: string
    fullName: string
    studentId: string | null
    email: string
    contactEmail: string | null
    faculty: string | null
    major: string | null
    cohort: string | null
    className: string | null
    mentor: { id: string; fullName: string } | null
    avatarUrl: string | null
    phoneNumber: string | null
    skills: unknown
    interestAreas: unknown
    accountStatus: AccountStatus
    createdAt: string
    updatedAt: string
    deactivatedAt: string | null
  }
  organization: {
    department: { id: string; name: string; code: string; status: string } | null
    memberStatus: MemberStatus
    roles: {
      id: string
      role: RoleName
      status: string
      departmentId: string | null
      department: { id: string; name: string } | null
      startsAt: string
      expiresAt: string | null
    }[]
  }
  activity: {
    eventRegistrations: {
      id: string
      status: string
      attendanceStatus: AttendanceStatus
      registeredAt: string
      event: {
        id: string
        title: string
        startAt: string
        endAt: string
        location: string | null
        status: string
      }
    }[]
  }
}
