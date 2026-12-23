import { Fragment, useEffect, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'

import { AsyncState } from '../../../components/AsyncState'
import { Button } from '../../../components/Button'
import { buttonClass } from '../../../components/buttonClass'
import { Icon } from '../../../components/Icon'
import { ListHead } from '../../../components/ListHead'
import { PersonAvatar } from '../../../components/PersonAvatar'
import { SearchField } from '../../../components/SearchField'
import { SortHandle } from '../../../components/SortHandle'
import { Switch } from '../../../components/Switch'
import { useApi } from '../../../hooks/useApi'
import { useAuth } from '../../../hooks/useAuth'
import { useToast } from '../../../hooks/useToast'
import { api, ApiError } from '../../../lib/api'
import { hasRole } from '../../../lib/auth'
import { uploadedImage } from '../../../lib/image'
import { moveItem } from '../../../lib/moveItem'
import { projectImage, STAGES } from '../../../lib/project'
import { type AdminProjectPage, type AdminProjectRow, namesText, PROJECTS } from './projects'

const FACES = 9
// Dự án chưa có ảnh: ô màu theo vị trí, để danh sách không lặp một màu.
const COVERS = ['bg-apc-blue', 'bg-apc-red', 'bg-ink']

type RowProps = { project: AdminProjectRow; place: number; onHome: boolean; board: boolean; busy: boolean; onMove: ((by: -1 | 1) => void) | undefined; onToggle: (shown: boolean) => void }

function ProjectRow({ project, place, onHome, board, busy, onMove, onToggle }: RowProps) {
  const cover = projectImage(project.thumbnailUrl)
  const stage = STAGES[project.stage]
  const shown = project.status === 'PUBLISHED'
  const everyone = project.namedCount === project.people.length
  return (
    <li className="project-row">
      {onMove && <SortHandle label={`Dời ${project.title}`} onMove={onMove} />}
      <span aria-hidden className={`grid h-10 w-10 shrink-0 place-items-center rounded-[10px] text-[17px] font-extrabold ${onHome ? 'bg-ink text-paper' : 'bg-soft text-muted'}`}>
        {place}
      </span>
      {cover ? (
        <img {...uploadedImage(cover, '140px')} alt="" width={112} height={76} loading="lazy" className="h-[76px] w-28 shrink-0 rounded-[10px] bg-soft object-cover object-top" />
      ) : (
        <span className={`grid h-[76px] w-28 shrink-0 place-items-center rounded-[10px] text-paper ${COVERS[place % COVERS.length]}`}>
          <Icon name="rocket_launch" className="text-[38px]" />
        </span>
      )}
      <div className="min-w-0 flex-1 basis-[260px]">
        <h2 className="font-display text-[20px] font-bold leading-[1.2] [overflow-wrap:anywhere]">
          <Link to={`${PROJECTS}/${project.id}`} className="tap hover:text-apc-blue hover:underline">
            {project.title}
          </Link>
          <span className={`ml-2 inline-block whitespace-nowrap rounded-[7px] px-[9px] py-0.5 align-middle font-body text-[14px] font-extrabold ${stage.tag}`}>{stage.label}</span>
          {project.hasEdits && <span className="ml-2 inline-block rounded-[7px] bg-apc-gold-pale px-[9px] py-0.5 align-middle font-body text-[14px] font-extrabold text-[#6B4700]">Có chỗ chưa đưa lên web</span>}
        </h2>
        {project.summary && <p className="mt-0.5 line-clamp-2 text-[16px] text-muted">{project.summary}</p>}
        <div className="mt-1.5 flex flex-wrap items-center gap-x-2.5 gap-y-1">
          {project.people.length > 0 && (
            <span aria-hidden className="flex">
              {project.people.slice(0, FACES).map((person) => (
                <PersonAvatar key={person.userId} name={person.fullName} src={person.avatarUrl} size={38} className="-ml-2.5 ring-2 ring-paper first:ml-0" />
              ))}
            </span>
          )}
          <p className={`flex items-center gap-1.5 text-[15px] font-bold ${everyone ? 'text-muted' : 'text-[#6B4700]'}`}>
            {!everyone && <Icon name="visibility_off" className="text-[19px]" />}
            {namesText(project.people.length, project.namedCount)}
          </p>
        </div>
      </div>
      <div className="ml-auto flex flex-wrap items-center gap-x-2.5">
        <Switch label="Hiện trên web" checked={shown} disabled={!board || busy} onChange={onToggle} />
        <Link to={`${PROJECTS}/${project.id}`} className={buttonClass('blue')}>
          <Icon name="edit" className="text-[20px]" />
          Sửa
          <span className="sr-only"> {project.title}</span>
        </Link>
      </div>
    </li>
  )
}

/** Dự án của CLB theo thứ tự trên web. Trưởng ban chỉ thấy dự án của ban mình, không xếp và không đưa lên web. */
export function AdminProjectListPage() {
  const { user } = useAuth()
  const board = hasRole(user, 'BOARD')
  const toast = useToast()
  const [params, setParams] = useSearchParams()
  const q = params.get('q') ?? ''
  const { data, loading, refreshing, error, reload } = useApi<AdminProjectPage>(`${PROJECTS}?${new URLSearchParams({ pageSize: '100', ...(q ? { q } : {}) })}`, undefined, { keepPrevious: true })
  const [busy, setBusy] = useState(false)
  /** thứ tự đang xếp, chưa lưu xong */
  const [moved, setMoved] = useState<AdminProjectRow[] | null>(null)
  const [seen, setSeen] = useState(data)
  if (seen !== data) {
    setSeen(data)
    setMoved(null)
  }
  const projects = moved ?? data?.items ?? []

  const search = (value: string) => setParams(value ? { q: value } : {}, { replace: true })
  const explain = (caught: unknown) => toast(caught instanceof ApiError ? caught.message : 'Tụi mình chưa làm được. Bạn thử lại giúp nhé.')

  // Kéo qua nhiều dòng thì chỉ lưu một lần, khi đã dừng tay. Rời trang trước lúc đó thì lưu luôn.
  const saveOrder = useRef<() => void>(undefined)
  useEffect(() => {
    if (!moved) return
    const send = () => {
      saveOrder.current = undefined
      api(`${PROJECTS}/order`, { method: 'PUT', body: { ids: moved.map((project) => project.id) } })
        .catch(explain)
        .finally(reload)
    }
    saveOrder.current = send
    const timer = setTimeout(send, 600)
    return () => clearTimeout(timer)
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- chỉ hẹn giờ lại khi thứ tự đổi
  }, [moved])
  useEffect(() => () => saveOrder.current?.(), [])

  async function toggle(project: AdminProjectRow, shown: boolean) {
    if (busy) return
    setBusy(true)
    try {
      await api(`${PROJECTS}/${project.id}/status`, { method: 'PATCH', body: { action: shown ? 'publish' : 'unpublish', updatedAt: project.updatedAt } })
      toast(shown ? `${project.title} đã lên web` : `Đã ẩn ${project.title} khỏi web`)
    } catch (caught) {
      explain(caught)
    } finally {
      setBusy(false)
      reload()
    }
  }

  const sortable = board && !q && (data?.total ?? 0) <= projects.length
  // Đang xếp thì tính lại ngay ba dự án của trang chủ, không chờ lưu xong.
  const home = sortable ? projects.filter((project) => project.status === 'PUBLISHED').slice(0, 3) : projects.filter((project) => project.onHome)

  return (
    <main>
      <h1 className="sr-only">Dự án</h1>
      <ListHead
        tabs={
          <div className="flex max-sm:w-full">
            <SearchField label="Tìm dự án" value={q} onSearch={search} />
          </div>
        }
        action={
          <Link to={`${PROJECTS}/new`} className={buttonClass()}>
            <Icon name="add" className="text-[20px]" />
            Thêm dự án
          </Link>
        }
      />
      {!board && <p className="mb-3 text-muted">Bạn soạn dự án của ban mình ở đây. Dự án soạn xong thì bạn nhắn Ban Chủ nhiệm bật “Hiện trên web” nhé.</p>}
      <AsyncState
        loading={loading}
        error={error}
        refreshing={refreshing && !moved}
        empty={projects.length === 0}
        filtered={!!q}
        emptyText={q ? `Không thấy dự án nào tên “${q}”` : 'Chưa có dự án nào'}
        emptyNote={q ? undefined : 'Bạn thêm dự án đầu tiên rồi kể cho mọi người nghe nhé.'}
        emptyAction={
          q && (
            <Button variant="blue" onClick={() => search('')}>
              Bỏ tìm
            </Button>
          )
        }
        onRetry={reload}
      >
        <ol className="grid gap-2.5">
          {projects.map((project, index) => (
            <Fragment key={project.id}>
              <ProjectRow
                project={project}
                place={index + 1}
                onHome={home.includes(project)}
                board={board}
                busy={busy || refreshing || moved !== null}
                onMove={sortable ? (by) => setMoved((current) => moveItem(current ?? projects, project.id, by)) : undefined}
                onToggle={(shown) => void toggle(project, shown)}
              />
              {/* Đường kẻ nằm sau dự án cuối cùng có ở trang chủ. */}
              {sortable && project === home.at(-1) && <li className="project-cut [text-wrap:balance]">Trang chủ hiện 3 dự án đầu, kéo để đổi thứ tự</li>}
            </Fragment>
          ))}
        </ol>
      </AsyncState>
    </main>
  )
}
