import { useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'

import { ActionMenu, type ActionItem } from '../../../components/ActionMenu'
import { AsyncState } from '../../../components/AsyncState'
import { Button } from '../../../components/Button'
import { buttonClass, pillClass } from '../../../components/buttonClass'
import { ConfirmDialog } from '../../../components/ConfirmDialog'
import { Icon } from '../../../components/Icon'
import { ListHead } from '../../../components/ListHead'
import { Pagination } from '../../../components/Pagination'
import { SearchField } from '../../../components/SearchField'
import { YearSelect } from '../../../components/YearSelect'
import { useApi } from '../../../hooks/useApi'
import { useAuth } from '../../../hooks/useAuth'
import { useSchoolYear } from '../../../hooks/useSchoolYear'
import { useToast } from '../../../hooks/useToast'
import { api, ApiError } from '../../../lib/api'
import { yearLabel } from '../../../lib/clubYear'
import { hasRole } from '../../../lib/auth'
import { formatDate } from '../../../lib/format'
import { uploadedImage } from '../../../lib/image'
import { copyText } from '../../../lib/zalo'
import { type AdminPostPage, type AdminPostRow, fileSrc, type PostView, restoreDaysLeft } from './postTypes'

const PAGE_SIZE = 20
const VIEWS: { view: PostView; label: string }[] = [
  { view: 'all', label: 'Tất cả' },
  { view: 'published', label: 'Đã đăng' },
  { view: 'draft', label: 'Nháp' },
  { view: 'review', label: 'Chờ duyệt' },
  { view: 'archived', label: 'Đã cất' },
]

/** Việc gần nhất của bài, ngày của việc đó và nhãn trạng thái. */
function postState(post: AdminPostRow) {
  if (post.status === 'ARCHIVED') return { label: 'Đã cất', tone: 'bg-soft text-muted', did: 'đã cất', at: post.archivedAt ?? post.updatedAt }
  if (post.status === 'PUBLISHED') return { label: 'Đã đăng', tone: 'bg-apc-blue-pale text-[#0B4A94]', did: 'đã đăng', at: post.publishedAt ?? post.updatedAt }
  if (post.submittedAt) return { label: 'Chờ duyệt', tone: 'bg-apc-gold-pale text-[#6B4700]', did: 'đã gửi duyệt', at: post.submittedAt }
  return { label: 'Nháp', tone: 'bg-soft text-muted', did: 'đã sửa', at: post.updatedAt }
}

type RowProps = { post: AdminPostRow; board: boolean; busy: boolean; onAct: (action: 'PIN' | 'UNPIN' | 'RESTORE') => void; onArchive: () => void }

function PostRow({ post, board, busy, onAct, onArchive }: RowProps) {
  const toast = useToast()
  const state = postState(post)
  const archived = post.status === 'ARCHIVED'
  const onWeb = post.status === 'PUBLISHED' && post.scope === 'PUBLIC'
  const editable = post.status === 'DRAFT' || (post.status === 'PUBLISHED' && post.canPublish)
  const edit = `/admin/content/posts/${post.id}`
  const preview = onWeb ? `/news/${post.slug}` : `${edit}/preview`
  const daysLeft = restoreDaysLeft(post.archivedAt)
  const cover = fileSrc(post.thumbnailUrl)

  const menu: ActionItem[] = [
    { label: 'Xem như khách', icon: 'visibility', to: preview },
    ...(onWeb
      ? [
          {
            label: 'Chép link',
            icon: 'link',
            onClick: async () => toast((await copyText(`${window.location.origin}/news/${post.slug}`)) ? 'Đã chép link bài viết' : 'Trình duyệt chưa cho chép. Bạn mở bài rồi chép link trên thanh địa chỉ giúp nhé.'),
          },
        ]
      : []),
    ...(onWeb && board ? [post.pinned ? { label: 'Bỏ ghim khỏi đầu trang tin', icon: 'keep_off', onClick: () => onAct('UNPIN') } : { label: 'Ghim đầu trang tin', icon: 'keep', onClick: () => onAct('PIN') }] : []),
    ...(post.canPublish ? [{ label: 'Cất bài', icon: 'inventory_2', danger: true, onClick: onArchive }] : []),
  ]

  return (
    <li className={`grid grid-cols-[84px_minmax(0,1fr)] items-center gap-x-3.5 gap-y-2.5 rounded-xl border border-[#D5DDE8] p-2.5 md:grid-cols-[112px_minmax(0,1fr)_120px_auto] md:gap-x-4 md:pr-3.5 ${archived ? 'bg-soft' : 'bg-paper'}`}>
      {cover ? (
        <img {...uploadedImage(cover, '140px')} alt="" width={112} height={76} loading="lazy" className="h-16 w-full rounded-[10px] bg-soft object-cover object-[50%_40%] md:h-[76px]" />
      ) : (
        <span className="grid h-16 place-items-center rounded-[10px] bg-soft text-[#9FB0C6] md:h-[76px]">
          <Icon name="image" className="text-[30px]" />
        </span>
      )}
      <div className="min-w-0">
        <h2 className="font-display text-[18px] font-bold leading-[1.2] [overflow-wrap:anywhere] md:text-[20px]">
          <Link to={archived || !editable ? `${edit}/preview` : edit} className="tap mr-2 hover:text-apc-blue hover:underline">
            {post.title}
          </Link>
          {post.pinned && <Mark className="bg-apc-gold text-ink">Đang ghim</Mark>}
          {post.scope === 'INTERNAL' && <Mark className="bg-ink text-paper">Nội bộ</Mark>}
          {post.hasEdits && <Mark className="bg-apc-gold-pale text-[#6B4700]">Có chỗ chưa đưa lên web</Mark>}
        </h2>
        <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[15px] text-muted">
          <span className="rounded-[7px] bg-apc-blue-pale px-[9px] py-0.5 text-[14px] font-extrabold text-[#0B4A94]">{post.category}</span>
          {post.authorName} {state.did} ngày {formatDate(state.at).slice(0, 5)}
        </p>
      </div>
      <p className="max-md:justify-self-start">
        <span className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-[11px] py-[3px] text-[14px] font-extrabold ${state.tone}`}>
          {archived && <Icon name="inventory_2" className="text-[16px]" />}
          {state.label}
        </span>
      </p>
      <div className="flex items-center justify-end gap-2 md:min-w-[176px]">
        {archived ? (
          <>
            <span className="whitespace-nowrap text-[14.5px] font-bold text-muted">{daysLeft > 0 ? `Còn ${daysLeft} ngày` : 'Hết hạn khôi phục'}</span>
            {post.canPublish && daysLeft > 0 && (
              <Button type="button" variant="blue" disabled={busy} onClick={() => onAct('RESTORE')}>
                <Icon name="undo" className="text-[20px]" />
                Khôi phục
              </Button>
            )}
          </>
        ) : (
          <>
            {editable && (
              <Link to={edit} className={buttonClass('blue')}>
                <Icon name="edit" className="text-[20px]" />
                {post.status === 'PUBLISHED' ? 'Sửa' : post.submittedAt && board ? 'Duyệt bài' : 'Viết tiếp'}
                <span className="sr-only">: {post.title}</span>
              </Link>
            )}
            <ActionMenu compact label={`Việc khác với ${post.title}`} items={menu} />
          </>
        )}
      </div>
    </li>
  )
}

const Mark = ({ className, children }: { className: string; children: string }) => (
  <span className={`mr-2 inline-block whitespace-nowrap rounded-[7px] px-[9px] py-0.5 align-middle font-body text-[14px] font-extrabold ${className}`}>{children}</span>
)

/** PAGE-MGT-CMS-01: mọi bài viết và thông báo theo năm học. API tự thu hẹp theo quyền: trưởng ban thấy bài của ban mình. */
export function AdminPostListPage() {
  const { user } = useAuth()
  const toast = useToast()
  const [searchParams, setSearchParams] = useSearchParams()
  const year = useSchoolYear()
  const { view, label } = VIEWS.find((option) => option.view === searchParams.get('view')) ?? VIEWS[0]!
  const q = searchParams.get('q') ?? ''
  const page = Math.max(1, Number(searchParams.get('page')) || 1)
  const [archiving, setArchiving] = useState<AdminPostRow | null>(null)
  const [busy, setBusy] = useState(false)

  const query = new URLSearchParams({ view, year: String(year), page: String(page), pageSize: String(PAGE_SIZE) })
  if (q) query.set('q', q)
  const { data, loading, refreshing, error, reload } = useApi<AdminPostPage>(`/admin/content/posts?${query}`, undefined, { keepPrevious: true })
  const posts = data?.items ?? []

  function update(changes: Record<string, string>, replace = false) {
    const next = new URLSearchParams(searchParams)
    next.delete('page')
    for (const [key, value] of Object.entries(changes)) {
      if (value) next.set(key, value)
      else next.delete(key)
    }
    setSearchParams(next, { replace })
  }

  const send = (post: AdminPostRow, action: string) => api(`/admin/content/posts/${post.id}/status`, { method: 'PATCH', body: { action, updatedAt: post.updatedAt } })

  async function act(post: AdminPostRow, action: 'PIN' | 'UNPIN' | 'RESTORE') {
    if (busy) return
    setBusy(true)
    try {
      await send(post, action)
      toast(action === 'PIN' ? 'Đã ghim bài lên đầu trang tin' : action === 'UNPIN' ? 'Đã bỏ ghim bài' : 'Bài đã về mục Nháp')
    } catch (caught) {
      toast(caught instanceof ApiError ? caught.message : 'Tụi mình chưa làm được. Bạn thử lại giúp nhé.')
    } finally {
      setBusy(false)
      // Lỗi cũng tải lại: thường là vì danh sách đang hiện bản cũ.
      reload()
    }
  }

  return (
    <main>
      <h1 className="sr-only">Bài viết và thông báo</h1>
      <ListHead
        tabs={
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            <div className="post-search">
              <SearchField label="Tìm bài" value={q} onSearch={(value) => update({ q: value }, true)} />
            </div>
            <div role="group" aria-label="Lọc theo trạng thái" className="flex max-w-full gap-2 overflow-x-auto [scrollbar-width:none]">
              {VIEWS.map((option) => (
                <button key={option.view} type="button" aria-pressed={option.view === view} className={`${pillClass(option.view === view)} shrink-0`} onClick={() => update({ view: option.view === 'all' ? '' : option.view })}>
                  {option.label} {data?.counts[option.view]}
                </button>
              ))}
            </div>
          </div>
        }
        extra={<YearSelect />}
        action={
          <Link to="/admin/content/posts/new" className={buttonClass()}>
            <Icon name="edit_note" className="text-[20px]" />
            Viết bài
          </Link>
        }
      />

      <AsyncState
        loading={loading}
        error={error}
        refreshing={refreshing}
        empty={posts.length === 0}
        filtered={!!q}
        emptyText={q ? `Không thấy bài nào tên “${q}”` : view === 'all' ? 'Chưa có bài viết nào' : `Mục ${label} đang trống`}
        emptyNote={`Bạn đang xem năm học ${yearLabel(year)}.`}
        emptyAction={
          q ? (
            <Button variant="blue" onClick={() => update({ q: '' })}>
              Bỏ tìm
            </Button>
          ) : (
            view !== 'all' && (
              <Button variant="blue" onClick={() => update({ view: '' })}>
                Xem tất cả bài
              </Button>
            )
          )
        }
        onRetry={reload}
      >
        <ul className="grid gap-2.5 min-[1700px]:grid-cols-2">
          {posts.map((post) => (
            <PostRow key={post.id} post={post} board={hasRole(user, 'BOARD')} busy={busy} onAct={(action) => void act(post, action)} onArchive={() => setArchiving(post)} />
          ))}
        </ul>
        {data && data.total > PAGE_SIZE && (
          <div className="mt-4">
            <Pagination currentPage={page} totalPages={Math.ceil(data.total / PAGE_SIZE)} onPageChange={(next) => update({ page: String(next) })} />
          </div>
        )}
      </AsyncState>

      <ConfirmDialog
        open={archiving !== null}
        danger
        title="Cất bài này?"
        description={
          archiving?.status === 'PUBLISHED'
            ? `“${archiving.title}” sẽ rời khỏi web và Bảng tin. Bạn khôi phục được trong 30 ngày, khi đó bài về mục Nháp.`
            : `“${archiving?.title}” sẽ chuyển sang mục Đã cất. Bạn khôi phục được trong 30 ngày.`
        }
        confirmLabel="Cất bài"
        cancelLabel="Giữ lại"
        reason="none"
        onConfirm={async () => {
          await send(archiving!, 'ARCHIVE')
          toast('Đã cất bài. Bạn khôi phục được trong 30 ngày.')
          reload()
        }}
        onClose={() => setArchiving(null)}
        onReload={reload}
      />
    </main>
  )
}
