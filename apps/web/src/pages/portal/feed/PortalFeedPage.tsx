import { type FormEvent, useState } from 'react'
import { Link } from 'react-router-dom'

import { AdminPanel } from '../../../components/AdminPanel'
import { AsyncState } from '../../../components/AsyncState'
import { Button } from '../../../components/Button'
import { ConfirmDialog } from '../../../components/ConfirmDialog'
import { inputClass } from '../../../components/formClass'
import { Icon } from '../../../components/Icon'
import { Pagination } from '../../../components/Pagination'
import { Seo } from '../../../components/Seo'
import { useApi } from '../../../hooks/useApi'
import { useAuth } from '../../../hooks/useAuth'
import { api, ApiError, type Page } from '../../../lib/api'
import { hasRole } from '../../../lib/auth'
import { formatDateTime } from '../../../lib/format'
import type { AboutData } from '../../about/types'
import type { PortalEventListItem } from '../events/types'
import type { FeedAuthor, FeedComment, FeedPost } from './types'

const PAGE_SIZE = 10
const POST_MAX = 2000
const COMMENT_MAX = 500
const ROLE_LABEL = { BOARD: 'Ban Chủ nhiệm', DEPARTMENT_MANAGER: 'Trưởng ban' } as const

const errorText = (error: unknown) => (error instanceof ApiError ? error.message : 'Đã có lỗi xảy ra. Vui lòng thử lại.')

/** Bảng tin thành viên (docs/09-feed.md): bài của Ban Chủ nhiệm/trưởng ban, thích và bình luận. */
export function PortalFeedPage() {
  const { user } = useAuth()
  const [page, setPage] = useState(1)
  const feed = useApi<Page<FeedPost>>(`/portal/feed?page=${page}&pageSize=${PAGE_SIZE}`)
  const events = useApi<Page<PortalEventListItem>>('/portal/events?page=1&pageSize=3')
  const canPost = hasRole(user, 'BOARD') || hasRole(user, 'DEPARTMENT_MANAGER')

  const items = feed.data?.items ?? []
  const total = feed.data?.total ?? 0
  const empty = !feed.loading && !feed.error && items.length === 0

  return (
    <main className="mx-auto grid w-full max-w-[1040px] gap-4 lg:grid-cols-[minmax(0,680px)_300px]">
      <Seo title="Bảng tin — APC Portal" robots="noindex, nofollow" path="/portal/feed" />
      <h1 className="sr-only">Bảng tin</h1>
      <div className="flex min-w-0 flex-col gap-3">
        {canPost && (
          <Composer
            onPosted={() => {
              setPage(1)
              feed.reload()
            }}
          />
        )}
        <AsyncState
          loading={feed.loading}
          error={feed.error}
          empty={empty}
          emptyText="Chưa có bài nào. Khi Ban Chủ nhiệm hoặc trưởng ban đăng, bài sẽ hiện ở đây."
          onRetry={feed.reload}
        >
          {items.map((post) => (
            <PostCard key={post.id} post={post} onChanged={feed.reload} />
          ))}
          <Pagination currentPage={page} totalPages={Math.max(1, Math.ceil(total / PAGE_SIZE))} onPageChange={setPage} />
        </AsyncState>
      </div>
      <aside className="hidden min-w-0 lg:block" aria-label="Sự kiện sắp tới">
        <AdminPanel>
          <h2 className="admin-h2">Sự kiện sắp tới</h2>
          <div className="admin-body flex flex-col gap-3">
            {events.loading && <p className="text-muted">Đang tải…</p>}
            {events.error && <p className="text-muted">Không tải được sự kiện.</p>}
            {!events.loading && !events.error && (events.data?.items.length ?? 0) === 0 && (
              <p className="text-muted">Chưa có sự kiện sắp tới.</p>
            )}
            {events.data?.items.map((event) => (
              <div key={event.id}>
                <Link to={`/portal/events/${event.id}`} className="font-bold">
                  {event.title}
                </Link>
                <div className="text-[14px] text-muted">{formatDateTime(event.startAt)}</div>
              </div>
            ))}
            <Link to="/portal/events" className="text-[14px] font-bold">
              Xem tất cả sự kiện
            </Link>
          </div>
        </AdminPanel>
      </aside>
    </main>
  )
}

