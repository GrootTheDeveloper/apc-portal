import type { MemberProject } from '../members/types'

/** GET và PATCH /portal/me/profile, phần trang hồ sơ dùng. */
export type ProfileData = {
  id: string
  fullName: string
  contactEmail: string | null
  avatarUrl: string | null
  /** ảnh tách nền đang để người đứng tự do ở trang công khai */
  avatarCutout: boolean
  coverUrl: string | null
  studentId: string | null
  faculty: string | null
  major: string | null
  cohort: string | null
  className: string | null
  phoneNumber: string | null
  showZalo: boolean
  tagline: string | null
  bio: string | null
  /** link điền từ trước, chưa hiện cho ai */
  linkUrl: string | null
  links: string[]
  skills: string[]
  interestAreas: string[]
  department: { id: string; name: string; code: string } | null
  roles: { role: string; status: string; department?: { name: string } | null }[]
  projects: MemberProject[]
  web: { visible: boolean; shareCode: string | null }
  updatedAt: string
}

/** Link hiện cho người đọc: "https://www.behance.net/minhanh/" → "behance.net/minhanh". */
export const linkText = (url: string) => url.replace(/^https?:\/\/(www\.)?/i, '').replace(/\/$/, '')

/** Tách chữ gõ tay thành từng mục: ngăn bằng dấu phẩy hoặc xuống dòng, bỏ mục trống. */
export const splitList = (text: string) =>
  text
    .split(/[,\n]/)
    .map((item) => item.trim())
    .filter(Boolean)
