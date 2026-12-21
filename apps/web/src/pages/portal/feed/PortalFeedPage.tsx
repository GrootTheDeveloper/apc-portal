import { type ChangeEvent, type FormEvent, useEffect, useRef, useState } from 'react'
import { Link, NavLink } from 'react-router-dom'

import { PersonAvatar } from '../../../components/PersonAvatar'
import { Seo } from '../../../components/Seo'
import { useApi } from '../../../hooks/useApi'
import { useAuth } from '../../../hooks/useAuth'
import { api, ApiError, type Page } from '../../../lib/api'
import { hasRole } from '../../../lib/auth'
import { formatTime, vnParts } from '../../../lib/format'
import type { AboutData } from '../../about/types'
import type { PortalEventListItem } from '../events/types'
import type { DirectoryMember } from '../members/types'
import { PostList } from './PostList'

const POST_MAX = 2000
const MARK_COLORS = ['red', 'gold', 'blue']

const errorText = (error: unknown) => (error instanceof ApiError ? error.message : 'Đã có lỗi xảy ra. Vui lòng thử lại.')

/** Bảng tin thành viên (docs/09-feed.md): ba cột lối tắt / bài đăng / sự kiện và thành viên mới, theo bản thiết kế Feed. */
export function PortalFeedPage() {
  const { user } = useAuth()
  const [refresh, setRefresh] = useState(0)
  const about = useApi<AboutData>('/public/about')
  const canPost = hasRole(user, 'BOARD') || hasRole(user, 'DEPARTMENT_MANAGER')
  const department = about.data?.departments.find((d) => d.id === user?.departmentId)

  const shortcuts = [
    { to: '/portal/feed', label: 'Bảng tin' },
    { to: '/portal/events', label: 'Sự kiện' },
    { to: '/portal/documents', label: 'Tài liệu' },
    { to: '/portal/members', label: 'Thành viên' },
    ...(department ? [{ to: '/portal/department', label: department.name }] : []),
  ]

  return (
    <main className="flex items-start gap-6 pt-3 md:pt-4">
      <Seo title="Bảng tin — APC Portal" robots="noindex, nofollow" path="/portal/feed" />
      <nav aria-label="Lối tắt" className="max-w-[240px] flex-[1_1_200px] max-lg:hidden">
        <p className="px-3 pb-2.5">
          <span aria-hidden className="mark-stack inline-block w-[30px]">
            {MARK_COLORS.map((color) => (
              <img key={color} src={`/assets/home/mark/mark-${color}.png`} alt="" />
            ))}
          </span>
        </p>
        <ul className="grid gap-0.5">
          {shortcuts.map((item) => (
            <li key={item.to}>
              <NavLink
                to={item.to}
                end
                className={({ isActive }) => `flex min-h-11 items-center rounded-lg px-3 font-bold ${isActive ? 'bg-[#DCE9FA] text-[#0B4A94]' : 'text-ink hover:bg-soft'}`}
              >
                {item.label}
              </NavLink>
            </li>
          ))}
        </ul>
      </nav>

      <div className="grid min-w-0 max-w-[680px] flex-[999_1_480px] gap-4">
        <h1 className="font-display text-[24px] font-bold md:sr-only">Bảng tin</h1>
        {canPost && <Composer departments={about.data?.departments ?? []} onPosted={() => setRefresh(refresh + 1)} />}
        <PostList key={refresh} />
      </div>

      <aside className="grid max-w-[320px] flex-[1_1_280px] gap-4 max-md:hidden">
        <UpcomingEvents />
        <NewMembers />
      </aside>
    </main>
  )
}

const DATE_TONES = ['bg-[#DCE9FA] text-[#0B4A94]', 'bg-apc-gold-pale text-[#6B4700]']

