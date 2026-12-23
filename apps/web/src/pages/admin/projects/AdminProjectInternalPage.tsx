import { type ReactNode, useState } from 'react'
import { useParams, useSearchParams } from 'react-router-dom'

import { AsyncState } from '../../../components/AsyncState'
import { Button } from '../../../components/Button'
import { Icon } from '../../../components/Icon'
import { PersonAvatar } from '../../../components/PersonAvatar'
import { ProjectLogBox } from '../../../components/ProjectLogBox'
import { PageTitle } from '../../../components/Seo'
import { WebStateNote } from '../../../components/WebState'
import { useApi } from '../../../hooks/useApi'
import { useToast } from '../../../hooks/useToast'
import { safeHttpUrl } from '../../../lib/content'
import { formatDate } from '../../../lib/format'
import { shortName } from '../../portal/feed/text'
import { cohortLabel } from '../../portal/members/types'
import { MemberDialog, MilestoneDialog, OperationsDialog } from './InternalDialogs'
import { ProjectHead } from './ProjectHead'
import { type InternalMember, memberTime, type Milestone, type MissingKey, missingOperations, monthOf, type ProjectInternal, PROJECTS } from './projects'

const PANEL = 'rounded-[14px] border border-[#D5DDE8] px-4 md:px-[18px]'
const TITLE = 'font-display text-[22px] font-bold leading-[1.12] [overflow-wrap:anywhere]'

type Dialog = { kind: 'milestone'; milestone?: Milestone } | { kind: 'member'; member?: InternalMember } | { kind: 'operations'; only?: MissingKey }

/** Tab Nội bộ: mốc, ai làm phần nào, nhật ký và thông tin vận hành. Không phần nào ở đây hiện ra web, trừ tên người đã đồng ý. */
export function AdminProjectInternalPage() {
  const { id } = useParams<{ id: string }>()
  const { data, loading, error, reload } = useApi<ProjectInternal>(id ? `${PROJECTS}/${id}/internal` : null)
  return (
    <main>
      <AsyncState loading={loading} skeleton="record" error={error} empty={false} onRetry={reload}>
        {data && <Internal key={data.id} project={data} onChanged={reload} />}
      </AsyncState>
    </main>
  )
}

function Internal({ project, onChanged }: { project: ProjectInternal; onChanged: () => void }) {
  const toast = useToast()
  const [params, setParams] = useSearchParams()
  const locked = project.status === 'ARCHIVED'
  const [picked, setPicked] = useState<Dialog | null>(null)
  // Nút Thao tác ở tab bên kia mở thẳng hộp này bằng địa chỉ.
  const dialog: Dialog | null = picked ?? (params.get('edit') === 'operations' && !locked ? { kind: 'operations' } : null)
  const close = () => {
    setPicked(null)
    if (params.has('edit')) setParams({}, { replace: true })
  }
  const done = (message: string) => {
    close()
    toast(message)
    onChanged()
  }
  const working = project.members.filter((member) => !member.leftAt)
  const missing = locked ? [] : missingOperations(project, shortName)

  return (
    <>
      <PageTitle title={`Nội bộ ${project.title}`} />
      <ProjectHead project={project} memberCount={working.length} onChanged={onChanged} />

      <Milestones milestones={project.milestones} locked={locked} onOpen={(milestone) => setPicked({ kind: 'milestone', ...(milestone ? { milestone } : {}) })} />

      <div className="mt-4 grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_336px]">
        <div className="grid min-w-0 gap-4">
          <section aria-labelledby="project-team" className={`${PANEL} pb-1 pt-3.5`}>
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <h2 id="project-team" className={TITLE}>
                Ai làm phần nào
              </h2>
              {!locked && (
                <Button type="button" variant="outline" onClick={() => setPicked({ kind: 'member' })}>
                  <Icon name="person_add" className="text-[20px]" />
                  Thêm thành viên
                </Button>
              )}
            </div>
            {project.members.length === 0 ? (
              <p className="border-t border-[#D5DDE8] py-3 text-muted">Chưa có bạn nào trong nhóm. Bạn thêm người đầu tiên nhé.</p>
            ) : (
              <ul>
                {project.members.map((member) => (
                  <MemberRow key={member.userId} member={member} onOpen={locked ? undefined : () => setPicked({ kind: 'member', member })} />
                ))}
              </ul>
            )}
          </section>

          <section aria-labelledby="project-log" className={`${PANEL} pb-1.5 pt-3.5`}>
            <h2 id="project-log" className={TITLE}>
              Mỗi tuần một dòng
            </h2>
            <p className="mb-2 mt-0.5 text-[14.5px] text-muted">Bạn nào có tên trong dự án cũng có thể ghi cập nhật mà không cần quyền website.</p>
            <ProjectLogBox projectId={project.id} logs={project.logs} canLog={project.canLog && !locked} onDone={onChanged} />
          </section>
        </div>

        <aside aria-label="Vận hành" className="grid min-w-0 gap-3.5">
          {missing.length > 0 && (
            <section className="rounded-2xl bg-apc-gold-pale px-3.5 pb-4 pt-3.5">
              <h2 className={`mx-1 mb-2 ${TITLE}`}>Dự án còn thiếu {missing.length} mục</h2>
              <ul className="grid gap-2">
                {missing.map((item) => (
                  <li key={item.key} className="flex items-center gap-2.5 rounded-[10px] bg-paper py-2 pl-3 pr-2">
                    <b className="min-w-0 flex-1 text-[15px] leading-[1.3]">{item.label}</b>
                    <Button type="button" variant="outline" aria-label={`${item.action}: ${item.label}`} onClick={() => setPicked({ kind: 'operations', only: item.key })}>
                      {item.action}
                    </Button>
                  </li>
                ))}
              </ul>
            </section>
          )}
          <OperationsCard project={project} onEdit={locked ? undefined : () => setPicked({ kind: 'operations' })} />
        </aside>
      </div>

      {dialog?.kind === 'milestone' && <MilestoneDialog projectId={project.id} milestone={dialog.milestone} onClose={close} onDone={done} />}
      {dialog?.kind === 'member' && <MemberDialog projectId={project.id} member={dialog.member} onClose={close} onDone={done} />}
      {dialog?.kind === 'operations' && <OperationsDialog project={project} only={dialog.only} onClose={close} onDone={done} />}
    </>
  )
}

