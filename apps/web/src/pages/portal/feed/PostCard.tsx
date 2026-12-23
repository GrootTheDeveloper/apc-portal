import { type FormEvent, type ReactNode, useContext, useEffect, useRef, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'

import { type ActionItem, ActionMenu } from '../../../components/ActionMenu'
import { buttonClass } from '../../../components/buttonClass'
import { ConfirmDialog } from '../../../components/ConfirmDialog'
import { CopyMessage } from '../../../components/CopyMessage'
import { Icon } from '../../../components/Icon'
import { PersonAvatar } from '../../../components/PersonAvatar'
import { useAuth } from '../../../hooks/useAuth'
import { useKept } from '../../../hooks/useKept'
import { useToast } from '../../../hooks/useToast'
import { MyProfileContext } from '../../../layouts/myProfile'
import { api, ApiError, type Page } from '../../../lib/api'
import { formatDateTime } from '../../../lib/format'
import { uploadedImage } from '../../../lib/image'
import { eventLine } from '../../../lib/when'
import { copyText } from '../../../lib/zalo'
import { PostDialog } from './PostDialog'
import { SEAT_LABELS } from './seats'
import { departmentLabel, shortName } from './text'
import { timeAgo } from './time'
import type { FeedAuthor, FeedComment, FeedPost, SeatEvent } from './types'

const COMMENT_MAX = 500

const errorText = (error: unknown) => (error instanceof ApiError ? error.message : 'Tụi mình chưa làm được việc này. Bạn thử lại giúp nhé.')

/** "Hôm qua" đứng giữa câu thì thành "hôm qua". */
const lowerFirst = (text: string) => text.charAt(0).toLowerCase() + text.slice(1)

const postLink = (id: string) => `${window.location.origin}/portal/feed?post=${id}`

function RoleChip({ author }: { author: FeedAuthor }) {
  if (!author.roleLabel) return null
  return <span className="rounded-[7px] bg-apc-blue-pale px-2 py-px text-[14px] sm:whitespace-nowrap font-extrabold text-[#0B4A94]">{author.roleLabel}</span>
}

const Heart = ({ filled, className }: { filled: boolean; className: string }) => (
  <Icon name="favorite" className={`${className} ${filled ? "[font-variation-settings:'FILL'_1]" : ''}`} />
)

/** Dòng thay cho bài hoặc bình luận đã ẩn, chỉ người hiện lại được mới nhận. */
function HiddenRow({ text, onRestore }: { text: string; onRestore: () => Promise<void> }) {
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')
  async function restore() {
    setPending(true)
    setError('')
    try {
      await onRestore()
    } catch (caught) {
      setError(errorText(caught))
      setPending(false)
    }
  }
  return (
    <div className="rounded-xl border border-dashed border-[#9FB0C6] px-3.5 py-1 text-[15px] text-muted">
      <div className="flex min-h-11 items-center gap-2.5">
        <Icon name="visibility_off" className="text-[21px]" />
        <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">{text}</span>
        <button type="button" disabled={pending} className="min-h-11 whitespace-nowrap font-extrabold text-apc-blue underline disabled:opacity-60" onClick={restore}>
          Hiện lại
        </button>
      </div>
      {error && (
        <p role="alert" className="pb-1.5 font-bold text-apc-red-deep">
          {error}
        </p>
      )}
    </div>
  )
}

/** Sự kiện đi kèm bài: giữ chỗ được ngay tại đây khi còn mở, không thì nói vì sao. */
function EventBlock({ event }: { event: SeatEvent }) {
  const navigate = useNavigate()
  const toast = useToast()
  const [state, setState] = useState(event.state)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')
  const to = `/portal/events/${event.id}`

  async function register() {
    setPending(true)
    setError('')
    try {
      await api(`/portal/events/${event.id}/registrations`, { method: 'POST' })
      setState('registered')
      toast('Bạn có chỗ rồi, hẹn gặp bạn nhé')
    } catch (caught) {
      // Sự kiện cần trả lời thêm thì sang trang sự kiện để điền.
      if (caught instanceof ApiError && caught.status === 422) return navigate(to)
      setError(errorText(caught))
    } finally {
      setPending(false)
    }
  }

  return (
    <div className="bg-soft px-4 py-3">
      <div className="flex items-center gap-3">
        <Link to={to} className="tap min-w-0 flex-1 leading-snug text-ink no-underline hover:text-ink">
          <b className="font-extrabold hover:underline">{event.title}</b>
          <span className="block text-[14.5px] text-muted">{eventLine(event)}</span>
        </Link>
        {state === 'open' ? (
          <button type="button" disabled={pending} onClick={register} className="min-h-11 shrink-0 rounded-[9px] bg-apc-red px-4 text-[15.5px] font-extrabold text-paper hover:bg-apc-red-deep disabled:opacity-60">
            {pending ? 'Đang giữ…' : 'Giữ chỗ'}
          </button>
        ) : (
          <span className="shrink-0 text-right text-[14.5px] font-extrabold text-[#0B4A94]">{SEAT_LABELS[state]}</span>
        )}
      </div>
      {error && (
        <p role="alert" className="mt-1.5 text-[15px] font-bold text-apc-red-deep">
          {error}
        </p>
      )}
    </div>
  )
}

type Action = { title: string; description: string; confirmLabel: string; confirmIcon: string; cancelLabel: string; danger?: boolean; commentId?: string; run: () => Promise<void> }

/** `expanded`: xem riêng một bài, hiện đủ bình luận. */
export function PostCard({ post, onChanged, expanded = false }: { post: FeedPost; onChanged: () => void; expanded?: boolean }) {
  const { user } = useAuth()
  const myAvatar = useContext(MyProfileContext)?.avatarUrl
  const toast = useToast()
  const [liked, setLiked] = useState(post.likedByMe)
  const [likeCount, setLikeCount] = useState(post.likeCount)
  const [commentCount, setCommentCount] = useState(post.commentCount)
  const [comments, setComments] = useState<FeedComment[]>(post.latestComments)
  const [fullPage, setFullPage] = useState(0) // 0 = mới hiện vài bình luận gần nhất; n = đã tải tới trang n
  const more = post.commentCount > post.latestComments.filter((c) => !c.hidden).length
  const [hasMore, setHasMore] = useState(more)
  /** Điện thoại: bình luận gập lại, chạm mới mở. Máy tính luôn hiện. */
  const [open, setOpen] = useKept(`bình luận ${post.id}`, expanded)
  const [draft, setDraft] = useState('')
  const [replyTo, setReplyTo] = useState<FeedComment | null>(null)
  const [replyDraft, setReplyDraft] = useState('')
  /** nút Trả lời vừa bấm, để ô trả lời đóng thì tiêu điểm quay về */
  const replyButton = useRef<HTMLButtonElement>(null)
  const [error, setError] = useState('')
  const [action, setAction] = useState<Action | null>(null)
  const [editing, setEditing] = useState(false)
  const [manualCopy, setManualCopy] = useState('')
  const [busy, setBusy] = useState(false)
  /** đang lưu lượt thích; tách khỏi `busy` để vẫn gửi được bình luận ngay sau đó */
  const liking = useRef(false)
  const input = useRef<HTMLInputElement>(null)
  /** đổi ở mỗi lần bấm link, kể cả link về đúng trang đang mở */
  const { key: visit } = useLocation()

  // Bài vừa tải lại: số và bình luận đổi theo, trừ khi đang mở cả danh sách bình luận.
  const [seen, setSeen] = useState(post)
  if (seen !== post) {
    setSeen(post)
    setLiked(post.likedByMe)
    setLikeCount(post.likeCount)
    setCommentCount(post.commentCount)
    if (fullPage === 0) {
      setComments(post.latestComments)
      setHasMore(more)
    }
  }

  /** Chạy một việc, lỗi thì báo ngay dưới bài. */
  async function attempt(run: () => Promise<void>) {
    setError('')
    try {
      await run()
    } catch (caught) {
      setError(errorText(caught))
    }
  }

  const toggleLike = () =>
    attempt(async () => {
      if (liking.current) return
      liking.current = true
      setLiked(!liked)
      setLikeCount(likeCount + (liked ? -1 : 1))
      try {
        const result = await api<{ liked: boolean; likeCount: number }>(`/portal/feed/${post.id}/like`, { body: { liked: !liked } })
        setLiked(result.liked)
        setLikeCount(result.likeCount)
      } catch (caught) {
        setLiked(liked)
        setLikeCount(likeCount)
        throw caught
      } finally {
        liking.current = false
      }
    })

  const toggleCommentLike = (comment: FeedComment) =>
    attempt(async () => {
      const result = await api<{ liked: boolean; likeCount: number }>(`/portal/feed/comments/${comment.id}/like`, { body: { liked: !comment.likedByMe } })
      setComments((all) => all.map((c) => (c.id === comment.id ? { ...c, likedByMe: result.liked, likeCount: result.likeCount } : c)))
    })

  /** Tải bình luận từ cũ tới mới; `next` = 1 là tải lại từ đầu. */
  async function loadComments(next: number) {
    const result = await api<Page<FeedComment>>(`/portal/feed/${post.id}/comments?page=${next}&pageSize=50`)
    // Bình luận vừa gửi có thể đã nằm sẵn trên màn: bỏ bản trùng.
    setComments((current) => (next === 1 ? result.items : [...current, ...result.items.filter((item) => current.every((c) => c.id !== item.id))]))
    setFullPage(next)
    setHasMore(next * result.pageSize < result.total)
    if (result.total <= result.pageSize) setCommentCount(result.items.filter((c) => !c.hidden).length)
  }

  // Mở riêng một bài (từ chuông, từ link): cần thấy cả bình luận cũ, không chỉ vài cái mới nhất. Đang mở sẵn bài đó mà bấm
  // chuông thì tải lại, để thấy câu vừa được báo.
  useEffect(() => {
    // oxlint-disable-next-line react/set-state-in-effect -- tải dữ liệu lần đầu cho bài đang mở riêng
    if (expanded && !post.hidden) void attempt(() => loadComments(1))
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- chỉ chạy khi mở bài khác hoặc bấm lại link của bài
  }, [expanded, post.id, post.hidden, visit])

  function closeReply() {
    setReplyTo(null)
    setReplyDraft('')
    replyButton.current?.focus()
  }

  async function send(event: FormEvent, text: string, parentId?: string) {
    event.preventDefault()
    if (busy || text.trim() === '') return
    setBusy(true)
    await attempt(async () => {
      const created = await api<FeedComment>(`/portal/feed/${post.id}/comments`, { method: 'POST', body: { body: text, ...(parentId ? { parentId } : {}) } })
      setComments((all) => [...all, created])
      setCommentCount((count) => count + 1)
      if (parentId) closeReply()
      else setDraft('')
    })
    setBusy(false)
  }

  async function copy(text: string, done: string) {
    if (await copyText(text)) toast(done)
    else setManualCopy(text)
  }
  const message = [post.body, ...(post.event ? [`${post.event.title}: ${eventLine(post.event)}`] : []), postLink(post.id)].join('\n')

  const change = (path: string) => api(`/portal/feed/${post.id}/${path}`, { method: 'POST' })
  const hidePost: Action = {
    title: 'Bạn muốn ẩn bài này?',
    description: 'Mọi người sẽ không còn thấy bài này nữa, nhưng bạn có thể hiện lại bất cứ lúc nào.',
    confirmLabel: 'Ẩn bài',
    confirmIcon: 'visibility_off',
    cancelLabel: 'Giữ lại bài',
    run: async () => {
      await change('hide')
      onChanged()
    },
  }
  const archivePost: Action = {
    title: 'Bạn muốn xóa bài này?',
    description: 'Bài và các bình luận sẽ biến khỏi Bảng tin của mọi người, bạn không tự hiện lại được. Nếu chỉ muốn cất tạm, bạn chọn Ẩn bài nhé.',
    confirmLabel: 'Xóa bài',
    confirmIcon: 'delete',
    cancelLabel: 'Giữ lại bài',
    danger: true,
    run: async () => {
      await change('archive')
      toast('Đã xóa bài')
      onChanged()
    },
  }
  const hideComment = (comment: FeedComment): Action => ({
    title: `Bạn muốn ẩn bình luận của ${shortName(comment.author.name)}?`,
    description: 'Mọi người sẽ không còn thấy bình luận này nữa, nhưng bạn có thể hiện lại bất cứ lúc nào.',
    confirmLabel: 'Ẩn bình luận',
    confirmIcon: 'visibility_off',
    cancelLabel: 'Giữ lại bình luận',
    commentId: comment.id,
    run: async () => {
      await api(`/portal/feed/comments/${comment.id}/hide`, { method: 'POST' })
      // Ẩn bình luận gốc thì các trả lời của nó cũng ẩn theo.
      const rest = comments.filter((c) => c.parentId !== comment.id).map((c) => (c.id === comment.id ? { ...c, hidden: true, body: '' } : c))
      setComments(rest)
      const visible = (all: FeedComment[]) => all.filter((c) => !c.hidden).length
      setCommentCount(commentCount - visible(comments) + visible(rest))
    },
  })
  const items: ActionItem[] = [
    ...(post.canEdit ? [{ label: 'Sửa bài', icon: 'edit', onClick: () => setEditing(true) }] : []),
    ...(post.canPin
      ? [
          {
            label: post.pinned ? 'Bỏ ghim' : 'Ghim lên đầu',
            icon: 'push_pin',
            onClick: () =>
              void attempt(async () => {
                await change(post.pinned ? 'unpin' : 'pin')
                toast(post.pinned ? 'Đã bỏ ghim' : 'Đã ghim bài lên đầu')
                onChanged()
              }),
          },
        ]
      : []),
    { label: 'Chép link', icon: 'link', onClick: () => void copy(postLink(post.id), 'Đã chép link bài') },
    ...(post.canArchive
      ? [
          { label: 'Ẩn bài', icon: 'visibility_off', onClick: () => setAction(hidePost) },
          { label: 'Xóa bài', icon: 'delete', danger: true, onClick: () => setAction(archivePost) },
        ]
      : []),
  ]

  if (post.hidden) {
    return (
      <HiddenRow
        text={`Bài của ${shortName(post.author.name)} đã được ẩn: “${post.body.length > 60 ? `${post.body.slice(0, 60).trimEnd()}…` : post.body}”`}
        onRestore={async () => {
          await change('restore')
          onChanged()
        }}
      />
    )
  }

  const roots = comments.filter((c) => !c.parentId)
  const repliesOf = (id: string) => comments.filter((c) => c.parentId === id)
  const smallButton = 'min-h-11 px-2 font-extrabold hover:underline'

  const renderComment = (comment: FeedComment, isReply: boolean): ReactNode =>
    comment.hidden ? (
      <li key={comment.id} className="py-1">
        <HiddenRow
          text={`Bình luận của ${shortName(comment.author.name)} đã được ẩn`}
          onRestore={async () => {
            await api(`/portal/feed/comments/${comment.id}/restore`, { method: 'POST' })
            await loadComments(1)
          }}
        />
      </li>
    ) : (
      <li key={comment.id} className={`flex gap-2 ${action?.commentId === comment.id ? 'rounded-[13px] outline outline-2 outline-offset-4 outline-apc-blue' : ''}`}>
        <PersonAvatar name={comment.author.name} src={comment.author.avatarUrl} size={isReply ? 28 : 34} />
        <div className="min-w-0 flex-1">
          <div className="inline-block max-w-full rounded-[13px] bg-[#EEF3F9] px-3 py-2 text-[15px]">
            <p className="flex flex-wrap items-center gap-x-1.5 font-extrabold">
              {comment.author.name}
              <RoleChip author={comment.author} />
            </p>
            <p className="whitespace-pre-wrap [overflow-wrap:anywhere]">{comment.body}</p>
          </div>
          <div className="flex flex-wrap items-center pl-1.5 text-[14px] text-muted">
            <span className="mr-1" title={formatDateTime(comment.createdAt)}>
              {timeAgo(comment.createdAt)}
            </span>
            <button
              type="button"
              className={`${smallButton} ${comment.likeCount > 0 ? 'inline-flex items-center gap-1 text-apc-red' : 'text-apc-blue'}`}
              aria-pressed={comment.likedByMe}
              aria-label={`Thích bình luận của ${comment.author.name}`}
              onClick={() => toggleCommentLike(comment)}
            >
              {comment.likeCount > 0 ? (
                <>
                  <Heart filled={comment.likedByMe} className="text-[17px]" />
                  {comment.likeCount}
                </>
              ) : (
                'Thích'
              )}
            </button>
            <button
              type="button"
              className={`${smallButton} text-apc-blue`}
              aria-label={`Trả lời bình luận của ${comment.author.name}`}
              onClick={(event) => {
                replyButton.current = event.currentTarget
                setReplyTo(comment)
                setReplyDraft('')
              }}
            >
              Trả lời
            </button>
            {comment.canHide && (
              <button type="button" className={`${smallButton} hover:text-apc-red-deep`} aria-label={`Ẩn bình luận của ${comment.author.name}`} onClick={() => setAction(hideComment(comment))}>
                Ẩn
              </button>
            )}
          </div>
          {!isReply && (
            <ul className="grid gap-1 empty:hidden">
              {repliesOf(comment.id).map((reply) => renderComment(reply, true))}
              {replyTo && (replyTo.id === comment.id || replyTo.parentId === comment.id) && (
                <li>
                  <CommentForm
                    autoFocus
                    label={`Trả lời ${replyTo.author.name}`}
                    avatarUrl={myAvatar}
                    size={28}
                    value={replyDraft}
                    busy={busy}
                    onChange={setReplyDraft}
                    onSubmit={(event) => void send(event, replyDraft, replyTo.id)}
                    onCancel={closeReply}
                  />
                </li>
              )}
            </ul>
          )}
        </div>
      </li>
    )

  return (
    <article className="portal-card edge-card overflow-hidden rounded-[10px]">
      <header className="flex items-center gap-2.5 px-4 pt-3.5">
        <PersonAvatar name={post.author.name} src={post.author.avatarUrl} size={44} />
        <div className="min-w-0 flex-1">
          <p className="flex flex-wrap items-center gap-x-1.5 font-extrabold leading-snug">
            {post.author.name}
            <RoleChip author={post.author} />
            {post.pinned && <span className="rounded-[7px] bg-apc-gold px-2 py-px text-[14px] text-ink">Quan trọng</span>}
          </p>
          <p className="text-[14.5px] text-muted">
            {post.department ? departmentLabel(post.department.name) : 'Cả CLB'}, <span title={formatDateTime(post.createdAt)}>{lowerFirst(timeAgo(post.createdAt))}</span>
          </p>
        </div>
        <div className="post-menu">
          <ActionMenu compact label={`Việc khác với bài của ${post.author.name}`} items={items} />
        </div>
      </header>

      <p className="whitespace-pre-wrap px-4 pb-3 pt-2.5 [overflow-wrap:anywhere]">{post.body}</p>
      {post.imageUrl && <img loading="lazy" {...uploadedImage(post.imageUrl, '(min-width: 768px) 640px, 100vw')} alt={`Ảnh trong bài của ${post.author.name}`} width={640} height={300} className="h-[170px] w-full bg-apc-blue-pale object-cover sm:h-[300px]" />}
      {post.event && <EventBlock key={`${post.event.id}${post.event.state}`} event={post.event} />}
      {post.news && (
        <div className="flex items-center gap-3 bg-soft px-4 py-3">
          <b className="min-w-0 flex-1 font-extrabold">{post.news.title}</b>
          <Link to={post.news.scope === 'PUBLIC' ? `/news/${post.news.slug}` : `/portal/announcements/${post.news.id}`} className={buttonClass('outline')}>
            Đọc bài
          </Link>
        </div>
      )}

      <div className="px-4 pb-2.5 lg:pb-3">
        <div className="grid grid-cols-3 border-[var(--line)] text-[15.5px] max-sm:-mx-2.5 max-sm:flex max-sm:[&>button]:px-2.5 font-extrabold lg:mt-2.5 lg:border-y">
          <button type="button" className="flex min-h-[46px] items-center justify-center gap-1.5 text-apc-red hover:bg-soft" aria-pressed={liked} aria-label={`Thích bài viết, ${likeCount} lượt thích`} onClick={toggleLike}>
            <Heart filled={liked} className="text-[21px]" />
            {likeCount}
          </button>
          <button
            type="button"
            className="flex min-h-[46px] items-center justify-center gap-1.5 hover:bg-soft"
            aria-label={`Bình luận, đang có ${commentCount}`}
            onClick={() => {
              // Máy tính: bình luận luôn hiện, bấm là vào ô viết. Điện thoại: bấm để mở, bấm nữa để gập.
              if (!open && input.current?.offsetParent) input.current.focus()
              else setOpen(!open)
            }}
          >
            <Icon name="chat_bubble" className="text-[21px]" />
            {commentCount}
          </button>
          <button type="button" className="flex min-h-[46px] items-center justify-center gap-1.5 whitespace-nowrap hover:bg-soft" onClick={() => copy(message, 'Đã chép tin, bạn dán vào nhóm nhé')}>
            <Icon name="content_copy" className="text-[21px]" />
            Chép tin
          </button>
        </div>
        {manualCopy && (
          <div className="mt-3">
            <CopyMessage text={manualCopy} />
          </div>
        )}

        <div className={open ? '' : 'max-lg:hidden'}>
          {roots.length > 0 && <ul className="mt-3 grid gap-1">{roots.map((comment) => renderComment(comment, false))}</ul>}
          {hasMore && (
            <button type="button" className="min-h-11 text-[15px] font-extrabold text-apc-blue hover:underline" onClick={() => attempt(() => loadComments(fullPage + 1))}>
              {fullPage === 0 ? `Xem cả ${commentCount} bình luận` : 'Xem thêm bình luận'}
            </button>
          )}
          <div className="mt-2">
            <CommentForm ref={input} label="Viết bình luận" avatarUrl={myAvatar} size={34} value={draft} busy={busy} onChange={setDraft} onSubmit={(event) => void send(event, draft)} />
          </div>
        </div>
        {error && (
          <p role="alert" className="mt-2.5 rounded-xl bg-apc-red-pale px-3.5 py-2.5 text-[15px] font-bold text-apc-red-deep">
            {error}
          </p>
        )}
      </div>

      {editing && user && (
        <PostDialog
          post={post}
          onClose={() => setEditing(false)}
          onSaved={() => {
            setEditing(false)
            toast('Đã lưu bài')
            onChanged()
          }}
        />
      )}
      <ConfirmDialog
        open={action !== null}
        title={action?.title ?? ''}
        description={action?.description ?? ''}
        confirmLabel={action?.confirmLabel ?? ''}
        confirmIcon={action?.confirmIcon}
        cancelLabel={action?.cancelLabel ?? 'Quay lại'}
        danger={action?.danger ?? false}
        reason="none"
        onConfirm={async () => action?.run()}
        onClose={() => setAction(null)}
        onReload={onChanged}
      />
    </article>
  )
}

type CommentFormProps = {
  ref?: React.Ref<HTMLInputElement>
  label: string
  avatarUrl: string | null | undefined
  size: number
  value: string
  busy: boolean
  autoFocus?: boolean
  onChange: (value: string) => void
  onSubmit: (event: FormEvent) => void
  onCancel?: () => void
}

function CommentForm({ ref, label, avatarUrl, size, value, busy, autoFocus = false, onChange, onSubmit, onCancel }: CommentFormProps) {
  const { user } = useAuth()
  return (
    <form onSubmit={onSubmit} className="flex items-center gap-2">
      <PersonAvatar key={avatarUrl} name={user?.fullName ?? '?'} src={avatarUrl} size={size} />
      <div className="relative min-w-0 flex-1">
        <input
          ref={ref}
          autoFocus={autoFocus}
          aria-label={label}
          className="portal-round !pl-[15px] !pr-[50px]"
          placeholder={label}
          maxLength={COMMENT_MAX}
          enterKeyHint="send"
          value={value}
          onChange={(event) => onChange(event.target.value)}
          onKeyDown={(event) => event.key === 'Escape' && onCancel?.()}
        />
        <button type="submit" disabled={busy || value.trim() === ''} aria-label="Gửi bình luận" className="absolute right-[3px] top-[3px] grid h-[38px] w-[38px] place-items-center rounded-full bg-apc-blue text-paper hover:bg-apc-blue-deep disabled:bg-[#9FB0C6]">
          <Icon name="send" className="text-[19px]" />
        </button>
      </div>
    </form>
  )
}
