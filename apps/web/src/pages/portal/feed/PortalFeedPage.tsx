import { useContext, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'

import { AsyncState } from '../../../components/AsyncState'
import { Icon } from '../../../components/Icon'
import { PersonAvatar } from '../../../components/PersonAvatar'
import { Seo } from '../../../components/Seo'
import { RefreshContext, useApi } from '../../../hooks/useApi'
import { useAuth } from '../../../hooks/useAuth'
import { useToast } from '../../../hooks/useToast'
import { MyProfileContext } from '../../../layouts/myProfile'
import type { Page } from '../../../lib/api'
import { hasRole } from '../../../lib/auth'
import { CertificateCard, HandoverCard, HostingCard, NewMembersCard, SurveyCard, TasksCard, TicketCard, UpcomingCard } from './HomeCards'
import { OnboardingCard } from './OnboardingCard'
import { PostCard } from './PostCard'
import { PostDialog } from './PostDialog'
import { PostList } from './PostList'
import { splitLead } from './text'
import { timeAgo } from './time'
import type { FeedPost, HomeData } from './types'

/** Bảng tin thành viên (docs/09-feed.md). `?post=<id>`: mở riêng một bài, dùng cho chuông và link chép từ bài. */
export function PortalFeedPage() {
  const [params] = useSearchParams()
  const postId = params.get('post')
  return (
    <main className="pt-1 lg:pt-1.5">
      <Seo title="Bảng tin — APC Portal" robots="noindex, nofollow" path="/portal/feed" />
      {postId ? <SinglePost key={postId} id={postId} /> : <Feed />}
    </main>
  )
}

/**
 * Máy tính hai cột: bài bên trái, thẻ của mình bên phải. Điện thoại một cột, hai cột tan ra (`contents`) và các khối xếp lại
 * bằng `order`: thẻ cần làm ngay đứng trước ô viết và bài.
 */
function Feed() {
  const { user } = useAuth()
  const toast = useToast()
  const [refresh, setRefresh] = useState(0)
  const [writing, setWriting] = useState(false)
  const home = useApi<HomeData>('/portal/me/home')
  const canPost = hasRole(user, 'BOARD') || hasRole(user, 'DEPARTMENT_MANAGER')
  const changed = () => setRefresh((count) => count + 1)
  const data = home.data
  return (
    // Thẻ của mình và dải Quan trọng đứng trên bài viết: có chúng rồi mới vẽ, để bài đang đọc không bị đẩy xuống.
    <div className={`flex flex-col gap-3 lg:flex-row lg:items-start lg:gap-6 ${home.loading ? 'hold-paint' : ''}`}>
      <h1 className="sr-only">Bảng tin</h1>
      <div className="contents lg:grid lg:min-w-0 lg:max-w-[760px] lg:flex-[999_1_560px] lg:gap-3.5">
        <RefreshContext.Provider value={refresh}>
          <Posts
            onChanged={changed}
            composer={canPost && <ComposerButton onOpen={() => setWriting(true)} />}
          />
        </RefreshContext.Provider>
      </div>
      <aside aria-label="Dành cho bạn" className="contents lg:grid lg:flex-[1_1_290px] lg:gap-3.5">
        {data?.onboarding && <OnboardingCard onboarding={data.onboarding} next={data.next} upcoming={data.upcoming} onChanged={home.reload} className="order-1" />}
        {data?.handover && <HandoverCard handover={data.handover} onChanged={home.reload} className="order-1" />}
        {data?.hosting && <HostingCard event={data.hosting} className="order-2" />}
        {data?.next && <TicketCard event={data.next} className="order-4" />}
        {data?.survey && <SurveyCard key={data.survey.id} event={data.survey} onAnswered={home.reload} className="order-5" />}
        {data?.certificate && <CertificateCard certificate={data.certificate} className="order-6" />}
        {data && data.tasks.length > 0 && <TasksCard tasks={data.tasks} onChanged={home.reload} className="order-7" />}
        {home.error && !data ? (
          <section role="alert" className="portal-card order-7 px-4 py-3.5">
            <p>Tụi mình chưa tải được phần dành cho bạn. {home.error.message}</p>
            <button type="button" className="min-h-11 font-extrabold text-apc-blue underline" onClick={home.reload}>
              Thử lại
            </button>
          </section>
        ) : (
          <>
            <UpcomingCard events={data?.onboarding ? data.upcoming.slice(1) : data?.upcoming} className="order-10" />
            <NewMembersCard members={data?.newMembers} className="order-11" />
          </>
        )}
      </aside>
      {writing && (
        <PostDialog
          onClose={() => setWriting(false)}
          onSaved={() => {
            setWriting(false)
            toast('Đã đăng bài')
            changed()
          }}
        />
      )}
    </div>
  )
}

/** Bài ghim mới nhất thành dải Quan trọng, rồi ô viết, rồi các bài còn lại. */
function Posts({ composer, onChanged }: { composer: React.ReactNode; onChanged: () => void }) {
  const { data, loading } = useApi<Page<FeedPost>>('/portal/feed?pinned=true&pageSize=1')
  const pinned = data?.items[0]
  const hold = loading ? 'hold-paint' : ''
  return (
    <>
      {pinned && <ImportantStrip post={pinned} className="order-3" />}
      {composer && <div className={`order-8 ${hold}`}>{composer}</div>}
      <div className={`order-9 min-w-0 ${hold}`}>
        <PostList skipId={pinned?.id} onChanged={onChanged} />
      </div>
    </>
  )
}

function ImportantStrip({ post, className }: { post: FeedPost; className: string }) {
  const { lead, rest } = splitLead(post.body)
  const from = [post.author.name, post.author.roleLabel, timeAgo(post.createdAt)].filter(Boolean).join(', ')
  return (
    <Link to={`?post=${post.id}`} className={`${className} flex items-center gap-3.5 overflow-hidden rounded-[14px] bg-ink px-4 text-paper no-underline hover:text-paper max-lg:flex-row-reverse max-lg:justify-between lg:pl-3 lg:pr-[18px]`}>
      <img src="/assets/mascot/lua_loa.webp" alt="" className="h-[104px] w-auto shrink-0 self-end py-2 lg:h-[120px] lg:py-0.5" />
      <span className="min-w-0 py-3 lg:flex-1">
        <span className="flex items-center gap-2 text-[14.5px] text-apc-blue-pale">
          <span className="whitespace-nowrap rounded-[7px] bg-apc-gold px-2 py-0.5 text-[14px] font-extrabold text-ink">Quan trọng</span>
          <span className="truncate max-lg:sr-only">{from}</span>
        </span>
        <b className="mt-1.5 line-clamp-3 font-display text-[21px] font-bold leading-[1.15] [overflow-wrap:anywhere] lg:line-clamp-2 lg:text-[23px]">{lead}</b>
        {rest && <span className="mt-0.5 line-clamp-2 text-apc-blue-pale max-lg:hidden">{rest}</span>}
      </span>
    </Link>
  )
}

/** Ô mở hộp viết bài, chỉ Ban Chủ nhiệm và trưởng ban thấy. */
function ComposerButton({ onOpen }: { onOpen: () => void }) {
  const { user } = useAuth()
  const avatarUrl = useContext(MyProfileContext)?.avatarUrl
  return (
    <section className="portal-card flex items-center gap-2.5 rounded-[10px] px-3 py-2.5 lg:px-4 lg:py-3.5">
      <PersonAvatar key={avatarUrl} name={user?.fullName ?? '?'} src={avatarUrl} size={44} />
      <button type="button" onClick={onOpen} className="flex min-h-[46px] flex-1 items-center justify-between gap-2 rounded-[23px] text-left font-semibold text-muted lg:bg-[#EEF3F9] lg:pl-[17px] lg:pr-3.5 lg:hover:bg-apc-blue-pale">
        Có gì hay kể cả nhà nghe?
        <Icon name="image" className="text-[24px] text-apc-blue" />
      </button>
    </section>
  )
}

function SinglePost({ id }: { id: string }) {
  const post = useApi<Page<FeedPost>>(`/portal/feed?postId=${encodeURIComponent(id)}&pageSize=1`)
  const item = post.data?.items[0]
  return (
    <div className="max-w-[760px]">
      <h1 className="sr-only">Bài viết</h1>
      <Link to="/portal/feed" className="mb-1.5 inline-flex min-h-11 items-center gap-1.5 font-extrabold text-apc-blue">
        <Icon name="arrow_back" className="text-[20px]" />
        Bảng tin
      </Link>
      <AsyncState
        loading={post.loading}
        error={post.error}
        empty={!item}
        emptyText="Bài này không còn nữa"
        emptyNote="Bài có thể đã được ẩn hoặc xóa, hoặc chỉ dành cho một ban khác."
        onRetry={post.reload}
      >
        {item && <PostCard post={item} expanded onChanged={post.reload} />}
      </AsyncState>
    </div>
  )
}
