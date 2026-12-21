import { type FormEvent, type ReactNode, useRef, useState } from 'react'

import { AsyncState } from '../../../components/AsyncState'
import { ConfirmDialog } from '../../../components/ConfirmDialog'
import { Icon } from '../../../components/Icon'
import { Pagination } from '../../../components/Pagination'
import { PersonAvatar } from '../../../components/PersonAvatar'
import { useApi } from '../../../hooks/useApi'
import { useAuth } from '../../../hooks/useAuth'
import { api, ApiError, type Page } from '../../../lib/api'
import { formatDateTime } from '../../../lib/format'
import { timeAgo } from './time'
import type { FeedAuthor, FeedComment, FeedPost } from './types'

const PAGE_SIZE = 10
const COMMENT_MAX = 500

const errorText = (error: unknown) => (error instanceof ApiError ? error.message : 'Đã có lỗi xảy ra. Vui lòng thử lại.')

/**
 * Danh sách bài Bảng tin có phân trang, dùng ở Bảng tin, tab Bài viết của hồ sơ và trang ban.
 * `query`: lọc thêm, ví dụ `authorId=…` hoặc `departmentId=…`.
 */
export function PostList({
  query,
  emptyText = 'Chưa có bài nào. Khi Ban Chủ nhiệm hoặc trưởng ban đăng, bài sẽ hiện ở đây.',
}: {
  query?: string
  emptyText?: string
}) {
  const [page, setPage] = useState(1)
  const feed = useApi<Page<FeedPost>>(`/portal/feed?${query ? `${query}&` : ''}page=${page}&pageSize=${PAGE_SIZE}`)
  const items = feed.data?.items ?? []
  const total = feed.data?.total ?? 0
  return (
    <AsyncState loading={feed.loading} error={feed.error} empty={items.length === 0} emptyText={emptyText} onRetry={feed.reload}>
      <div className="grid gap-4">
        {items.map((post) => (
          <PostCard key={post.id} post={post} onChanged={feed.reload} />
        ))}
        <Pagination currentPage={page} totalPages={Math.max(1, Math.ceil(total / PAGE_SIZE))} onPageChange={setPage} />
      </div>
    </AsyncState>
  )
}

// Hai nhãn chức vụ: vàng nhạt cho Ban Chủ nhiệm, xanh nhạt cho trưởng ban.
const ROLE_CHIP = {
  BOARD: 'bg-apc-gold-pale text-[#6B4700]',
  DEPARTMENT_MANAGER: 'bg-[#DCE9FA] text-[#0B4A94]',
} as const

function RoleChip({ author }: { author: FeedAuthor }) {
  if (!author.role || !author.roleLabel) return null
  return <span className={`whitespace-nowrap rounded-md px-2 py-px text-[13px] font-bold ${ROLE_CHIP[author.role]}`}>{author.roleLabel}</span>
}

const ICON_LIKE = (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M7 11v9H3v-9Z" />
    <path d="M7 11l4-8a2 2 0 0 1 2 2v4h6a2 2 0 0 1 2 2l-1 7a2 2 0 0 1-2 2H7" />
  </svg>
)
const ICON_COMMENT = (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M21 12a8 8 0 0 1-11.5 7.2L3 21l1.8-6A8 8 0 1 1 21 12Z" />
  </svg>
)

type Action = { title: string; description: string; confirmLabel: string; run: () => Promise<void> }

