import { type ReactNode, useState } from 'react'
import { useParams } from 'react-router-dom'

import { AsyncState } from '../../../../components/AsyncState'
import { Button } from '../../../../components/Button'
import { pillClass } from '../../../../components/buttonClass'
import { Icon } from '../../../../components/Icon'
import { MascotState } from '../../../../components/MascotState'
import { PersonAvatar } from '../../../../components/PersonAvatar'
import { WebStateNote } from '../../../../components/WebState'
import { useApi } from '../../../../hooks/useApi'
import { useAuth } from '../../../../hooks/useAuth'
import { useToast } from '../../../../hooks/useToast'
import { api, ApiError } from '../../../../lib/api'
import { formatVnd } from '../../../../lib/money'
import { shortName } from '../../plan/plan'
import { paperDeadline } from '../eventForm'
import { EventTabHead } from '../EventHeader'
import type { EventPaperKind } from '../types'
import { AUTO_NOTES, CLUB_ROLES, type ClubRole, dueText, type Organizer, PAPERS, paperText, phaseSpan, PHASES, type Prep, type PrepTask } from './prep'
import { BudgetDialog, LeadDialog, OrganizerDialog, PaperDialog, RemindDialog, TaskDialog, TemplateDialog } from './PrepDialogs'

type Dialog =
  | { name: 'task'; task?: PrepTask }
  | { name: 'template' }
  | { name: 'remind'; task: PrepTask }
  | { name: 'organizer'; organizer?: Organizer }
  | { name: 'lead' }
  | { name: 'budget' }
  | { name: 'paper'; kind: EventPaperKind }

/** PAGE-MGT-EVT-07: tab Chuẩn bị của một buổi: ai lo việc gì, giấy tờ với trường tới đâu. */
export function AdminEventPrepPage() {
  const { id } = useParams<{ id: string }>()
  const { data, loading, error, reload } = useApi<Prep>(id ? `/admin/events/${id}/prep` : null)
  return (
    <main>
      <EventTabHead id={id} onChanged={reload} />
      <AsyncState loading={loading} error={error} empty={false} onRetry={reload}>
        {data && id && <PrepContent key={id} id={id} prep={data} reload={reload} />}
      </AsyncState>
    </main>
  )
}

