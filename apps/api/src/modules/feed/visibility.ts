import type { Prisma } from '../../db/generated/client.js'
import { type AuthUser, hasRole } from '../auth/rbac.js'

// Ai xem được gì ở Bảng tin và tên hiện ra sao (docs/09-feed.md). Tách riêng để chuông dùng chung.

export const LEFT_NAME = 'Thành viên đã rời CLB'

export const authorSelect = {
  fullName: true,
  avatarUrl: true,
  status: true,
  memberStatus: true,
  roles: { where: { status: 'ACTIVE' }, select: { role: true, department: { select: { name: true } } } },
  dataRequests: { where: { type: 'DELETION', status: 'COMPLETED' }, select: { id: true }, take: 1 },
} satisfies Prisma.UserSelect
type AuthorRow = Prisma.UserGetPayload<{ select: typeof authorSelect }>

export function toAuthor(author: AuthorRow) {
  const left = author.status !== 'ACTIVE' || author.memberStatus === 'LEFT' || author.dataRequests.length > 0
  if (left) return { name: LEFT_NAME, avatarUrl: null, role: null, roleLabel: null }
  const board = author.roles.some((r) => r.role === 'BOARD')
  const manager = author.roles.find((r) => r.role === 'DEPARTMENT_MANAGER')
  const role = board ? 'BOARD' : manager ? 'DEPARTMENT_MANAGER' : null
  // Tên ban đã có sẵn chữ "Ban" (Ban Truyền thông) nên bỏ đi, tránh "Trưởng ban Ban Truyền thông".
  const roleLabel = board ? 'Ban Chủ nhiệm' : manager ? `Trưởng ban ${manager.department?.name.replace(/^Ban\s+/i, '') ?? ''}`.trim() : null
  return { name: author.fullName, avatarUrl: author.avatarUrl, role, roleLabel }
}

/**
 * Bài Toàn CLB cho mọi thành viên; bài một ban cho thành viên ban đó, quản lý ban đó và BOARD. Thẻ của bài website thì
 * chỉ hiện khi bài ấy còn trên web: bài đã chuyển thành thông báo nội bộ thì tên bài không được lộ qua thẻ cũ.
 */
export function visibleWhere(user: AuthUser): Prisma.FeedPostWhereInput {
  const news = { OR: [{ newsPostId: null }, { newsPost: { status: 'PUBLISHED', scope: 'PUBLIC' } }] } satisfies Prisma.FeedPostWhereInput
  if (hasRole(user, 'BOARD')) return { status: 'ACTIVE', AND: [news] }
  const departments = new Set<string>()
  if (user.departmentId) departments.add(user.departmentId)
  for (const grant of user.roles) {
    if (grant.role === 'DEPARTMENT_MANAGER' && grant.departmentId) departments.add(grant.departmentId)
  }
  return { status: 'ACTIVE', AND: [news, { OR: [{ audience: 'ALL' }, { departmentId: { in: [...departments] } }] }] }
}

/** Bình luận còn hiện: trả lời của một bình luận gốc đã ẩn thì ẩn theo. */
export const VISIBLE_COMMENT = {
  status: 'ACTIVE',
  OR: [{ parentId: null }, { parent: { status: 'ACTIVE' } }],
} satisfies Prisma.FeedCommentWhereInput
