// Kiểu dữ liệu và nhãn của trang quản trị bài viết, khớp apps/api/src/modules/content/admin-posts.service.ts.

import { hasRole, type Me, type Role } from '../../../lib/auth.js'
import type { Page } from '../../../lib/api.js'

export type ContentStatus = 'DRAFT' | 'PUBLISHED' | 'ARCHIVED'
export type ContentScope = 'PUBLIC' | 'INTERNAL'

/** Đối tượng nhận thông báo nội bộ (C5); chỉ có nghĩa khi scope = INTERNAL. */
export type PostAudience = 'ALL' | 'DEPARTMENT' | 'ROLES'

export const AUDIENCE_LABEL: Record<PostAudience, string> = {
  ALL: 'Cả CLB',
  DEPARTMENT: 'Một ban',
  ROLES: 'Theo vai trò',
}

/** Các vai trò chọn làm đối tượng nhận (C5); MEMBER nghĩa là mọi thành viên đã đăng nhập. */
export const AUDIENCE_ROLES = ['MEMBER', 'DEPARTMENT_MANAGER', 'BOARD', 'TECH_ADMIN'] as const satisfies readonly Role[]

export type PostView = 'all' | 'published' | 'draft' | 'review' | 'archived'

export type AdminPostRow = {
  id: string
  title: string
  slug: string
  /** mã tệp ảnh, xem `fileSrc` */
  thumbnailUrl: string | null
  category: string
  scope: ContentScope
  status: ContentStatus
  authorName: string
  submittedAt: string | null
  publishedAt: string | null
  archivedAt: string | null
  updatedAt: string
  pinned: boolean
  /** bài đã đăng còn chỗ sửa chưa đưa lên web */
  hasEdits: boolean
  /** người đang xem tự đăng, cất, khôi phục được bài này */
  canPublish: boolean
}

export type AdminPostPage = Page<AdminPostRow> & { counts: Record<PostView, number> }

/** Phần người viết sửa được. */
export type PostValues = {
  title: string
  summary: string
  content: string
  category: string
  scope: ContentScope
  thumbnailUrl: string | null
  metaTitle: string | null
  metaDescription: string | null
  audience: PostAudience | null
  audienceDepartmentId: string | null
  audienceRoles: Role[]
  eventId: string | null
  pinned: boolean
  toFeed: boolean
}

export type PostEvent = { id: string; title: string; startAt: string }

export type AdminPostDetail = PostValues & {
  id: string
  slug: string
  status: ContentStatus
  departmentName: string | null
  authorName: string
  submittedAt: string | null
  publishedAt: string | null
  archivedAt: string | null
  updatedAt: string
  readMinutes: number
  event: (PostEvent & { slug: string }) | null
  /** bản khách đang đọc; chỉ có khi bài đã đăng */
  live: PostValues | null
  canPublish: boolean
  canEdit: boolean
}

/** Khớp RESTORE_DAYS của API. */
const RESTORE_DAYS = 30
/** Số ngày còn khôi phục được một bài đã cất, 0 là hết hạn. */
export const restoreDaysLeft = (archivedAt: string | null, now = new Date()) =>
  archivedAt === null ? 0 : Math.max(0, Math.ceil(RESTORE_DAYS - (now.getTime() - new Date(archivedAt).getTime()) / 86_400_000))

/** Địa chỉ ảnh bài viết: `thumbnailUrl` lưu mã tệp trả về từ `POST /portal/files`, không phải URL đầy đủ. */
export const fileSrc = (fileId: string | null) => (fileId ? `/api/public/files/${fileId}` : null)

/** Tên ban cho dự án; không thuộc ban nào (BOARD tạo) là của toàn CLB. */
export const departmentLabel = (departments: { id: string; name: string }[], departmentId: string | null) =>
  departmentId === null ? 'Toàn CLB' : (departments.find((department) => department.id === departmentId)?.name ?? 'Ban đã ngừng hoạt động')