function PrepContent({ id, prep, reload }: { id: string; prep: Prep; reload: () => void }) {
  const toast = useToast()
  const [dialog, setDialog] = useState<Dialog | null>(null)
  const close = () => setDialog(null)
  const { tasks, editable } = prep
  const done = tasks.filter((task) => task.doneAt).length
  const late = tasks.filter((task) => task.late).length

  /** Việc đổi ngay khi bấm: lưu, tải lại, lỗi thì báo ở cuối màn. */
  async function quick(path: string, method: 'PATCH' | 'PUT' | 'DELETE', body?: unknown) {
    try {
      await api(`/admin/events/${id}/${path}`, { method, body })
      return true
    } catch (caught) {
      toast(caught instanceof ApiError ? caught.message : 'Tụi mình chưa lưu được, bạn thử lại nhé.')
      return false
    } finally {
      reload()
    }
  }
  function saved(message: string) {
    close()
    reload()
    toast(message)
  }

  const buttons = editable && (
    <div className="flex flex-wrap gap-2.5">
      <Button type="button" onClick={() => setDialog({ name: 'task' })}>
        <Icon name="add" className="text-[20px]" />
        Thêm việc
      </Button>
      <Button type="button" variant="outline" onClick={() => setDialog({ name: 'template' })}>
        <Icon name="content_copy" className="text-[20px]" />
        Chép việc từ mẫu
      </Button>
    </div>
  )

  return (
    <>
      <div className="grid items-start gap-5 text-[16px] lg:grid-cols-[minmax(0,1fr)_340px] xl:grid-cols-[minmax(0,1fr)_368px] min-[1700px]:grid-cols-[minmax(0,1fr)_720px]">
        <div className="grid min-w-0 gap-[18px]">
          {tasks.length === 0 ? (
            <MascotState
              kind="empty"
              title="Buổi này chưa có việc nào"
              text={editable ? 'Bạn chép việc từ mẫu cho nhanh, rồi thêm bớt cho hợp với buổi này nhé.' : 'Buổi này đã khép lại nên không thêm việc được nữa.'}
              action={buttons}
            />
          ) : (
            <>
              <div className="flex flex-wrap items-center gap-x-3.5 gap-y-2">
                <h2 className="font-display text-[27px] font-extrabold leading-tight max-sm:text-[23px]">
                  Đã xong {done} trên {tasks.length} việc
                </h2>
                <div aria-hidden className="h-[9px] min-w-[120px] flex-1 overflow-hidden rounded-full bg-[#DDE4EE]">
                  <div className="h-full rounded-full bg-apc-blue" style={{ width: `${(done / tasks.length) * 100}%` }} />
                </div>
                {late > 0 && <span className="rounded-[7px] bg-apc-red-pale px-[11px] py-1 text-[15px] font-extrabold text-apc-red-deep">{late} việc quá hạn</span>}
              </div>
              {PHASES.map(({ key, label }) => {
                // Việc cũ chưa ghi chặng thì xếp vào Trước buổi.
                const items = tasks.filter((task) => (task.phase ?? 'BEFORE') === key)
                const noPhoto = key === 'DURING' && prep.noPhoto.length > 0
                if (items.length === 0 && !noPhoto) return null
                return (
                  <section key={key}>
                    <h2 className="mb-1 ml-0.5 flex flex-wrap items-baseline gap-x-2.5 font-display text-[21px] font-bold leading-tight">
                      {label}
                      <span className="font-body text-[15px] text-muted">{phaseSpan(key, prep)}</span>
                    </h2>
                    <ul>
                      {items.map((task) => (
                        <TaskRow
                          key={task.id}
                          task={task}
                          startAt={prep.startAt}
                          editable={editable}
                          onToggle={(checked) => quick(`tasks/${task.id}`, 'PATCH', { done: checked })}
                          onEdit={() => setDialog({ name: 'task', task })}
                          onRemind={() => setDialog({ name: 'remind', task })}
                        />
                      ))}
                    </ul>
                    {noPhoto && (
                      <p className="mt-2 flex items-center gap-2.5 rounded-[11px] bg-apc-gold-pale px-3.5 py-2.5 font-extrabold">
                        <Icon name="no_photography" className="text-[22px] text-[#8A5B00]" />
                        <span className="min-w-0 [overflow-wrap:anywhere]">Không đăng ảnh có {prep.noPhoto.map(shortName).join(', ')}</span>
                      </p>
                    )}
                  </section>
                )
              })}
              {buttons}
            </>
          )}
        </div>

        <aside className="grid min-w-0 gap-3.5 min-[1700px]:block min-[1700px]:columns-2 min-[1700px]:gap-3.5 min-[1700px]:[&>*]:mb-3.5 min-[1700px]:[&>*]:break-inside-avoid">
          <Organizers
            prep={prep}
            onAdd={() => setDialog({ name: 'organizer' })}
            onEdit={(organizer) => setDialog({ name: 'organizer', organizer })}
            onLead={() => setDialog({ name: 'lead' })}
            onRole={(clubRole) => quick('wrap-up', 'PATCH', { clubRole })}
          />
          <Budget prep={prep} onEdit={() => setDialog({ name: 'budget' })} />
          <Papers id={id} prep={prep} onOpen={(kind) => setDialog({ name: 'paper', kind })} />
          {prep.previous && (
            <section className="rounded-2xl bg-apc-gold px-[17px] pb-[17px] pt-[15px]">
              <h2 className="font-extrabold">Lần trước tụi mình tổ chức buổi tương tự</h2>
              <p className="mt-0.5 flex items-baseline gap-2.5">
                <b className="font-display text-[52px] font-extrabold leading-[1.05]">{prep.previous.presentCount}</b>
                <span className="min-w-0 font-extrabold [overflow-wrap:anywhere]">người tham dự {prep.previous.title}</span>
              </p>
              {prep.previous.handoverNote && <p className="mt-2 whitespace-pre-line rounded-[11px] bg-paper px-[13px] py-[11px] [overflow-wrap:anywhere]">{prep.previous.handoverNote}</p>}
            </section>
          )}
        </aside>
      </div>

      {dialog?.name === 'task' && (
        <TaskDialog
          id={id}
          prep={prep}
          task={dialog.task}
          onClose={close}
          onDone={saved}
          onArchive={async (task) => {
            close()
            if (await quick(`tasks/${task.id}`, 'PATCH', { archived: true })) toast(`Đã bỏ “${task.title}”`, { label: 'Hoàn tác', onClick: () => void quick(`tasks/${task.id}`, 'PATCH', { archived: false }) })
          }}
        />
      )}
      {dialog?.name === 'template' && <TemplateDialog id={id} prep={prep} onClose={close} onDone={saved} />}
      {dialog?.name === 'remind' && <RemindDialog task={dialog.task} eventTitle={prep.title} onClose={close} />}
      {dialog?.name === 'organizer' && (
        <OrganizerDialog
          id={id}
          prep={prep}
          organizer={dialog.organizer}
          onClose={close}
          onDone={saved}
          onRemove={async (person) => {
            close()
            if (await quick(`organizers/${person.id}`, 'DELETE'))
              toast(`${shortName(person.fullName)} đã rời ban tổ chức`, { label: 'Hoàn tác', onClick: () => void quick(`organizers/${person.id}`, 'PUT', { isLead: false, label: person.label }) })
          }}
        />
      )}
      {dialog?.name === 'lead' && <LeadDialog id={id} prep={prep} onClose={close} onDone={saved} />}
      {dialog?.name === 'budget' && <BudgetDialog id={id} prep={prep} onClose={close} onDone={saved} />}
      {dialog?.name === 'paper' && <PaperDialog id={id} kind={dialog.kind} paper={prep.papers.find((paper) => paper.kind === dialog.kind)} onClose={close} onDone={saved} />}
    </>
  )
}