function Composer({ onPosted }: { onPosted: () => void }) {
  const { user } = useAuth()
  const board = hasRole(user, 'BOARD')
  const about = useApi<AboutData>('/public/about')
  const managed = new Set(user?.roles.flatMap((r) => (r.role === 'DEPARTMENT_MANAGER' && r.departmentId ? [r.departmentId] : [])))
  const departments = (about.data?.departments ?? []).filter((d) => board || managed.has(d.id))
  const [target, setTarget] = useState(board ? 'ALL' : '')
  const [body, setBody] = useState('')
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')
  const value = target || departments[0]?.id || ''

  async function submit(event: FormEvent) {
    event.preventDefault()
    setPending(true)
    setError('')
    try {
      await api('/portal/feed', {
        method: 'POST',
        body: value === 'ALL' ? { audience: 'ALL', body } : { audience: 'DEPARTMENT', departmentId: value, body },
      })
      setBody('')
      onPosted()
    } catch (caught) {
      setError(errorText(caught))
    } finally {
      setPending(false)
    }
  }

  return (
    <AdminPanel>
      <form onSubmit={submit} className="admin-body flex flex-col gap-2">
        <label className="sr-only" htmlFor="feed-body">
          Nội dung bài
        </label>
        <textarea
          id="feed-body"
          className={`${inputClass} min-h-24 resize-y`}
          placeholder="Viết gì đó cho CLB…"
          maxLength={POST_MAX}
          value={body}
          onChange={(event) => setBody(event.target.value)}
        />
        <div className="flex flex-wrap items-center gap-2">
          <label className="flex items-center gap-2 text-[14px] text-muted">
            Gửi tới
            <select className="field" value={value} onChange={(event) => setTarget(event.target.value)}>
              {board && <option value="ALL">Toàn CLB</option>}
              {departments.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </select>
          </label>
          <span className="text-[13px] text-muted">
            {body.length}/{POST_MAX}
          </span>
          <Button type="submit" className="ml-auto" disabled={pending || body.trim() === '' || value === ''}>
            Đăng
          </Button>
        </div>
        {error && (
          <p role="alert" className="admin-note admin-note-red">
            {error}
          </p>
        )}
      </form>
    </AdminPanel>
  )
}

function AuthorLine({ author, children }: { author: FeedAuthor; children?: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
      <span className="font-bold">{author.name}</span>
      {author.role && <span className="admin-badge">{ROLE_LABEL[author.role]}</span>}
      {children}
    </div>
  )
}

type Action = { title: string; description: string; confirmLabel: string; run: () => Promise<void> }

function PostCard({ post, onChanged }: { post: FeedPost; onChanged: () => void }) {
  const [liked, setLiked] = useState(post.likedByMe)
  const [likeCount, setLikeCount] = useState(post.likeCount)
  const [commentCount, setCommentCount] = useState(post.commentCount)
  const [comments, setComments] = useState<FeedComment[]>(post.latestComments)
  const [fullPage, setFullPage] = useState(0) // 0 = mới hiện 2 bình luận gần nhất; n = đã tải tới trang n
  const [hasMore, setHasMore] = useState(post.commentCount > post.latestComments.length)
  const [draft, setDraft] = useState('')
  const [error, setError] = useState('')
  const [menu, setMenu] = useState(false)
  const [action, setAction] = useState<Action | null>(null)
  const [busy, setBusy] = useState(false)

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

  async function loadMore() {
    setError('')
    try {
      const next = fullPage + 1
      const result = await api<Page<FeedComment>>(`/portal/feed/${post.id}/comments?page=${next}&pageSize=10`)
      setComments(next === 1 ? result.items : [...comments, ...result.items])
      setFullPage(next)
      setHasMore(next * result.pageSize < result.total)
    } catch (caught) {
      setError(errorText(caught))
    }
  }

  async function sendComment(event: FormEvent) {
    event.preventDefault()
    setBusy(true)
    setError('')
    try {
      const created = await api<FeedComment>(`/portal/feed/${post.id}/comments`, { method: 'POST', body: { body: draft } })
      setComments([...comments, created])
      setCommentCount(commentCount + 1)
      setDraft('')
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
      setComments(comments.filter((c) => c.id !== comment.id))
      setCommentCount(commentCount - 1)
    },
  })

  return (
    <article className="admin-panel rounded-lg">
      <div className="admin-body flex flex-col gap-3">
        <header className="flex items-start gap-2">
          <div className="min-w-0 flex-1">
            <AuthorLine author={post.author}>
              <span className="text-[14px] text-muted">
                {post.audience === 'ALL' ? 'Toàn CLB' : post.department?.name} · {formatDateTime(post.createdAt)}
              </span>
              {post.pinned && (
                <span className="inline-flex items-center gap-1 text-[14px] font-bold text-apc-gold-deep">
                  <Icon name="push_pin" className="text-[16px]" /> Đã ghim
                </span>
              )}
            </AuthorLine>
          </div>
          {hasMenu && (
            <div className="relative">
              <button
                type="button"
                className="grid h-9 w-9 place-items-center rounded-md hover:bg-soft"
                aria-label="Thao tác"
                aria-expanded={menu}
                onClick={() => setMenu(!menu)}
              >
                <Icon name="more_horiz" />
              </button>
              {menu && (
                <ul className="absolute right-0 z-10 mt-1 w-40 rounded-md bg-paper p-1 shadow-[inset_0_0_0_1px_#d5dde8]">
                  {post.canArchive && (
                    <li>
                      <MenuItem onClick={() => { setMenu(false); setAction(archive) }}>Lưu trữ</MenuItem>
                    </li>
                  )}
                  {post.canPin && (
                    <li>
                      <MenuItem onClick={() => { setMenu(false); setAction(pin) }}>{post.pinned ? 'Bỏ ghim' : 'Ghim'}</MenuItem>
                    </li>
                  )}
                </ul>
              )}
            </div>
          )}
        </header>

        <p className="whitespace-pre-wrap break-words">{post.body}</p>

        <div className="flex gap-4 border-t border-[#d5dde8] pt-2 text-[15px]">
          <button type="button" className="inline-flex items-center gap-1 font-bold" aria-pressed={liked} onClick={toggleLike}>
            <Icon name={liked ? 'favorite' : 'favorite_border'} className={`text-[20px] ${liked ? 'text-apc-red' : ''}`} />
            Thích · {likeCount}
          </button>
          <span className="inline-flex items-center gap-1 font-bold">
            <Icon name="chat_bubble" className="text-[20px]" /> Bình luận · {commentCount}
          </span>
        </div>

        {comments.length > 0 && (
          <ul className="flex flex-col gap-2">
            {comments.map((comment) => (
              <li key={comment.id} className="rounded-md bg-soft px-3 py-2">
                <AuthorLine author={comment.author}>
                  <span className="text-[13px] text-muted">{formatDateTime(comment.createdAt)}</span>
                  {comment.canHide && (
                    <button type="button" className="ml-auto text-[13px] text-muted hover:text-apc-red" onClick={() => setAction(hideComment(comment))}>
                      Ẩn
                    </button>
                  )}
                </AuthorLine>
                <p className="whitespace-pre-wrap break-words text-[15px]">{comment.body}</p>
              </li>
            ))}
          </ul>
        )}
        {(hasMore || (fullPage === 0 && commentCount > comments.length)) && (
          <button type="button" className="self-start text-[14px] font-bold text-apc-blue" onClick={loadMore}>
            {fullPage === 0 ? 'Xem tất cả bình luận' : 'Tải thêm bình luận'}
          </button>
        )}

        <form onSubmit={sendComment} className="flex gap-2">
          <label className="sr-only" htmlFor={`c-${post.id}`}>
            Viết bình luận
          </label>
          <input
            id={`c-${post.id}`}
            className="field min-w-0 flex-1"
            placeholder="Viết bình luận…"
            maxLength={COMMENT_MAX}
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
          />
          <Button type="submit" variant="outline" disabled={busy || draft.trim() === ''}>
            Gửi
          </Button>
        </form>
        {error && (
          <p role="alert" className="admin-note admin-note-red">
            {error}
          </p>
        )}
      </div>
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

function MenuItem({ onClick, children }: { onClick: () => void; children: React.ReactNode }) {
  return (
    <button type="button" className="block w-full rounded px-3 py-2 text-left text-[15px] hover:bg-soft" onClick={onClick}>
      {children}
    </button>
  )
}
