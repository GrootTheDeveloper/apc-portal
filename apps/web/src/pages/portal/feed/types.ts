// Khớp GET /portal/feed và các API con (docs/09-feed.md).

export type FeedAuthor = {
  name: string
  avatarUrl: string | null
  role: 'BOARD' | 'DEPARTMENT_MANAGER' | null
  /** "Ban Chủ nhiệm" hoặc "Trưởng ban <tên ban>"; người đã rời thì null. */
  roleLabel: string | null
}

export type FeedComment = {
  id: string
  /** Có khi là trả lời một bình luận gốc (chỉ một cấp). */
  parentId: string | null
  body: string
  createdAt: string
  author: FeedAuthor
  likeCount: number
  likedByMe: boolean
  canHide: boolean
}

export type FeedPost = {
  id: string
  body: string
  imageUrl: string | null
  audience: 'ALL' | 'DEPARTMENT'
  department: { id: string; name: string } | null
  pinned: boolean
  createdAt: string
  author: FeedAuthor
  likeCount: number
  commentCount: number
  likedByMe: boolean
  latestComments: FeedComment[]
  canArchive: boolean
  canPin: boolean
  canModerate: boolean
}