function UpcomingEvents() {
  const events = useApi<Page<PortalEventListItem>>('/portal/events?page=1&pageSize=8')
  // Chỉ sự kiện còn hiệu lực: bỏ đã hủy và đã qua.
  const [now] = useState(() => Date.now())
  const upcoming = (events.data?.items ?? []).filter((e) => e.status === 'PUBLISHED' && new Date(e.endAt).getTime() > now).slice(0, 3)
  return (
    <section className="portal-card px-[18px] py-4">
      <h2 className="portal-h2">Sự kiện sắp tới</h2>
      {events.loading && <p className="mt-2.5 text-muted">Đang tải…</p>}
      {events.error && <p className="mt-2.5 text-muted">Không tải được sự kiện.</p>}
      {!events.loading && !events.error && upcoming.length === 0 && <p className="mt-2.5 text-muted">Chưa có sự kiện sắp tới.</p>}
      <ul className="mt-2.5 grid gap-3">
        {upcoming.map((event, index) => {
          const start = vnParts(event.startAt)
          return (
            <li key={event.id}>
              <Link to={`/portal/events/${event.id}`} className="flex items-center gap-3 text-ink no-underline hover:text-ink">
                <div className={`w-[52px] shrink-0 rounded-lg py-1 text-center ${DATE_TONES[index % 2]}`}>
                  <p className="font-display text-[22px] font-bold leading-none">{start.day}</p>
                  <p className="text-[12px] font-bold">Th{start.month}</p>
                </div>
                <div className="min-w-0">
                  <p className="text-[15px] font-extrabold">{event.title}</p>
                  <p className="text-[14px] text-muted">
                    {event.location ?? 'Trực tuyến'} · {formatTime(event.startAt)}
                  </p>
                </div>
              </Link>
            </li>
          )
        })}
      </ul>
      <p className="mt-3">
        <Link to="/portal/events" className="font-bold text-apc-blue underline">
          Xem tất cả sự kiện
        </Link>
      </p>
    </section>
  )
}

function NewMembers() {
  const members = useApi<Page<DirectoryMember>>('/portal/members?sort=newest&pageSize=3')
  const items = members.data?.items ?? []
  return (
    <section className="portal-card px-[18px] py-4">
      <h2 className="portal-h2">Thành viên mới</h2>
      {members.loading && <p className="mt-2.5 text-muted">Đang tải…</p>}
      {members.error && <p className="mt-2.5 text-muted">Không tải được danh sách.</p>}
      {!members.loading && !members.error && items.length === 0 && <p className="mt-2.5 text-muted">Chưa có thành viên mới.</p>}
      <ul className="mt-2.5 grid gap-2.5">
        {items.map((member) => (
          <li key={member.id} className="flex items-center gap-2.5">
            <PersonAvatar name={member.fullName} src={member.avatarUrl} size={36} />
            <div className="min-w-0">
              <Link to={`/portal/members/${member.id}`} className="block text-[15px] font-extrabold text-ink no-underline hover:underline">
                {member.fullName}
              </Link>
              {member.department && <p className="text-[14px] text-muted">{member.department.name}</p>}
            </div>
          </li>
        ))}
      </ul>
    </section>
  )
}

type Department = { id: string; name: string }

