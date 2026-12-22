import { type FormEvent, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'

import { AsyncState } from '../../../components/AsyncState'
import { Button } from '../../../components/Button'
import { buttonClass } from '../../../components/buttonClass'
import { inputClass } from '../../../components/formClass'
import { Pagination } from '../../../components/Pagination'
import { PersonAvatar } from '../../../components/PersonAvatar'
import { useApi } from '../../../hooks/useApi'
import { api, ApiError, type Page } from '../../../lib/api'
import { formatDate, fromVnDatetimeInput, vnParts } from '../../../lib/format'
import { PostList } from '../feed/PostList'
import { timeAgo } from '../feed/time'
import type { FeedPost } from '../feed/types'
import type { DirectoryMember } from '../members/types'

type Task = { id: string; title: string; dueAt: string | null; doneAt: string | null }
type DepartmentView = {
  department: { id: string; name: string; code: string; description: string | null } | null
  departments: { id: string; name: string; code: string }[]
  leaders: { id: string; fullName: string; avatarUrl: string | null; expiresAt: string | null }[]
  members: { total: number; items: { id: string; fullName: string; avatarUrl: string | null; skill: string | null }[] }
  tasks: Task[]
  events: { id: string; title: string; status: string; startAt: string; endAt: string; location: string | null }[]
  canManage: boolean
}

const TABS = [
  { key: 'posts', label: 'Bài đăng' },
  { key: 'members', label: 'Thành viên' },
  { key: 'events', label: 'Sự kiện của ban' },
  { key: 'documents', label: 'Tài liệu' },
] as const
type TabKey = (typeof TABS)[number]['key']

const CARD = 'portal-card px-5 py-4'
const MEMBER_PAGE_SIZE = 24

/** Trang Ban của tôi (PAGE-MEM-DEP): đầu trang xanh, hàng tab, bài đăng cùng việc của ban, trưởng ban và thành viên. */
export function DepartmentPage() {
  const [params, setParams] = useSearchParams()
  const departmentId = params.get('departmentId') ?? ''
  const tabParam = params.get('tab')
  const tab: TabKey = TABS.some((t) => t.key === tabParam) ? (tabParam as TabKey) : 'posts'

  const view = useApi<DepartmentView>(`/portal/department${departmentId ? `?departmentId=${encodeURIComponent(departmentId)}` : ''}`)
  const data = view.data
  const department = data?.department ?? null

  const setParam = (changes: Record<string, string | null>) => {
    const next = new URLSearchParams(params)
    for (const [key, value] of Object.entries(changes)) {
      if (value) next.set(key, value)
      else next.delete(key)
    }
    setParams(next)
  }
  const tabHref = (key: TabKey) => {
    const next = new URLSearchParams(params)
    if (key === 'posts') next.delete('tab')
    else next.set('tab', key)
    next.delete('page')
    const query = next.toString()
    return `/portal/department${query ? `?${query}` : ''}`
  }

  return (
    <main>
      <AsyncState loading={view.loading} error={view.error} empty={false} onRetry={view.reload}>
        {data && !department && (
          <section className="portal-card px-6 py-12 text-center">
            <h1 className="font-display text-[24px] font-bold">Bạn chưa thuộc ban nào</h1>
            <p className="mt-2 text-[#4F6178]">Khi được xếp vào ban, trang này sẽ hiện bài đăng, việc và thành viên của ban.</p>
            <Link to="/portal/feed" className={`${buttonClass('primary')} mt-5 inline-flex`}>
              Về Bảng tin
            </Link>
          </section>
        )}
        {data && department && (
          <>
            <section className="portal-card overflow-hidden">
              <div className="relative bg-apc-blue px-7 pb-5 pt-7 text-white">
                <p className="text-[14px] font-extrabold uppercase text-apc-gold">Ban chuyên môn</p>
                <h1 className="font-display text-[36px] font-bold leading-[1.1]">{department.name}</h1>
                {department.description && <p className="mt-1.5 max-w-[60ch] text-[#DCE9FA]">{department.description}</p>}
                {data.departments.length > 1 && (
                  <label className="mt-3 block text-[14px] font-bold sm:absolute sm:right-7 sm:top-6 sm:mt-0">
                    <span className="sr-only">Chọn ban</span>
                    <select
                      value={department.id}
                      onChange={(event) => setParam({ departmentId: event.target.value, tab: null, page: null })}
                      className="min-h-11 rounded-lg bg-white px-3 font-bold text-ink"
                    >
                      {data.departments.map((d) => (
                        <option key={d.id} value={d.id}>
                          {d.name}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
              </div>
              <nav aria-label="Ban" className="flex flex-wrap gap-1 border-t border-line px-5">
                {TABS.map((t) => {
                  const active = t.key === tab
                  return (
                    <Link
                      key={t.key}
                      to={tabHref(t.key)}
                      aria-current={active ? 'page' : undefined}
                      className={`inline-flex min-h-12 items-center px-3.5 no-underline ${active ? 'font-extrabold text-apc-blue shadow-[inset_0_-3px_0_#1568C9]' : 'font-bold text-ink'}`}
                    >
                      {t.label}
                      {t.key === 'members' ? ` ${data.members.total}` : ''}
                    </Link>
                  )
                })}
              </nav>
            </section>

            <div className="mt-4 flex flex-wrap items-start gap-4">
              {tab === 'posts' && (
                <>
                  <div className="grid min-w-0 flex-[999_1_480px] gap-4">
                    <PinnedBlock departmentId={department.id} />
                    <TaskBlock departmentId={department.id} tasks={data.tasks} canManage={data.canManage} onChanged={view.reload} />
                    <PostList query={`departmentId=${department.id}&pinned=false`} emptyText="Chưa có bài đăng mới." />
                  </div>
                  <aside className="grid flex-[1_1_300px] gap-4 max-lg:basis-full md:max-lg:grid-cols-2 md:max-lg:items-start lg:max-w-[400px]">
                    <LeaderBlock leaders={data.leaders} />
                    <MemberBlock total={data.members.total} items={data.members.items} href={tabHref('members')} />
                  </aside>
                </>
              )}
              {tab === 'members' && <MembersTab departmentId={department.id} />}
              {tab === 'events' && <EventsTab events={data.events} />}
              {tab === 'documents' && (
                <section className={`${CARD} min-w-0 flex-1`}>
                  <h2 className="portal-h2">Tài liệu</h2>
                  <p className="mt-2">Tài liệu của ban nằm chung trong kho tài liệu của câu lạc bộ.</p>
                  <Link to="/portal/documents" className={`${buttonClass('outline')} mt-3 inline-flex`}>
                    Mở trang Tài liệu
                  </Link>
                </section>
              )}
            </div>
          </>
        )}
      </AsyncState>
    </main>
  )
}

/** Bài đang ghim của ban, rút gọn trên cùng; bấm để mở thành bài đầy đủ (thích, bình luận). */
function PinnedBlock({ departmentId }: { departmentId: string }) {
  const query = `departmentId=${departmentId}&pinned=true`
  const [open, setOpen] = useState(false)
  const pinned = useApi<Page<FeedPost>>(`/portal/feed?${query}&pageSize=1`)
  const post = pinned.data?.items[0]
  if (!post) return null
  if (open) return <PostList query={query} />
  return (
    <section className={CARD}>
      <p className="text-[13px] font-extrabold text-[#6B4700]">Bài ghim{post.author.role === 'DEPARTMENT_MANAGER' ? ' · Trưởng ban' : ''}</p>
      <p className="mt-1.5 whitespace-pre-line">{post.body}</p>
      <button type="button" onClick={() => setOpen(true)} className="mt-1.5 text-left text-[14px] text-[#4F6178] hover:underline">
        {post.author.name} · {timeAgo(post.createdAt)} · {post.likeCount} lượt thích · {post.commentCount} bình luận
      </button>
    </section>
  )
}

function TaskBlock({ departmentId, tasks, canManage, onChanged }: { departmentId: string; tasks: Task[]; canManage: boolean; onChanged: () => void }) {
  const [title, setTitle] = useState('')
  const [due, setDue] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [now] = useState(() => Date.now())

  async function run(action: () => Promise<unknown>) {
    setBusy(true)
    setError('')
    try {
      await action()
      onChanged()
      return true
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Đã có lỗi xảy ra. Vui lòng thử lại.')
      return false
    } finally {
      setBusy(false)
    }
  }

  async function add(event: FormEvent) {
    event.preventDefault()
    const ok = await run(() =>
      api('/portal/department/tasks', { method: 'POST', body: { departmentId, title, ...(due ? { dueAt: fromVnDatetimeInput(`${due}T23:59`) } : {}) } }),
    )
    if (ok) {
      setTitle('')
      setDue('')
    }
  }

  return (
    <section className={CARD}>
      <h2 className="portal-h2">Việc của ban tuần này</h2>
      {tasks.length === 0 ? (
        <p className="mt-2 text-[#4F6178]">Chưa có việc nào.</p>
      ) : (
        <ul className="mt-2 grid gap-1.5">
          {tasks.map((task) => {
            const done = task.doneAt !== null
            const overdue = !done && task.dueAt !== null && new Date(task.dueAt).getTime() < now
            return (
              <li key={task.id} className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <span className={`min-w-0 ${done ? 'text-[#4F6178] line-through' : ''}`}>
                  {task.title}
                  {task.dueAt && (
                    <>
                      {' · '}
                      <b className={overdue ? 'text-apc-red' : ''}>{formatDate(task.dueAt).slice(0, 5)}</b>
                    </>
                  )}
                </span>
                {canManage && (
                  <span className="flex gap-3 text-[14px] font-bold">
                    <button type="button" disabled={busy} className="text-apc-blue hover:underline" onClick={() => run(() => api(`/portal/department/tasks/${task.id}/done`, { method: 'POST', body: { done: !done } }))}>
                      {done ? 'Bỏ đánh dấu xong' : 'Đánh dấu xong'}
                    </button>
                    <button type="button" disabled={busy} className="text-[#4F6178] hover:underline" onClick={() => run(() => api(`/portal/department/tasks/${task.id}/archive`, { method: 'POST' }))}>
                      Lưu trữ
                    </button>
                  </span>
                )}
              </li>
            )
          })}
        </ul>
      )}
      {canManage && (
        <details className="mt-3">
          <summary className="w-fit cursor-pointer text-[15px] font-bold text-apc-blue hover:underline">Thêm việc</summary>
          <form onSubmit={add} className="mt-2 flex flex-wrap items-end gap-2">
          <label className="min-w-[200px] flex-1 text-[14px] font-bold">
            Tên việc
            <input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={200} required className={`${inputClass} mt-1`} />
          </label>
          <label className="text-[14px] font-bold">
            Hạn
            <input type="date" value={due} onChange={(e) => setDue(e.target.value)} className={`${inputClass} mt-1`} />
          </label>
          <Button type="submit" disabled={busy || !title.trim()}>
            Thêm
          </Button>
          </form>
        </details>
      )}
      {error && (
        <p role="alert" className="mt-2 text-[14px] font-bold text-apc-red">
          {error}
        </p>
      )}
    </section>
  )
}

function LeaderBlock({ leaders }: { leaders: DepartmentView['leaders'] }) {
  return (
    <section className={CARD}>
      <h2 className="portal-h2">Trưởng ban</h2>
      {leaders.length === 0 ? (
        <p className="mt-2 text-[#4F6178]">Chưa có trưởng ban.</p>
      ) : (
        leaders.map((leader) => (
          <div key={leader.id} className="mt-2.5 flex items-center gap-3">
            <PersonAvatar name={leader.fullName} src={leader.avatarUrl} size={52} />
            <div>
              <Link to={`/portal/members/${leader.id}`} className="font-extrabold text-ink no-underline hover:underline">
                {leader.fullName}
              </Link>
              {leader.expiresAt && <p className="text-[14px] text-[#4F6178]">Quản lý ban đến {formatDate(leader.expiresAt)}</p>}
            </div>
          </div>
        ))
      )}
    </section>
  )
}

function MemberBlock({ total, items, href }: { total: number; items: DepartmentView['members']['items']; href: string }) {
  return (
    <section className={CARD}>
      <h2 className="portal-h2">Thành viên</h2>
      {items.length === 0 ? (
        <p className="mt-2 text-[#4F6178]">Chưa có thành viên.</p>
      ) : (
        <ul className="mt-3 grid grid-cols-3 gap-3">
          {items.map((m) => (
            <li key={m.id}>
              <Link to={`/portal/members/${m.id}`} className="flex flex-col items-center gap-1.5 text-center text-ink no-underline">
                <PersonAvatar name={m.fullName} src={m.avatarUrl} size={56} />
                <span className="text-[15px] font-extrabold">{m.fullName.split(/\s+/).slice(-2).join(' ')}</span>
                {m.skill && <span className="text-[13px] text-[#4F6178]">{m.skill}</span>}
              </Link>
            </li>
          ))}
        </ul>
      )}
      <p className="mt-3">
        <Link to={href} className="font-bold text-apc-blue underline">
          Xem cả {total} thành viên
        </Link>
      </p>
    </section>
  )
}

function MembersTab({ departmentId }: { departmentId: string }) {
  const [page, setPage] = useState(1)
  const members = useApi<Page<DirectoryMember>>(`/portal/members?departmentId=${encodeURIComponent(departmentId)}&page=${page}&pageSize=${MEMBER_PAGE_SIZE}`)
  const items = members.data?.items ?? []
  return (
    <section className={`${CARD} min-w-0 flex-1`}>
      <h2 className="portal-h2">Thành viên</h2>
      <AsyncState loading={members.loading} error={members.error} empty={items.length === 0} emptyText="Ban chưa có thành viên." onRetry={members.reload}>
        <ul className="mt-3 grid grid-cols-2 gap-4 sm:grid-cols-4 lg:grid-cols-6">
          {items.map((m) => (
            <li key={m.id}>
              <Link to={`/portal/members/${m.id}`} className="flex flex-col items-center gap-1.5 text-center text-ink no-underline">
                <PersonAvatar name={m.fullName} src={m.avatarUrl} size={56} />
                <span className="text-[15px] font-extrabold">{m.fullName}</span>
                {m.skills[0] && <span className="text-[13px] text-[#4F6178]">{m.skills[0]}</span>}
              </Link>
            </li>
          ))}
        </ul>
        <div className="mt-4">
          <Pagination currentPage={page} totalPages={Math.max(1, Math.ceil((members.data?.total ?? 0) / MEMBER_PAGE_SIZE))} onPageChange={setPage} />
        </div>
      </AsyncState>
    </section>
  )
}

function EventsTab({ events }: { events: DepartmentView['events'] }) {
  return (
    <section className={`${CARD} min-w-0 flex-1`}>
      <h2 className="portal-h2">Sự kiện của ban</h2>
      {events.length === 0 ? (
        <p className="mt-2 text-[#4F6178]">Ban chưa có sự kiện nào.</p>
      ) : (
        <ul className="mt-3 grid gap-3">
          {events.map((e) => {
            const p = vnParts(e.startAt)
            return (
              <li key={e.id}>
                <Link to={`/portal/events/${e.id}`} className="flex items-center gap-4 text-ink no-underline">
                  <span className="grid w-14 shrink-0 place-items-center rounded-lg bg-[#DCE9FA] py-1.5 text-[#0B4A94]">
                    <b className="font-display text-[22px] leading-none">{p.day}</b>
                    <span className="text-[12px] font-bold">Th{p.month}</span>
                  </span>
                  <span>
                    <b className="block">{e.title}</b>
                    <span className="text-[14px] text-[#4F6178]">
                      {formatDate(e.startAt)}
                      {e.location ? ` · ${e.location}` : ''}
                      {e.status === 'CANCELLED' ? ' · Đã hủy' : ''}
                    </span>
                  </span>
                </Link>
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}