/** Giá trị ban đầu của trang soạn: từ bài đang sửa, hoặc bài mới. */
export function initialPostValues(post?: AdminPostDetail): PostValues {
  return {
    title: post?.title ?? '',
    summary: post?.summary ?? '',
    content: post?.content ?? '',
    category: post?.category ?? 'Tin CLB',
    scope: post?.scope ?? 'PUBLIC',
    thumbnailUrl: post?.thumbnailUrl ?? null,
    metaTitle: post?.metaTitle ?? null,
    metaDescription: post?.metaDescription ?? null,
    audience: post?.audience ?? null,
    audienceDepartmentId: post?.audienceDepartmentId ?? null,
    audienceRoles: post?.audienceRoles ?? [],
    eventId: post?.eventId ?? null,
    pinned: post?.pinned ?? false,
    toFeed: post?.toFeed ?? true,
  }
}

/**
 * Đổi giữa bài công khai và thông báo nội bộ: đặt sẵn đúng những gì API sẽ lưu, để đăng xong không báo nhầm là còn chỗ chưa đưa
 * lên. Trưởng ban chỉ gửi được cho ban mình quản lý.
 */
export function scopePatch(scope: ContentScope, user: Me | null): Partial<PostValues> {
  if (scope === 'PUBLIC') return { scope, audience: null, audienceDepartmentId: null, audienceRoles: [], toFeed: true }
  const internal = { scope, audienceRoles: [], pinned: false, toFeed: false, eventId: null }
  if (hasRole(user, 'BOARD')) return { ...internal, audience: 'ALL', audienceDepartmentId: null }
  const managed = user?.roles.find((grant) => grant.role === 'DEPARTMENT_MANAGER' && grant.departmentId !== null)
  return { ...internal, audience: 'DEPARTMENT', audienceDepartmentId: managed?.departmentId ?? null }
}

/** Phần gửi lên API. Bài công khai không gửi đối tượng nhận, API tự bỏ trống. */
export function postPayload({ audience, audienceDepartmentId, audienceRoles, ...values }: PostValues) {
  return {
    ...values,
    metaTitle: values.metaTitle?.trim() || null,
    metaDescription: values.metaDescription?.trim() || null,
    ...(values.scope === 'INTERNAL' ? { ...(audience ? { audience } : {}), audienceDepartmentId, audienceRoles } : {}),
  }
}

/** Đối tượng nhận chưa chọn xong thì API không lưu; câu này hiện ngay ở ô đó. */
export function audienceError(values: PostValues): { field: 'audienceDepartmentId' | 'audienceRoles'; message: string } | null {
  if (values.scope !== 'INTERNAL') return null
  if (values.audience === 'DEPARTMENT' && !values.audienceDepartmentId) return { field: 'audienceDepartmentId', message: 'Bạn chọn ban nhận thông báo nhé.' }
  if (values.audience === 'ROLES' && values.audienceRoles.length === 0) return { field: 'audienceRoles', message: 'Bạn chọn ít nhất một nhóm nhận thông báo nhé.' }
  return null
}

const CHANGE_LABELS: [string, (keyof PostValues)[]][] = [
  ['Tiêu đề', ['title']],
  ['Nội dung', ['content']],
  ['Câu mở đầu', ['summary']],
  ['Ảnh bìa', ['thumbnailUrl']],
  ['Mục', ['category']],
  ['Buổi mà bài kể về', ['eventId']],
  ['Ghim đầu trang tin', ['pinned']],
  ['Thẻ trên Bảng tin', ['toFeed']],
  ['Người nhận', ['audience', 'audienceDepartmentId', 'audienceRoles']],
  ['Tên và mô tả trên Google', ['metaTitle', 'metaDescription']],
]

/** Những chỗ khác với bản khách đang đọc, để liệt kê trong hộp hỏi lại. */
export function postChanges(values: PostValues, live: PostValues): { title: string }[] {
  const plain = (value: unknown) => JSON.stringify(typeof value === 'string' ? value.trim() || null : (value ?? null))
  return CHANGE_LABELS.filter(([, keys]) => keys.some((key) => plain(values[key]) !== plain(live[key]))).map(([title]) => ({ title }))
}