function Milestones({ milestones, locked, onOpen }: { milestones: readonly Milestone[]; locked: boolean; onOpen: (milestone?: Milestone) => void }) {
  const last = milestones.at(-1)
  const current = milestones.find((milestone) => !milestone.doneAt)
  return (
    <section aria-labelledby="project-milestones" className={`${PANEL} pb-4 pt-3.5`}>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 id="project-milestones" className={TITLE}>
          {last ? `Đường tới ${last.title}` : 'Các mốc của dự án'}
        </h2>
        {!locked && (
          <Button type="button" variant="text" onClick={() => onOpen()}>
            <Icon name="add" className="text-[20px]" />
            Thêm mốc
          </Button>
        )}
      </div>
      {milestones.length === 0 ? (
        <p className="text-muted">Dự án chưa có mốc nào. Bạn thêm vài mốc để cả nhóm biết mình đang tới đâu nhé.</p>
      ) : (
        <ol className="milestones">
          {milestones.map((milestone) => {
            const state = milestone.doneAt ? 'done' : milestone === last ? 'last' : milestone === current ? 'now' : 'next'
            const content = (
              <>
                <span aria-hidden className="milestone-dot">
                  {state === 'done' && <Icon name="check" className="text-[20px]" />}
                  {state === 'last' && <Icon name="flag" className="text-[20px]" />}
                </span>
                <span className="min-w-0 leading-[1.3]">
                  <b className="block">
                    {state === 'now' ? 'Đang làm' : state === 'next' ? formatDate(milestone.date) : monthOf(milestone.date)}
                    {state === 'done' && <span className="sr-only">, đã xong</span>}
                  </b>
                  <span className="text-[14.5px] text-muted [overflow-wrap:anywhere]">{milestone.title}</span>
                </span>
              </>
            )
            return (
              <li key={milestone.id} data-state={state}>
                {locked ? (
                  <div>{content}</div>
                ) : (
                  <button type="button" title="Bấm để sửa mốc" onClick={() => onOpen(milestone)}>
                    {content}
                  </button>
                )}
              </li>
            )
          })}
        </ol>
      )}
    </section>
  )
}

