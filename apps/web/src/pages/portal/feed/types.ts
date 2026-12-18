// Khớp GET /portal/feed và các API con (docs/09-feed.md).

export type FeedAuthor = { name: string; role: 'BOARD' | 'DEPARTMENT_MANAGER' | null }

export type FeedComment = {
  id: string
  body: string
  createdAt: string
  author: FeedAuthor
  canHide: boolean
}

export type FeedPost = {
  id: string
  body: string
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
