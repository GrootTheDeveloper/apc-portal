import { useContext, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'

import { AsyncState } from '../../../components/AsyncState'
import { Icon } from '../../../components/Icon'
import { PersonAvatar } from '../../../components/PersonAvatar'
import { PortalBack } from '../../../components/PortalBack'
import { Seo } from '../../../components/Seo'
import { RefreshContext, useApi } from '../../../hooks/useApi'
import { useAuth } from '../../../hooks/useAuth'
import { useToast } from '../../../hooks/useToast'
import { MyProfileContext } from '../../../layouts/myProfile'
import type { Page } from '../../../lib/api'
import { hasRole } from '../../../lib/auth'
import { portalAccount, portalTabs } from '../../../lib/menu'
import { CertificateCard, HandoverCard, HostingCard, NewMembersCard, SurveyCard, TasksCard, TicketCard, UpcomingCard } from './HomeCards'
import { OnboardingCard } from './OnboardingCard'
import { PostCard } from './PostCard'
import { PostDialog } from './PostDialog'
import { PostList } from './PostList'
import { departmentLabel, splitLead } from './text'
import { timeAgo } from './time'
import type { FeedPost, HomeData } from './types'

/** Bảng tin thành viên (docs/09-feed.md). `?post=<id>`: mở riêng một bài, dùng cho chuông và link chép từ bài. */
export function PortalFeedPage() {
  const [params] = useSearchParams()
  const postId = params.get('post')
  return (
    <main className="pt-1 lg:pt-0">
      <h1 className={postId ? 'sr-only' : 'portal-title max-lg:sr-only'}>{postId ? 'Bài viết' : 'Bảng tin'}</h1>
      <Seo title="Bảng tin — APC Portal" robots="noindex, nofollow" path="/portal/feed" />
      <Feed postId={postId} />
    </main>
  )
}

function FeedShortcuts() {
  const { user } = useAuth()
  const profile = useContext(MyProfileContext)
  const shortcuts = [
    ...portalAccount(user).filter((item) => ['/portal/journey', '/portal/card', '/portal/documents'].includes(item.to)),
    ...portalTabs(user).filter((item) => item.to === '/portal/department'),
  ]

  return (
    <nav
      aria-label="Lối tắt của bạn"
      className="hidden 2xl:sticky 2xl:top-[82px] 2xl:block 2xl:max-h-[calc(100dvh-98px)] 2xl:min-w-0 2xl:overflow-y-auto 2xl:rounded-2xl 2xl:bg-soft"
    >
      <Link to="/portal/profile" className="flex items-center gap-3 rounded-2xl bg-ink p-4 text-paper no-underline hover:text-paper">
        <PersonAvatar key={profile?.avatarUrl} name={user?.fullName ?? '?'} src={profile?.avatarUrl ?? null} size={52} />
        <span className="min-w-0 [overflow-wrap:anywhere]">
          <b className="block font-display text-[19px] font-bold leading-tight">{user?.fullName}</b>
          <span className="mt-1 block min-h-[1.4em] text-[14.5px] text-apc-blue-pale">
            {profile && (profile.department ? departmentLabel(profile.department.name) : 'Chưa vào ban')}
          </span>
        </span>
      </Link>
      <ul className="grid gap-1 p-2">
        {shortcuts.map((item) => (
          <li key={item.to}>
            <Link to={item.to} className="flex min-h-12 items-center gap-3 rounded-xl px-3 font-bold text-ink no-underline">
              <Icon name={item.icon} className="text-[23px] text-apc-blue" />
              {item.to === '/portal/department' ? 'Ban của mình' : item.label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  )
}

// Điện thoại xếp theo thứ tự ưu tiên, máy tính hai cột, từ 1536px thêm lối tắt. Mở riêng một bài: máy tính giữ nguyên các
// cột bên, điện thoại chỉ còn bài đó.
function Feed({ postId }: { postId: string | null }) {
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
    <div className={`flex flex-col gap-3 lg:flex-row lg:items-start lg:gap-6 xl:grid xl:grid-cols-[minmax(0,760px)_minmax(0,1fr)] 2xl:grid-cols-[minmax(232px,272px)_minmax(640px,720px)_minmax(288px,1fr)] 2xl:gap-8 ${home.loading && !postId ? 'hold-paint' : ''}`}>
      <FeedShortcuts />
      <div className="contents lg:grid lg:min-w-0 lg:max-w-[760px] lg:flex-[999_1_560px] lg:gap-3.5 xl:grid-cols-1 xl:[&_p]:max-w-[75ch]">
        {postId ? (
          <SinglePost key={postId} id={postId} />
        ) : (
          <RefreshContext.Provider value={refresh}>
            <Posts onChanged={changed} composer={canPost && <ComposerButton onOpen={() => setWriting(true)} />} />
          </RefreshContext.Provider>
        )}
      </div>
      <aside aria-label="Dành cho bạn" className={`${postId ? 'max-lg:hidden' : 'max-lg:contents'} lg:grid lg:flex-[1_1_290px] lg:gap-3.5 xl:sticky xl:top-[82px] xl:max-h-[calc(100dvh-98px)] xl:min-w-0 xl:grid-cols-1 xl:overflow-y-auto xl:[overflow-wrap:anywhere]`}>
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
    <section className="portal-card edge-card flex items-center gap-2.5 rounded-[10px] px-4 py-2.5 lg:py-3.5">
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
    <div className="min-w-0">
      <PortalBack to="/portal/feed">Bảng tin</PortalBack>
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