type TaskRowProps = { task: PrepTask; startAt: string; editable: boolean; onToggle: (checked: boolean) => Promise<boolean>; onEdit: () => void; onRemind: () => void }

function TaskRow({ task, startAt, editable, onToggle, onEdit, onRemind }: TaskRowProps) {
  const { user } = useAuth()
  // Vừa bấm thì hiện ngay ý người bấm, tới khi tải lại xong (`task` mới). Không khóa ô để bàn phím giữ được chỗ đang đứng.
  const [wanted, setWanted] = useState<{ task: PrepTask; done: boolean } | null>(null)
  const pending = wanted?.task === task
  const done = pending ? wanted.done : task.doneAt !== null
  const name = <span className={done ? 'text-muted line-through' : ''}>{task.title}</span>
  return (
    <li className={`flex min-h-[50px] flex-wrap items-center gap-x-1.5 border-b border-[#D5DDE8] pr-3.5 sm:flex-nowrap sm:gap-x-3 ${task.late ? 'rounded-[11px] border-transparent bg-apc-red-pale' : ''}`}>
      <label className={`relative grid h-11 w-11 shrink-0 place-items-center sm:-mr-2.5 sm:ml-1 ${task.auto || !editable ? '' : 'cursor-pointer'}`}>
        <input
          type="checkbox"
          aria-label={`Đã xong: ${task.title}`}
          title={task.auto ? AUTO_NOTES[task.auto] : undefined}
          checked={done}
          disabled={!!task.auto || !editable}
          aria-busy={pending}
          onChange={async (event) => {
            if (pending) return
            setWanted({ task, done: event.target.checked })
            if (!(await onToggle(event.target.checked))) setWanted(null)
          }}
          className={`peer h-[26px] w-[26px] appearance-none rounded-[7px] border-2 bg-paper checked:border-apc-blue checked:bg-apc-blue ${task.late ? 'border-apc-red' : 'border-[#8093AD]'} ${pending ? 'opacity-50' : ''}`}
        />
        <Icon name="check" className="pointer-events-none !absolute !hidden text-[19px] text-paper peer-checked:!block" />
      </label>
      <div className="min-w-0 flex-1 py-1 font-bold leading-snug [overflow-wrap:anywhere]">
        {editable ? (
          <button type="button" className="tap text-left hover:underline max-sm:min-h-11" onClick={onEdit}>
            {name}
          </button>
        ) : (
          name
        )}
        {task.auto && !done && (
          <span className="flex items-center gap-1 text-[14px] text-apc-blue-deep">
            <Icon name="bolt" className="text-[16px]" />
            {AUTO_NOTES[task.auto]}
          </span>
        )}
      </div>
      <div className="flex items-center gap-x-3 max-sm:w-full max-sm:flex-wrap max-sm:gap-y-1.5 max-sm:pb-2 max-sm:pl-[50px] sm:min-h-11">
        {task.late && editable && task.assignee && task.assignee.id !== user?.id && (
          <Button type="button" variant="outline" title="Nhắc việc" className="max-sm:order-last" onClick={onRemind}>
            <Icon name="chat" className="text-[20px]" />
            <span className="lg:max-xl:sr-only">Nhắc việc</span>
          </Button>
        )}
        <span className={`shrink-0 sm:w-[118px] sm:text-right ${task.late ? 'font-extrabold text-apc-red-deep' : 'font-bold text-muted'}`}>{dueText(task, startAt)}</span>
        <span className="flex min-w-0 items-center gap-2 text-[15px] sm:w-[132px]">
          {task.assignee ? (
            <>
              <PersonAvatar name={task.assignee.fullName} src={task.assignee.avatarUrl} size={32} className={task.late ? 'ring-2 ring-paper' : ''} />
              <span className="truncate" title={task.assignee.fullName}>
                {shortName(task.assignee.fullName)}
              </span>
            </>
          ) : (
            <span className="text-muted">Chưa có ai nhận</span>
          )}
        </span>
      </div>
    </li>
  )
}

