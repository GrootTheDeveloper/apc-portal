import { useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'

import { AdminModal } from '../../../components/AdminModal'
import { AsyncState } from '../../../components/AsyncState'
import { Button } from '../../../components/Button'
import { buttonClass } from '../../../components/buttonClass'
import { FilterSelect } from '../../../components/FilterSelect'
import { inputClass } from '../../../components/formClass'
import { Icon } from '../../../components/Icon'
import { MascotState } from '../../../components/MascotState'
import { Pagination } from '../../../components/Pagination'
import { PersonAvatar } from '../../../components/PersonAvatar'
import { ShortList } from '../../../components/ShortList'
import { useApi } from '../../../hooks/useApi'
import { useKept } from '../../../hooks/useKept'
import { useAuth } from '../../../hooks/useAuth'
import { useToast } from '../../../hooks/useToast'
import { api, ApiError, type Page } from '../../../lib/api'
import { safeHttpUrl } from '../../../lib/content'
import { formatDateTime, formatTime } from '../../../lib/format'
import { downloadIcs } from '../../../lib/ics'
import { uploadedImage } from '../../../lib/image'
import { capitalize, timeAndDay, weekdayDate } from '../../../lib/when'
import { copyText } from '../../../lib/zalo'
import { PostCard } from '../feed/PostCard'
import { PostDialog } from '../feed/PostDialog'
import { departmentLabel } from '../feed/text'
import { timeAgo } from '../feed/time'
import type { FeedPost } from '../feed/types'
import { ClubTabs, ROW, TAG, TAG_BLUE } from '../members/MemberBits'
import { cohortLabel, type DirectoryFilters } from '../members/types'

type Department = { id: string; name: string; code: string; description: string | null; jobDescriptionUrl: string | null; zaloGroupUrl: string | null }
type Meeting = { id: string; title: string; summary: string | null; startAt: string; endAt: string; location: string | null }
type DepartmentMember = { id: string; fullName: string; avatarUrl: string | null; cohort: string | null; skill: string | null; isLeader: boolean; newSince: string | null }
/** GET /portal/department; chưa thuộc ban nào thì chỉ có `department: null`. */
type DepartmentView = { departments: { id: string; name: string }[] } & (
  | { department: null }
  | { department: Department; members: DepartmentMember[]; nextMeeting: Meeting | null; canManage: boolean }
)

const PAGE_SIZE = 10

/** Ban của mình (PAGE-MEM-21): giới thiệu ban và buổi họp tới, bài của ban, người trong ban, đường sang tài liệu. */
export function DepartmentPage() {
  const [params, setParams] = useSearchParams()
  const departmentId = params.get('departmentId') ?? ''
  const view = useApi<DepartmentView>(`/portal/department${departmentId ? `?departmentId=${encodeURIComponent(departmentId)}` : ''}`)
  const total = useApi<DirectoryFilters>('/portal/members/skills').data?.total
  const data = view.data

  return (
    <main>
      <div className="mb-[18px] flex flex-wrap items-center justify-between gap-2.5 max-sm:mb-3.5">
        <ClubTabs total={total} />
        {data?.department && data.departments.length > 1 && (
          <FilterSelect label="Chọn ban" value={data.department.id} onChange={(id) => setParams({ departmentId: id })}>
            {data.departments.map((department) => (
              <option key={department.id} value={department.id}>
                {department.name}
              </option>
            ))}
          </FilterSelect>
        )}
      </div>
      <AsyncState loading={view.loading} error={view.error} empty={!data} onRetry={view.reload}>
        {data &&
          (data.department ? (
            <>
              <Intro department={data.department} count={data.members.length} meeting={data.nextMeeting} />
              <div className="mt-6 grid items-start gap-x-[30px] gap-y-6 max-sm:mt-3.5 max-sm:gap-y-5 lg:grid-cols-2">
                {/* Đổi ban thì mở lại từ trang đầu của danh sách bài. */}
                <Posts key={data.department.id} department={data.department} canWrite={data.canManage} />
                <Members members={data.members} />
              </div>
            </>
          ) : (
            <>
              <h1 className="sr-only">Ban của mình</h1>
              <MascotState
                kind="empty"
                title="Bạn chưa vào ban nào"
                text="Khi bạn được xếp vào một ban, bài của ban, lịch họp và các bạn cùng ban sẽ hiện ở đây."
                action={
                  <Link to="/portal/members" className={buttonClass('outline')}>
                    Xem cả CLB
                  </Link>
                }
              />
            </>
          ))}
      </AsyncState>
    </main>
  )
}

/** "Phụ trách viết bài." → "phụ trách viết bài." để nối vào giữa câu; chữ viết tắt như "CLB" giữ nguyên. */
const midSentence = (text: string) => (/^\p{Lu}(?!\p{Lu})/u.test(text) ? text.charAt(0).toLowerCase() + text.slice(1) : text)

function Intro({ department, count, meeting }: { department: Department; count: number; meeting: Meeting | null }) {
  const { user } = useAuth()
  const toast = useToast()
  const [copyByHand, setCopyByHand] = useState(false)
  const group = safeHttpUrl(department.zaloGroupUrl)
  const jobUrl = safeHttpUrl(department.jobDescriptionUrl)
  const about = department.description?.trim().replace(/\.$/, '')
  const addToCalendar = meeting && (() => downloadIcs([meeting], 'lich-hop.ics'))
  const [now] = useState(() => new Date())
  const running = !!meeting && new Date(meeting.startAt) <= now

  return (
    <>
      <section className="flex items-center justify-between gap-7 rounded-[22px] bg-apc-red px-8 py-7 text-paper max-lg:flex-col max-lg:items-stretch max-lg:gap-5 max-sm:rounded-[20px] max-sm:px-[17px] max-sm:pb-[15px] max-sm:pt-3.5">
        <div className="min-w-0">
          <p className="font-code text-[15px] font-bold text-apc-gold-pale max-sm:hidden">// {department.id === user?.departmentId ? 'ban của bạn' : 'ban của CLB'}</p>
          <h1 className="mb-1.5 mt-0.5 font-display text-[62px] font-extrabold leading-[1.05] [overflow-wrap:anywhere] max-lg:text-[48px] max-sm:mb-0 max-sm:text-[29px]">{departmentLabel(department.name)}</h1>
          <p className="max-w-[520px] text-[19px] text-[#FFE9E2] max-sm:text-[16px]">
            Ban hiện có {count} bạn{about ? `, ${midSentence(about)}` : ''}.{' '}
            {jobUrl && (
              <a href={jobUrl} target="_blank" rel="noreferrer" className="whitespace-nowrap font-extrabold text-paper underline focus-visible:outline-paper">
                Mô tả công việc
              </a>
            )}
          </p>
          {meeting && (
            <p className="mt-2 font-extrabold sm:hidden">
              {running ? `Ban đang họp từ ${formatTime(meeting.startAt)}` : `Họp ban lúc ${timeAndDay(meeting.startAt, now)}`}
              {meeting.location && ` tại ${meeting.location}`}
            </p>
          )}
          {(group || addToCalendar) && (
            <div className="mt-[18px] flex flex-wrap gap-2.5 max-sm:mt-2.5 max-sm:gap-2">
              {group && (
                <>
                  <a href={group} target="_blank" rel="noreferrer" className={buttonClass('outline', '!min-h-[50px] !shadow-none focus-visible:!outline-paper max-sm:flex-[1_1_auto] max-sm:!gap-1.5 max-sm:!px-1.5 max-sm:!text-[14.5px]')}>
                    <Icon name="forum" className="text-[20px]" />
                    Vào nhóm Zalo ban
                    <span className="sr-only"> (mở tab mới)</span>
                  </a>
                  <Button
                    type="button"
                    className="!min-h-[50px] !bg-ink/30 hover:!bg-ink/50 focus-visible:!outline-paper max-sm:hidden"
                    onClick={async () => {
                      if (await copyText(group)) toast('Đã chép link nhóm Zalo của ban')
                      else setCopyByHand(true)
                    }}
                  >
                    <Icon name="content_copy" className="text-[20px]" />
                    Chép link nhóm
                  </Button>
                </>
              )}
              {addToCalendar && (
                <Button type="button" className="!min-h-[50px] flex-[1_1_auto] !gap-1.5 !bg-ink !px-1.5 !text-[14.5px] focus-visible:!outline-paper sm:hidden" onClick={addToCalendar}>
                  <Icon name="event_available" className="text-[20px]" />
                  Thêm vào lịch
                </Button>
              )}
            </div>
          )}
        </div>

        {meeting && addToCalendar && (
          <div className="shrink-0 rounded-[18px] bg-apc-gold-pale px-5 py-[18px] text-ink max-sm:hidden lg:w-[380px]">
            <h2 className="flex items-center gap-2 font-extrabold">
              <Icon name="groups" className="text-[24px] text-apc-blue" />
              {running ? 'Ban đang họp' : 'Họp ban sắp tới'}
            </h2>
            <p className="mt-1.5 font-display text-[34px] font-extrabold leading-[1.05]">{running ? `Từ ${formatTime(meeting.startAt)}` : timeAndDay(meeting.startAt, now)}</p>
            <p className="font-bold">{[capitalize(weekdayDate(meeting.startAt)), meeting.location].filter(Boolean).join(', ')}</p>
            {meeting.summary && <p className="mt-1 text-[14.5px] text-[#6B4700] [overflow-wrap:anywhere]">Chủ đề: {meeting.summary}</p>}
            <Button type="button" variant="outline" className="mt-3 w-full" onClick={addToCalendar}>
              <Icon name="event_available" className="text-[20px]" />
              Thêm vào lịch
            </Button>
          </div>
        )}
      </section>
      {copyByHand && group && (
        <AdminModal narrow title="Link nhóm Zalo của ban" onClose={() => setCopyByHand(false)}>
          <div className="copy-message">
            <p className="mb-2">Trình duyệt chưa cho tụi mình chép tự động, bạn chép tay link này giúp nhé.</p>
            <input readOnly aria-label="Link nhóm Zalo" value={group} className={inputClass} onFocus={(event) => event.target.select()} />
          </div>
        </AdminModal>
      )}
    </>
  )
}

function Posts({ department, canWrite }: { department: Department; canWrite: boolean }) {
  const toast = useToast()
  const [page, setPage] = useKept('bài', 1)
  const [writing, setWriting] = useState(false)
  const [open, setOpen] = useState<FeedPost | null>(null)
  const posts = useApi<Page<FeedPost>>(`/portal/feed?departmentId=${encodeURIComponent(department.id)}&page=${page}&pageSize=${PAGE_SIZE}`, undefined, { keepPrevious: true })
  const items = posts.data?.items ?? []

  return (
    <section aria-labelledby="department-posts" className="min-w-0">
      <div className="mb-1 flex items-center justify-between gap-3 max-sm:mb-1.5">
        <h2 id="department-posts" className="font-display text-[28px] font-bold leading-[1.12] max-sm:text-[23px]">
          Bài của ban
        </h2>
        {canWrite && (
          <Button type="button" onClick={() => setWriting(true)}>
            <Icon name="edit" className="text-[20px]" />
            <span>
              Viết bài<span className="max-sm:sr-only"> cho ban</span>
            </span>
          </Button>
        )}
      </div>
      <AsyncState
        loading={posts.loading}
        error={posts.error}
        refreshing={posts.refreshing}
        empty={items.length === 0}
        emptyText="Ban chưa có bài nào"
        emptyNote={canWrite ? 'Bạn viết bài đầu tiên để cả ban cùng nắm việc nhé.' : 'Khi trưởng ban đăng bài cho ban, bài sẽ hiện ở đây.'}
        onRetry={posts.reload}
      >
        <ul className="grid max-sm:gap-1.5">
          {items.map((post) => (
            <PostRow key={post.id} post={post} onOpen={setOpen} />
          ))}
        </ul>
        <div className="mt-4 empty:hidden">
          <Pagination currentPage={page} totalPages={Math.ceil((posts.data?.total ?? 0) / PAGE_SIZE)} onPageChange={setPage} />
        </div>
      </AsyncState>

      {open && (
        <AdminModal
          narrow
          title="Bài của ban"
          onClose={() => {
            setOpen(null)
            posts.reload()
          }}
        >
          <PostCard
            expanded
            post={open}
            onChanged={() => {
              setOpen(null)
              posts.reload()
            }}
          />
        </AdminModal>
      )}
      {writing && (
        <PostDialog
          departmentId={department.id}
          onClose={() => setWriting(false)}
          onSaved={() => {
            setWriting(false)
            setPage(1)
            posts.reload()
            toast('Đã đăng bài')
          }}
        />
      )}
    </section>
  )
}

/** Một dòng bài: bấm vào chữ mở bài đầy đủ, bấm tim là thích ngay. Điện thoại chỉ có tên và chữ. */
function PostRow({ post, onOpen }: { post: FeedPost; onOpen: (post: FeedPost) => void }) {
  const [like, setLike] = useState({ on: post.likedByMe, count: post.likeCount })
  const [seen, setSeen] = useState(post)
  const [busy, setBusy] = useState(false)
  const toast = useToast()
  // Danh sách vừa tải lại (đóng bài, đổi trang): lấy số mới nhất.
  if (seen !== post) {
    setSeen(post)
    setLike({ on: post.likedByMe, count: post.likeCount })
  }

  async function toggleLike() {
    if (busy) return
    const before = like
    setBusy(true)
    setLike({ on: !like.on, count: like.count + (like.on ? -1 : 1) })
    try {
      const result = await api<{ liked: boolean; likeCount: number }>(`/portal/feed/${post.id}/like`, { body: { liked: !like.on } })
      setLike({ on: result.liked, count: result.likeCount })
    } catch (caught) {
      setLike(before)
      toast(caught instanceof ApiError ? caught.message : 'Tụi mình chưa lưu được lượt thích, bạn thử lại nhé.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <li className="relative flex items-start gap-3.5 border-t border-[#D5DDE8] py-[15px] lg:border-t-2 lg:border-soft max-sm:rounded-[14px] max-sm:border-0 max-sm:bg-soft max-sm:px-3.5 max-sm:py-2.5">
      <PersonAvatar name={post.author.name} src={post.author.avatarUrl} size={44} className="max-sm:hidden" />
      <div className="min-w-0 flex-1">
        <h3 className="font-normal">
          <b className="font-extrabold">{post.author.name}</b>{' '}
          <time dateTime={post.createdAt} title={formatDateTime(post.createdAt)} className="text-[14.5px] text-muted max-sm:sr-only">
            {midSentence(timeAgo(post.createdAt))}
          </time>
          {post.pinned && <span className={`ml-1.5 align-bottom ${TAG} bg-apc-gold-pale text-[#6B4700]`}>Ghim</span>}
          {post.hidden && <span className={`ml-1.5 align-bottom ${TAG} bg-soft text-muted`}>Đã ẩn</span>}
        </h3>
        {/* Vùng bấm phủ cả dòng; nút tim nằm trên. */}
        <button type="button" onClick={() => onOpen({ ...post, likedByMe: like.on, likeCount: like.count })} className="mt-0.5 block w-full text-left after:absolute after:inset-0">
          <span className="line-clamp-3 whitespace-pre-line [overflow-wrap:anywhere] lg:max-w-prose">{post.body}</span>
          <span className="sr-only">Mở bài và {post.commentCount} bình luận</span>
        </button>
        {!post.hidden && (
          <p className="-mb-2.5 -mt-0.5 flex items-center gap-1 text-[14.5px] font-bold text-muted max-sm:hidden">
            <button type="button" aria-pressed={like.on} aria-label={`Thích bài của ${post.author.name}, ${like.count} lượt`} onClick={toggleLike} className="relative z-[1] -ml-2 inline-flex min-h-11 items-center gap-[5px] rounded-lg px-2 hover:bg-apc-red-pale">
              <Icon name="favorite" className={`text-[18px] text-apc-red ${like.on ? '[font-variation-settings:"FILL"_1]' : ''}`} />
              {like.count}
            </button>
            <span aria-hidden className="inline-flex items-center gap-[5px] px-2">
              <Icon name="chat_bubble" className="text-[18px]" />
              {post.commentCount}
            </span>
          </p>
        )}
      </div>
      {post.imageUrl && <img {...uploadedImage(post.imageUrl, '132px')} alt="" width={132} height={92} loading="lazy" className="h-[92px] w-[132px] shrink-0 rounded-xl bg-apc-blue-pale object-cover max-sm:hidden" />}
    </li>
  )
}

function Members({ members }: { members: DepartmentMember[] }) {
  return (
    <section aria-labelledby="department-members" className="min-w-0">
      <h2 id="department-members" className="mb-2 font-display text-[28px] font-bold leading-[1.12] max-sm:mb-0.5 max-sm:text-[23px]">
        Thành viên trong ban <span className="text-[21px] text-muted max-sm:sr-only">{members.length}</span>
      </h2>
      {members.length === 0 ? (
        <p className="border-t border-[#D5DDE8] py-3 text-muted">Ban chưa có thành viên nào.</p>
      ) : (
        <ShortList items={members} limit={6} noun="bạn">
          {(shown) => (
        <ul className="xl:grid xl:grid-cols-2 xl:gap-x-6">
          {shown.map((member) => (
            <li key={member.id} className="flex items-center gap-3 border-t border-[#D5DDE8] py-2.5 max-sm:border-b max-sm:border-t-0 lg:border-t-2 lg:border-soft">
              <PersonAvatar name={member.fullName} src={member.avatarUrl} size={46} />
              <div className="min-w-0 flex-1 [overflow-wrap:anywhere]">
                <Link to={`/portal/members/${member.id}`} className="tap font-extrabold hover:text-apc-blue hover:underline">
                  {member.fullName}
                </Link>
                <p className="text-[14.5px] text-muted">{[member.skill, cohortLabel(member.cohort)].filter(Boolean).join(', ')}</p>
              </div>
              {member.isLeader ? <span className={TAG_BLUE}>Trưởng ban</span> : member.newSince && <span className={`${TAG} bg-apc-gold-pale text-[#6B4700] sm:bg-apc-gold sm:text-ink`}>Mới tham gia</span>}
            </li>
          ))}
        </ul>
          )}
        </ShortList>
      )}
      <Link to="/portal/documents" className={`${ROW} mt-2.5 min-h-12 font-extrabold hover:bg-apc-blue-pale`}>
        <Icon name="folder_open" className="text-[24px] text-apc-blue" />
        <span className="flex-1">Tài liệu của ban</span>
        <Icon name="chevron_right" className="text-[24px] text-muted" />
      </Link>
    </section>
  )
}