function PostCard({ post, onChanged }: { post: FeedPost; onChanged: () => void }) {
  const { user } = useAuth()
  const [liked, setLiked] = useState(post.likedByMe)
  const [likeCount, setLikeCount] = useState(post.likeCount)
  const [commentCount, setCommentCount] = useState(post.commentCount)
  const [comments, setComments] = useState<FeedComment[]>(post.latestComments)
  const [fullPage, setFullPage] = useState(0) // 0 = mới hiện vài bình luận gần nhất; n = đã tải tới trang n
  const [hasMore, setHasMore] = useState(post.commentCount > post.latestComments.length)
  const [draft, setDraft] = useState('')
  const [replyTo, setReplyTo] = useState<FeedComment | null>(null)
  const [replyDraft, setReplyDraft] = useState('')
  const [error, setError] = useState('')
  const [menu, setMenu] = useState(false)
  const [action, setAction] = useState<Action | null>(null)
  const [busy, setBusy] = useState(false)
  const input = useRef<HTMLInputElement>(null)

  async function toggleLike() {
    const before = { liked, likeCount }
    setLiked(!liked)
    setLikeCount(likeCount + (liked ? -1 : 1))
    setError('')
    try {
      const result = await api<{ liked: boolean; likeCount: number }>(`/portal/feed/${post.id}/like`, { method: 'POST' })
      setLiked(result.liked)
      setLikeCount(result.likeCount)
    } catch (caught) {
      setLiked(before.liked)
      setLikeCount(before.likeCount)
      setError(errorText(caught))
    }
  }

  async function toggleCommentLike(comment: FeedComment) {
    setError('')
    try {
      const result = await api<{ liked: boolean; likeCount: number }>(`/portal/feed/comments/${comment.id}/like`, { method: 'POST' })
      setComments((all) => all.map((c) => (c.id === comment.id ? { ...c, likedByMe: result.liked, likeCount: result.likeCount } : c)))
    } catch (caught) {
      setError(errorText(caught))
    }
  }

  async function loadMore() {
    setError('')
    try {
      const next = fullPage + 1
      const result = await api<Page<FeedComment>>(`/portal/feed/${post.id}/comments?page=${next}&pageSize=10`)
      // Bình luận vừa gửi có thể đã nằm sẵn trên màn: bỏ bản trùng.
      setComments(next === 1 ? result.items : [...comments, ...result.items.filter((item) => comments.every((c) => c.id !== item.id))])
      setFullPage(next)
      setHasMore(next * result.pageSize < result.total)
    } catch (caught) {
      setError(errorText(caught))
    }
  }

  async function send(event: FormEvent, text: string, parentId?: string) {
    event.preventDefault()
    if (busy || text.trim() === '') return
    setBusy(true)
    setError('')
    try {
      const created = await api<FeedComment>(`/portal/feed/${post.id}/comments`, {
        method: 'POST',
        body: { body: text, ...(parentId ? { parentId } : {}) },
      })
      setComments([...comments, created])
      setCommentCount(commentCount + 1)
      if (parentId) {
        setReplyTo(null)
        setReplyDraft('')
      } else setDraft('')
    } catch (caught) {
      setError(errorText(caught))
    } finally {
      setBusy(false)
    }
  }

  const archive = {
    title: 'Lưu trữ bài viết?',
    description: 'Bài sẽ biến khỏi bảng tin của mọi người. Dữ liệu vẫn được giữ lại.',
    confirmLabel: 'Lưu trữ',
    run: async () => {
      await api(`/portal/feed/${post.id}/archive`, { method: 'POST' })
      onChanged()
    },
  }
  const pin = {
    title: post.pinned ? 'Bỏ ghim bài viết?' : 'Ghim bài viết?',
    description: post.pinned ? 'Bài sẽ trở về đúng vị trí theo thời gian.' : 'Bài sẽ nằm trên đầu bảng tin. Mỗi phạm vi ghim tối đa 3 bài.',
    confirmLabel: post.pinned ? 'Bỏ ghim' : 'Ghim',
    run: async () => {
      await api(`/portal/feed/${post.id}/${post.pinned ? 'unpin' : 'pin'}`, { method: 'POST' })
      onChanged()
    },
  }
  const hasMenu = post.canArchive || post.canPin
  const hideComment = (comment: FeedComment): Action => ({
    title: 'Ẩn bình luận?',
    description: `Bình luận của ${comment.author.name} sẽ không còn hiện với mọi người.`,
    confirmLabel: 'Ẩn',
    run: async () => {
      await api(`/portal/feed/comments/${comment.id}/hide`, { method: 'POST' })
      // Ẩn bình luận gốc thì các trả lời của nó cũng ẩn theo.
      const rest = comments.filter((c) => c.id !== comment.id && c.parentId !== comment.id)
      setComments(rest)
      setCommentCount(commentCount - (comments.length - rest.length))
    },
  })

  const roots = comments.filter((c) => !c.parentId)
  const repliesOf = (id: string) => comments.filter((c) => c.parentId === id)
  const scope = post.audience === 'ALL' ? 'Toàn CLB' : `${post.department?.name ?? 'Ban'} · chỉ thành viên ban`
  const linkButton = 'font-bold text-apc-blue hover:underline'

  const renderComment = (comment: FeedComment, isReply: boolean): ReactNode => (
    <li key={comment.id} className="flex gap-2.5">
      <PersonAvatar name={comment.author.name} src={comment.author.avatarUrl} size={isReply ? 28 : 34} />
      <div className="min-w-0 flex-1">
        <div className="inline-block max-w-full rounded-xl bg-[#EEF3F9] px-3 py-2">
          <p className="flex flex-wrap items-center gap-x-1.5 text-[15px] font-extrabold">
            {comment.author.name}
            <RoleChip author={comment.author} />
          </p>
          <p className="whitespace-pre-wrap break-words text-[15px]">{comment.body}</p>
        </div>
        <p className="mt-0.5 flex flex-wrap items-center gap-x-1 pl-1.5 text-[13px] text-muted">
          <span title={formatDateTime(comment.createdAt)}>{timeAgo(comment.createdAt)}</span> ·
          <button
            type="button"
            className={linkButton}
            aria-pressed={comment.likedByMe}
            aria-label={`Thích bình luận của ${comment.author.name}`}
            onClick={() => toggleCommentLike(comment)}
          >
            {comment.likedByMe ? 'Đã thích' : 'Thích'}
          </button>
          {comment.likeCount > 0 && <span>({comment.likeCount})</span>} ·
          <button
            type="button"
            className={linkButton}
            aria-label={`Trả lời bình luận của ${comment.author.name}`}
            onClick={() => {
              setReplyTo(comment)
              setReplyDraft('')
            }}
          >
            Trả lời
          </button>
          {comment.canHide && (
            <>
              ·
              <button type="button" className="hover:text-apc-red" aria-label={`Ẩn bình luận của ${comment.author.name}`} onClick={() => setAction(hideComment(comment))}>
                Ẩn
              </button>
            </>
          )}
        </p>
        {!isReply && (
          <ul className="mt-2 grid gap-2 empty:hidden">
            {repliesOf(comment.id).map((reply) => renderComment(reply, true))}
            {replyTo && (replyTo.id === comment.id || replyTo.parentId === comment.id) && (
              <li className="flex items-center gap-2.5">
                <PersonAvatar name={user?.fullName ?? '?'} size={28} />
                <form className="flex-1" onSubmit={(event) => send(event, replyDraft, comment.id)}>
                  <input
                    autoFocus
                    aria-label={`Trả lời ${replyTo.author.name}`}
                    className="portal-round !min-h-9 !rounded-[18px] text-[15px]"
                    placeholder={`Trả lời ${replyTo.author.name}…`}
                    maxLength={COMMENT_MAX}
                    value={replyDraft}
                    onChange={(event) => setReplyDraft(event.target.value)}
                    onKeyDown={(event) => event.key === 'Escape' && setReplyTo(null)}
                  />
                </form>
              </li>
            )}
          </ul>
        )}
      </div>
    </li>
  )

  return (
    <article className="portal-card overflow-hidden">
      {post.pinned && (
        <p className="px-4 pt-3">
          <span className="rounded-md bg-apc-gold px-2 py-px text-[13px] font-extrabold text-ink">Bài ghim</span>
        </p>
      )}
      <header className="flex items-center gap-2.5 px-4 pt-3.5">
        <PersonAvatar name={post.author.name} src={post.author.avatarUrl} size={44} />
        <div className="min-w-0 flex-1">
          <p className="flex flex-wrap items-center gap-1.5 font-extrabold">
            {post.author.name}
            <RoleChip author={post.author} />
          </p>
          <p className="text-[14px] text-muted">
            {scope} · <span title={formatDateTime(post.createdAt)}>{timeAgo(post.createdAt)}</span>
          </p>
        </div>
        {hasMenu && (
          <div className="relative self-start">
            <button type="button" className="grid h-10 w-10 place-items-center rounded-lg hover:bg-soft" aria-label="Thao tác" aria-expanded={menu} onClick={() => setMenu(!menu)}>
              <Icon name="more_horiz" />
            </button>
            {menu && (
              <ul className="absolute right-0 z-10 mt-1 w-40 rounded-lg border border-[#9FB0C6] bg-paper p-1">
                {post.canArchive && (
                  <li>
                    <MenuItem
                      onClick={() => {
                        setMenu(false)
                        setAction(archive)
                      }}
                    >
                      Lưu trữ
                    </MenuItem>
                  </li>
                )}
                {post.canPin && (
                  <li>
                    <MenuItem
                      onClick={() => {
                        setMenu(false)
                        setAction(pin)
                      }}
                    >
                      {post.pinned ? 'Bỏ ghim' : 'Ghim'}
                    </MenuItem>
                  </li>
                )}
              </ul>
            )}
          </div>
        )}
      </header>

      <p className="whitespace-pre-wrap break-words px-4 pb-3 pt-2.5">{post.body}</p>
      {post.imageUrl && <img src={post.imageUrl} alt="Ảnh đính kèm bài viết" className="aspect-video w-full bg-[#DCE9FA] object-cover" />}

      <div className="flex justify-between px-4 py-2.5 text-[14px] text-muted">
        <span>{likeCount} lượt thích</span>
        <span>{commentCount} bình luận</span>
      </div>
      <div className="flex gap-1 border-y border-[var(--line)] px-2.5">
        <button
          type="button"
          className={`inline-flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-lg px-3.5 font-bold hover:bg-soft ${liked ? 'text-apc-blue' : 'text-ink'}`}
          aria-pressed={liked}
          aria-label="Thích bài viết"
          onClick={toggleLike}
        >
          {ICON_LIKE} Thích
        </button>
        <button type="button" className="inline-flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-lg px-3.5 font-bold text-ink hover:bg-soft" onClick={() => input.current?.focus()}>
          {ICON_COMMENT} Bình luận
        </button>
      </div>

      {roots.length > 0 && <ul className="grid gap-2.5 px-4 pb-1 pt-3">{roots.map((comment) => renderComment(comment, false))}</ul>}
      {(hasMore || (fullPage === 0 && commentCount > comments.length)) && (
        <button type="button" className="mx-4 mt-2 block text-[14px] font-bold text-apc-blue hover:underline" onClick={loadMore}>
          {fullPage === 0 ? 'Xem tất cả bình luận' : 'Tải thêm bình luận'}
        </button>
      )}

      <form onSubmit={(event) => send(event, draft)} className="flex items-center gap-2.5 px-4 pb-3.5 pt-2">
        <PersonAvatar name={user?.fullName ?? '?'} size={34} />
        <input
          ref={input}
          aria-label="Viết bình luận"
          className="portal-round !min-h-10 !rounded-[20px] !px-3.5"
          placeholder="Viết bình luận…"
          maxLength={COMMENT_MAX}
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
        />
      </form>
      {error && (
        <p role="alert" className="admin-note admin-note-red mx-4 mb-3.5">
          {error}
        </p>
      )}
      <ConfirmDialog
        open={action !== null}
        title={action?.title ?? ''}
        description={action?.description ?? ''}
        confirmLabel={action?.confirmLabel ?? ''}
        reason="none"
        onConfirm={async () => {
          await action?.run()
          setAction(null)
        }}
        onClose={() => setAction(null)}
      />
    </article>
  )
}

function MenuItem({ onClick, children }: { onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" className="block w-full rounded px-3 py-2 text-left text-[15px] hover:bg-soft" onClick={onClick}>
      {children}
    </button>
  )
}