const card = 'rounded-[14px] border border-[#D5DDE8] px-4 pt-3.5'

type OrganizersProps = { prep: Prep; onAdd: () => void; onEdit: (organizer: Organizer) => void; onLead: () => void; onRole: (role: ClubRole) => Promise<boolean> }

function Organizers({ prep, onAdd, onEdit, onLead, onRole }: OrganizersProps) {
  const { organizers, clubRole, editable } = prep
  const [wanted, setWanted] = useState<{ prep: Prep; role: ClubRole } | null>(null)
  const pending = wanted?.prep === prep
  const role = pending ? wanted.role : clubRole
  const hasLead = organizers.some((person) => person.isLead)
  return (
    <section className={`${card} pb-4`}>
      <h2 className="mb-2.5 text-[14px] font-extrabold uppercase text-muted">Ban tổ chức</h2>
      {organizers.length === 0 && <p className="text-muted">Chưa có ai trong ban tổ chức.</p>}
      {organizers.length > 0 && prep.audience !== 'PUBLIC' && <p className="mb-2 text-[14.5px] text-muted">Buổi nội bộ nên trang khách không hiện ai.</p>}
      <ul className="grid gap-1">
        {organizers.map((person) => {
          const content = (
            <>
              <PersonAvatar name={person.fullName} src={person.avatarUrl} size={34} />
              <span className="min-w-0 flex-1 leading-[1.3] [overflow-wrap:anywhere]">
                <b className="block">{person.fullName}</b>
                <span className="block text-[14.5px] text-muted">{person.label}</span>
                {prep.audience === 'PUBLIC' && <WebStateNote state={person.web} />}
              </span>
            </>
          )
          return (
            <li key={person.id}>
              {editable ? (
                <button type="button" title="Đổi phần việc" className="flex min-h-11 w-full items-center gap-2.5 rounded-lg text-left hover:bg-soft" onClick={() => (person.isLead ? onLead() : onEdit(person))}>
                  {content}
                </button>
              ) : (
                <div className="flex min-h-11 items-center gap-2.5">{content}</div>
              )}
            </li>
          )
        })}
      </ul>
      {editable && (
        <div className="mt-2.5 flex flex-wrap items-center gap-2">
          <Button type="button" variant="outline" onClick={onAdd}>
            <Icon name="person_add" className="text-[20px]" />
            Thêm người
          </Button>
          <Button type="button" variant="text" onClick={onLead}>
            {hasLead ? 'Đổi trưởng ban' : 'Chọn trưởng ban'}
          </Button>
        </div>
      )}
      <h3 id="club-role" className="mb-1.5 mt-3 font-extrabold">
        Vai trò CLB
      </h3>
      <div role="group" aria-labelledby="club-role" className="flex flex-wrap gap-1.5">
        {CLUB_ROLES.map((item) => (
          <button
            key={item.key}
            type="button"
            aria-pressed={role === item.key}
            disabled={!editable}
            className={pillClass(role === item.key)}
            onClick={async () => {
              if (pending || item.key === clubRole) return
              setWanted({ prep, role: item.key })
              if (!(await onRole(item.key))) setWanted(null)
            }}
          >
            {item.label}
          </button>
        ))}
      </div>
    </section>
  )
}

/** Ban Chủ nhiệm so số này với chi thực tế trong sổ thu chi. */
function Budget({ prep, onEdit }: { prep: Prep; onEdit: () => void }) {
  return (
    <section className={`${card} flex flex-wrap items-center gap-x-3 gap-y-2 pb-3.5`}>
      <div className="min-w-0 flex-1">
        <h2 className="text-[14px] font-extrabold uppercase text-muted">Dự trù chi</h2>
        <p className={prep.budget === null ? 'text-muted' : 'text-[18px] font-extrabold'}>{prep.budget === null ? 'Chưa ghi số tiền' : formatVnd(prep.budget)}</p>
      </div>
      {prep.editable && (
        <Button type="button" variant="outline" onClick={onEdit}>
          <Icon name="edit" className="text-[20px]" />
          {prep.budget === null ? 'Ghi dự trù' : 'Sửa dự trù'}
        </Button>
      )}
    </section>
  )
}