/** Ô soạn bài: chỉ Ban Chủ nhiệm và trưởng ban thấy. Ảnh tải lên trước (FEED_IMAGE), bài gửi kèm mã tệp. */
function Composer({ departments, onPosted }: { departments: Department[]; onPosted: () => void }) {
  const { user } = useAuth()
  const board = hasRole(user, 'BOARD')
  const managed = new Set(user?.roles.flatMap((r) => (r.role === 'DEPARTMENT_MANAGER' && r.departmentId ? [r.departmentId] : [])))
  const options = departments.filter((d) => board || managed.has(d.id))
  const [target, setTarget] = useState(board ? 'ALL' : '')
  const [body, setBody] = useState('')
  const [image, setImage] = useState<{ id: string; preview: string } | null>(null)
  const [uploading, setUploading] = useState(false)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')
  const area = useRef<HTMLTextAreaElement>(null)
  const value = target || options[0]?.id || ''

  // Ô nhập tự cao lên theo nội dung.
  useEffect(() => {
    const el = area.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${el.scrollHeight}px`
  }, [body])
  useEffect(() => () => {
    if (image) URL.revokeObjectURL(image.preview)
  }, [image])

  async function pick(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    setError('')
    setUploading(true)
    try {
      const form = new FormData()
      form.append('purpose', 'FEED_IMAGE') // purpose phải đứng trước file (server đọc tuần tự)
      form.append('file', file)
      const { id } = await api<{ id: string }>('/portal/files', { body: form })
      setImage({ id, preview: URL.createObjectURL(file) })
    } catch (caught) {
      setError(errorText(caught))
    } finally {
      setUploading(false)
    }
  }

  async function submit(event: FormEvent) {
    event.preventDefault()
    setPending(true)
    setError('')
    try {
      const scope = value === 'ALL' ? { audience: 'ALL' } : { audience: 'DEPARTMENT', departmentId: value }
      await api('/portal/feed', { method: 'POST', body: { ...scope, body, ...(image ? { imageFileId: image.id } : {}) } })
      setBody('')
      setImage(null)
      onPosted()
    } catch (caught) {
      setError(errorText(caught))
    } finally {
      setPending(false)
    }
  }

  return (
    <section className="portal-card px-4 py-3.5">
      <form onSubmit={submit}>
        <div className="flex items-start gap-2.5">
          <PersonAvatar name={user?.fullName ?? '?'} size={44} />
          <textarea
            ref={area}
            rows={1}
            aria-label="Soạn bài đăng"
            className="portal-round block min-w-0 flex-1 resize-none overflow-hidden !rounded-[22px] !py-2.5 leading-6"
            placeholder="Bạn muốn thông báo gì cho mọi người?"
            maxLength={POST_MAX}
            value={body}
            onChange={(event) => setBody(event.target.value)}
          />
        </div>
        {image && (
          <div className="relative mt-2.5 ml-[54px] w-fit">
            <img src={image.preview} alt="Ảnh sẽ đăng" className="max-h-48 rounded-lg" />
            <button
              type="button"
              aria-label="Bỏ ảnh"
              className="absolute right-1.5 top-1.5 grid h-8 w-8 place-items-center rounded-full bg-ink text-paper"
              onClick={() => setImage(null)}
            >
              ✕
            </button>
          </div>
        )}
        <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 border-t border-[var(--line)] pt-2.5">
          <label className="flex items-center gap-2 font-bold">
            Gửi tới
            <select className="field !min-h-10 !rounded-lg !border !border-[#9FB0C6] !px-2.5" value={value} onChange={(event) => setTarget(event.target.value)}>
              {board && <option value="ALL">Toàn CLB</option>}
              {options.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </select>
          </label>
          <div className="flex gap-2">
            <label className={`inline-flex min-h-11 items-center justify-center gap-1.5 rounded-lg px-3.5 font-bold text-ink shadow-[inset_0_0_0_1px_#9FB0C6] hover:bg-soft ${uploading ? 'cursor-wait opacity-60' : 'cursor-pointer'}`}>
              {uploading ? 'Đang tải…' : 'Thêm ảnh'}
              <input type="file" accept="image/jpeg,image/png,image/webp,image/gif" className="sr-only" disabled={uploading} onChange={pick} />
            </label>
            <button
              type="submit"
              className="inline-flex min-h-11 items-center justify-center rounded-lg bg-apc-red px-3.5 font-bold text-paper disabled:opacity-50"
              disabled={pending || uploading || body.trim() === '' || value === ''}
            >
              Đăng
            </button>
          </div>
        </div>
        <p className="mt-2 text-[13px] text-muted">Chỉ Ban Chủ nhiệm và trưởng ban thấy ô này. Thành viên xem, thích và bình luận.</p>
        {error && (
          <p role="alert" className="admin-note admin-note-red mt-2">
            {error}
          </p>
        )}
      </form>
    </section>
  )
}