function MemberRow({ member, onOpen }: { member: InternalMember; onOpen: (() => void) | undefined }) {
  const tag = member.leftAt ? { text: 'Đã rời nhóm', className: 'bg-soft text-muted' } : member.isMentor ? { text: 'Hướng dẫn', className: 'bg-apc-blue-pale text-[#0B4A94]' } : null
  const time = memberTime(member)
  return (
    <li className={`flex min-h-[58px] items-center gap-3 border-t border-[#D5DDE8] py-1.5 ${member.leftAt ? 'text-muted' : ''}`}>
      <PersonAvatar name={member.fullName} src={member.avatarUrl} size={40} />
      <div className="grid min-w-0 flex-1 items-center gap-x-3 sm:grid-cols-[minmax(0,1fr)_214px]">
        <p className="min-w-0 leading-[1.3] [overflow-wrap:anywhere]">
          {onOpen ? (
            <button type="button" className="text-left font-extrabold hover:text-apc-blue hover:underline" onClick={onOpen}>
              {member.fullName}
              <span className="sr-only"> (sửa phần việc)</span>
            </button>
          ) : (
            <b>{member.fullName}</b>
          )}
          {time && <span className="block text-[14.5px] text-muted">{time}</span>}
          {member.web && <WebStateNote state={member.web} />}
        </p>
        <p className="min-w-0 text-[15px] font-bold [overflow-wrap:anywhere]">{member.part ?? <span className="font-normal text-muted">Chưa ghi phần việc</span>}</p>
      </div>
      <p className="shrink-0 text-right empty:hidden sm:w-[110px] sm:empty:block">{tag && <span className={`inline-block whitespace-nowrap rounded-[7px] px-[9px] py-0.5 text-[14px] font-extrabold ${tag.className}`}>{tag.text}</span>}</p>
    </li>
  )
}

const withoutScheme = (url: string) => url.replace(/^https?:\/\//, '').replace(/\/$/, '')

function OperationsCard({ project, onEdit }: { project: ProjectInternal; onEdit: (() => void) | undefined }) {
  const { repository, host, keeper, backupKeeper, domainExpiresAt, backupNote, setupGuideUrl } = project.operations
  const person = (value: typeof keeper) => (value ? { main: value.fullName, note: cohortLabel(value.cohort) } : { main: 'Chưa có ai' })
  const rows: { icon: string; label: string; main: ReactNode; note?: ReactNode }[] = [
    { icon: 'code', label: 'Kho mã nguồn', main: repository ? <OutLink url={repository} /> : 'Chưa có link' },
    { icon: 'dns', label: 'Đang chạy ở', main: host ?? 'Chưa ghi', note: project.projectUrl && <OutLink url={project.projectUrl} /> },
    { icon: 'key', label: 'Phụ trách máy chủ', ...person(keeper) },
    { icon: 'support_agent', label: 'Dự phòng', ...person(backupKeeper) },
    { icon: 'event', label: 'Tên miền hết hạn', main: domainExpiresAt ? formatDate(domainExpiresAt) : 'Chưa ghi' },
    { icon: 'save', label: 'Sao lưu', main: backupNote ?? 'Chưa ghi' },
    ...(setupGuideUrl ? [{ icon: 'menu_book', label: 'Hướng dẫn cài đặt lại từ đầu', main: <OutLink url={setupGuideUrl} /> }] : []),
  ]
  return (
    <section aria-labelledby="project-operations" className="on-ink rounded-2xl bg-ink px-[18px] pb-2 pt-3.5 text-paper">
      <div className="mb-1.5 flex items-start justify-between gap-2">
        <h2 id="project-operations" className={`min-w-0 self-center ${TITLE}`}>
          Thông tin vận hành {project.title}
        </h2>
        {onEdit && (
          <button type="button" aria-label="Sửa thông tin vận hành" title="Sửa thông tin vận hành" className="-mr-2 grid h-11 w-11 shrink-0 place-items-center rounded-lg text-apc-gold-soft hover:bg-paper/15" onClick={onEdit}>
            <Icon name="edit" />
          </button>
        )}
      </div>
      <dl>
        {rows.map((row) => (
          <div key={row.label} className="flex gap-[11px] border-t border-paper/20 py-2.5">
            <Icon name={row.icon} className="mt-0.5 text-[22px] text-apc-gold-soft" />
            <div className="min-w-0 leading-[1.35] [overflow-wrap:anywhere]">
              <dt className="text-[14px] text-[#C9D6E6]">{row.label}</dt>
              <dd className="font-extrabold">
                {row.main}
                {row.note && <span className="block text-[14.5px] font-normal text-[#C9D6E6]">{row.note}</span>}
              </dd>
            </div>
          </div>
        ))}
      </dl>
    </section>
  )
}

const OutLink = ({ url }: { url: string }) => (
  <a href={safeHttpUrl(url)} target="_blank" rel="noopener noreferrer" className="hover:underline">
    {withoutScheme(url)}
    <span className="sr-only"> (mở tab mới)</span>
  </a>
)