const PAPER_ICONS = {
  APPROVED: { name: 'check', className: 'bg-apc-blue text-paper' },
  RETURNED: { name: 'undo', className: 'bg-apc-red text-paper' },
  SUBMITTED: { name: 'schedule', className: 'bg-apc-gold text-ink' },
  NONE: { name: 'remove', className: 'bg-soft text-muted' },
}

function Papers({ id, prep, onOpen }: { id: string; prep: Prep; onOpen: (kind: EventPaperKind) => void }) {
  const deadline = paperDeadline(prep)
  // Buổi đã hủy hay lưu trữ thì không còn gì để giục.
  const overdue = prep.editable && !!deadline?.overdue
  return (
    <section className={`${card} pb-1`}>
      <h2 className="font-display text-[21px] font-bold leading-tight">Giấy tờ với trường</h2>
      <p className="mb-2 mt-0.5 text-[14.5px] text-muted">
        {deadline ? (
          <>
            Hạn nộp giấy <b className={overdue ? 'text-apc-red-deep' : 'text-ink'}>{deadline.day}</b>: trước buổi {prep.hasPartner ? '45 ngày vì có đơn vị ngoài trường' : '30 ngày'}.
            {overdue && ' Nếu quá hạn, bạn vẫn làm tiếp được.'}
          </>
        ) : (
          'Buổi nội bộ không cần nộp giấy cho trường. Nếu có mượn phòng, bạn vẫn đính tệp ở đây được.'
        )}
      </p>
      <ul>
        {PAPERS.map(({ kind, name, empty, upload }) => {
          const paper = prep.papers.find((item) => item.kind === kind)
          const icon = PAPER_ICONS[paper?.status ?? 'NONE']
          const text = paper ? paperText(paper, overdue) : { main: empty }
          const red = paper?.status === 'RETURNED' ? 'text-apc-red-deep' : 'text-muted'
          return (
            <li key={kind} className="flex items-center gap-[11px] border-t border-[#D5DDE8] py-2.5">
              <span aria-hidden className={`grid h-[30px] w-[30px] shrink-0 place-items-center rounded-full ${icon.className}`}>
                <Icon name={icon.name} className="text-[19px]" />
              </span>
              <PaperText onOpen={prep.editable ? () => onOpen(kind) : undefined}>
                <b className="block group-hover:underline">{name}</b>
                <span className={`block text-[14.5px] font-bold ${red}`}>{text.main}</span>
                {text.detail && <span className={`block text-[14.5px] ${red}`}>{text.detail}</span>}
              </PaperText>
              {paper?.fileName && (paper.status !== 'RETURNED' || !prep.editable) ? (
                <a
                  href={`/api/admin/events/${id}/papers/${kind}/file`}
                  aria-label={`Tải tệp ${name}: ${paper.fileName}`}
                  title={paper.fileName}
                  className="grid h-11 w-11 shrink-0 place-items-center rounded-[9px] bg-soft text-ink hover:bg-apc-blue-pale"
                >
                  <Icon name="description" className="text-[21px]" />
                </a>
              ) : (
                prep.editable && (
                  <Button type="button" variant={paper?.status === 'RETURNED' ? 'blue' : 'outline'} className="!px-3" onClick={() => onOpen(kind)}>
                    <Icon name="upload" className="text-[20px]" />
                    {paper?.status === 'RETURNED' ? 'Tải bản mới' : upload}
                    <span className="sr-only"> {name}</span>
                  </Button>
                )
              )}
            </li>
          )
        })}
      </ul>
    </section>
  )
}

/** Phần chữ của một dòng giấy: bấm vào đâu cũng mở hộp của giấy đó. */
function PaperText({ onOpen, children }: { onOpen: (() => void) | undefined; children: ReactNode }) {
  const className = 'min-h-11 min-w-0 flex-1 leading-[1.35] [overflow-wrap:anywhere]'
  if (!onOpen) return <div className={className}>{children}</div>
  return (
    <button type="button" className={`group text-left ${className}`} onClick={onOpen}>
      {children}
    </button>
  )
}
