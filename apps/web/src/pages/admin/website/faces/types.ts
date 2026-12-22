/** Đang hiện trên web, chưa trả lời, hoặc đã trả lời là không. */
export type FaceStatus = 'SHOWN' | 'WAITING' | 'DECLINED'

export type AdminFace = {
  id: string
  fullName: string
  avatarUrl: string | null
  cohort: string | null
  tagline: string | null
  phoneNumber: string | null
  /** chỉ có khi trang của bạn ấy đang mở */
  shareCode: string | null
  /** 'board', id của ban, hoặc 'none' khi chưa vào ban nào */
  group: string
  department: string | null
  /** vai lấy từ phân quyền, không sửa ở đây được */
  lockedTitle: string | null
  label: string | null
  status: FaceStatus
}

export type AdminAlumnus = {
  /** id ở bảng liên hệ */
  id: string
  /** có tài khoản thì tự trả lời, không ai làm thay */
  userId: string | null
  fullName: string
  avatarUrl: string | null
  pastRole: string | null
  currentJob: string | null
  link: string | null
  cohort: string | null
  major: string | null
  phoneNumber: string | null
  email: string | null
  shareCode: string | null
  status: FaceStatus
  /** câu trả lời do Ban Chủ nhiệm ghi hộ */
  asked: { at: string; by: string | null } | null
  updatedAt: string
}

export type AdminFaces = {
  departments: { id: string; code: string; name: string }[]
  members: AdminFace[]
  alumni: AdminAlumnus[]
  candidates: { id: string; fullName: string; pastRole: string | null }[]
}

export const FACES_API = '/admin/website/faces'

/** Đổi chỗ một người với người đứng ngay trước hoặc sau trong phần đang hiện; `all` là cả nhóm, `shown` là phần đang lọc. */
export function moveFace(all: readonly string[], shown: readonly string[], id: string, step: -1 | 1): string[] | null {
  const neighbour = shown[shown.indexOf(id) + step]
  if (!neighbour) return null
  const rest = all.filter((item) => item !== id)
  rest.splice(rest.indexOf(neighbour) + (step === 1 ? 1 : 0), 0, id)
  return rest
}

const inviteLink = () => `${window.location.origin}/portal/featured-invite`

export const inviteText = (name: string) =>
  `Chào ${name}, tụi mình muốn giới thiệu bạn ở trang Gương mặt trên web APC. Bạn xem thẻ của mình rồi chọn có hiện hay không ở ${inviteLink()} nhé. Khi bạn chưa trả lời, tụi mình sẽ chưa đưa lên.`

export const groupInviteText = () =>
  `Chào cả nhà, tụi mình đang làm trang Gương mặt trên web APC. Bạn nào chưa trả lời thì xem thẻ của mình rồi chọn có hiện hay không ở ${inviteLink()} giúp tụi mình nhé. Khi bạn chưa trả lời, tụi mình sẽ chưa đưa lên.`

/** Hỏi người không có tài khoản: kể đủ những gì sẽ hiện, vì câu trả lời này được ghi lại làm bằng chứng đồng ý. */
export const askText = (name: string) =>
  `Chào ${name}, tụi mình là APC đây. Tụi mình muốn đưa bạn lên mục Người đi trước ở ${window.location.origin}/people, gồm tên, ảnh, vai ngày trước, khóa, ngành, câu nói và việc bạn đang làm. Bạn đồng ý không? Khi nào đổi ý, bạn nhắn một câu là tụi mình gỡ ngay.`
