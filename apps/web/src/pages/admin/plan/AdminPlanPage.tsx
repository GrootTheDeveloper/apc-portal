import { type ReactNode, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'

import { type ActionItem, ActionMenu } from '../../../components/ActionMenu'
import { AsyncState } from '../../../components/AsyncState'
import { Button } from '../../../components/Button'
import { buttonClass } from '../../../components/buttonClass'
import { Icon } from '../../../components/Icon'
import { ListHead } from '../../../components/ListHead'
import { PersonAvatar } from '../../../components/PersonAvatar'
import { YearSelect } from '../../../components/YearSelect'
import { useApi } from '../../../hooks/useApi'
import { useAuth } from '../../../hooks/useAuth'
import { useToast } from '../../../hooks/useToast'
import { api, ApiError } from '../../../lib/api'
import { hasRole } from '../../../lib/auth'
import { yearLabel } from '../../../lib/clubYear'
import { vnParts } from '../../../lib/format'
import { currentMonthKey } from '../../../lib/vnTime'
import { adminPageReady } from '../../../lib/menu'
import { documentHref, yearOptions } from '../years/types'
import { groupByMonth, markerIcon, type MonthRow, type OutsideEvent, type Person, type Plan, type PlanEvent, type PlanProgram, shortName } from './plan'
import { CopyDialog, EventFromProgramDialog, PlanFileDialog, ProgramDialog, type ProgramDialogMode } from './PlanDialogs'

type Dialog = { type: 'program'; mode: ProgramDialogMode; program?: PlanProgram } | { type: 'event'; program: PlanProgram } | { type: 'copy' } | { type: 'file' }

/** "25/12" */
function dayMonth(value: string) {
  const { day, month } = vnParts(value)
  return `${String(day).padStart(2, '0')}/${String(month).padStart(2, '0')}`
}

function eventLine(event: PlanEvent, done: boolean) {
  const day = event.final ? `Chung kết ${dayMonth(event.startAt)}` : dayMonth(event.startAt)
  if (event.draft) return `${day}, buổi còn nháp`
  if (done) return event.present === null ? `${day}, chưa chốt điểm danh` : `${day}, ${event.present} người`
  return event.capacity === null ? `${day}, ${event.registered} bạn đã giữ chỗ` : `${day}, đã giữ chỗ ${event.registered}/${event.capacity}`
}

const CardLink = ({ to, children }: { to: string; children: ReactNode }) => (
  <Link to={to} className="tap font-bold text-apc-blue hover:underline">
    {children} <span aria-hidden>›</span>
  </Link>
)

// Nút ba chấm nằm trong thẻ: nền xám, trên máy tính thì nhỏ lại.
const MENU = '[&_.btn-square]:!rounded-[7px] [&_.btn-square]:!bg-soft [&_.btn-square]:!shadow-none [&_.btn-square:hover]:!bg-apc-blue-pale md:[&_.btn-square]:!min-h-8 md:[&_.btn-square]:!w-8'

type CardProps = { title: string; line: ReactNode; owner: Person | null; look: 'plain' | 'dashed' | 'done' | 'cancelled'; menu?: ReactNode; children: ReactNode }

const LOOKS: Record<CardProps['look'], string> = {
  plain: 'border border-[#d5dde8] bg-paper',
  dashed: 'border-2 border-dashed border-[#8093ad] bg-paper',
  done: 'border border-transparent bg-apc-gold-pale',
  cancelled: 'border border-[#d5dde8] bg-soft',
}

function Card({ title, line, owner, look, menu, children }: CardProps) {
  return (
    <li className={`flex min-w-0 flex-col gap-2 rounded-xl p-3 ${LOOKS[look]}`}>
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1 leading-snug">
          <h3 className={`font-extrabold [overflow-wrap:anywhere] ${look === 'cancelled' ? 'line-through' : ''}`}>{title}</h3>
          <p className="text-[14.5px] text-muted [overflow-wrap:anywhere]">{line}</p>
        </div>
        {menu && <span className={`-mr-1 shrink-0 ${MENU}`}>{menu}</span>}
      </div>
      <div className="mt-auto flex flex-wrap items-center gap-2">
        {owner ? (
          <span className="flex min-w-0 items-center gap-2 text-[14.5px] font-bold" title={owner.fullName}>
            <PersonAvatar name={owner.fullName} src={owner.avatarUrl} size={26} {...(look === 'done' && { className: '!bg-paper' })} />
            <span className="truncate">{shortName(owner.fullName)}</span>
          </span>
        ) : (
          <span className="text-[14.5px] text-muted">Chưa có người phụ trách</span>
        )}
        <span className="ml-auto">{children}</span>
      </div>
    </li>
  )
}

const DoneBadge = () => (
  <span className="admin-badge !bg-paper !text-apc-blue-deep">
    <Icon name="check" className="mr-1 text-[16px]" />
    Đã xong
  </span>
)

/** PAGE-MGT-YEAR-01: kế hoạch năm theo tháng (FLOW-31). Quản lý ban chỉ xem, Ban Chủ nhiệm sửa. */
export function AdminPlanPage() {
  const [params, setParams] = useSearchParams()
  const { user } = useAuth()
  const toast = useToast()
  const requested = /^20\d{2}$/.test(params.get('year') ?? '') ? params.get('year') : 'current'
  // Không chọn năm thì theo năm đang chạy của CLB, có thể chậm hơn lịch cho tới khi sang năm mới.
  const { data: plan, loading, refreshing, error, reload } = useApi<Plan>(`/admin/years/${requested}/programs`, undefined, { keepPrevious: true })
  const [dialog, setDialog] = useState<Dialog>()
  const [failed, setFailed] = useState('')
  const [busy, setBusy] = useState(false)

  const close = () => setDialog(undefined)
  function done(message: string) {
    close()
    setFailed('')
    reload()
    toast(message)
  }

  async function run(work: () => Promise<void>) {
    if (busy) return
    setBusy(true)
    setFailed('')
    try {
      await work()
    } catch (caught) {
      setFailed(caught instanceof ApiError ? caught.message : 'Tụi mình chưa lưu được. Bạn thử lại giúp nhé.')
    } finally {
      setBusy(false)
      reload()
    }
  }

  const setStatus = (program: Pick<PlanProgram, 'id' | 'updatedAt'>, status: PlanProgram['status'], message: string, canUndo = true) =>
    run(async () => {
      const saved = await api<{ id: string; updatedAt: string }>(`/admin/year-programs/${program.id}`, { method: 'PATCH', body: { status, updatedAt: program.updatedAt } })
      toast(message, canUndo ? { label: 'Hoàn tác', onClick: () => void setStatus(saved, 'PLANNED', 'Đã trả lại như cũ', false) } : undefined)
    })

  const addToPlan = (event: OutsideEvent) =>
    run(async () => {
      await api(`/admin/years/${plan!.year}/programs`, { body: { title: event.title.slice(0, 160), month: event.month, eventId: event.id } })
      toast(`Đã đưa “${event.title}” vào kế hoạch`)
    })

  function actionsOf(program: PlanProgram): ActionItem[] {
    const open = (mode: ProgramDialogMode) => () => setDialog({ type: 'program', mode, program })
    if (program.status === 'CANCELLED') return [{ label: 'Lấy lại', icon: 'undo', onClick: () => setStatus(program, 'PLANNED', `Đã lấy lại “${program.title}”`, false) }]
    const edit: ActionItem = { label: 'Sửa', icon: 'edit', onClick: open('edit') }
    if (program.status === 'DONE') return [edit, { label: 'Chưa xong', icon: 'undo', onClick: () => setStatus(program, 'PLANNED', `“${program.title}” quay về chưa xong`, false) }]
    const move: ActionItem = { label: 'Dời tháng', icon: 'event_repeat', onClick: open('month') }
    if (program.kind === 'MARKER') return [edit, move, { label: 'Bỏ mốc này', icon: 'block', onClick: () => setStatus(program, 'CANCELLED', `Đã bỏ mốc “${program.title}”`) }]
    const owner: ActionItem = { label: 'Đổi người phụ trách', icon: 'person', onClick: open('owner') }
    // Buổi đã kết thúc nên việc tự xong: không còn gì để dời, đánh dấu hay hủy.
    if (program.state === 'DONE') return [edit, owner]
    return [
      edit,
      owner,
      move,
      { label: 'Đã xong', icon: 'check', onClick: () => setStatus(program, 'DONE', `Đã đánh dấu xong “${program.title}”`) },
      { label: 'Hủy', icon: 'block', onClick: () => setStatus(program, 'CANCELLED', `Đã hủy “${program.title}”`) },
    ]
  }
  const menuFor = (program: PlanProgram) => plan?.canEdit && <ActionMenu compact label={`Việc khác với ${program.title}`} items={actionsOf(program)} />

  function programCard(program: PlanProgram) {
    const { event, project, state } = program
    return (
      <Card
        key={program.id}
        title={program.title}
        owner={program.owner}
        look={state === 'NEEDS_EVENT' ? 'dashed' : state === 'DONE' ? 'done' : state === 'CANCELLED' ? 'cancelled' : 'plain'}
        menu={menuFor(program)}
        line={
          event ? (
            event.canOpen ? <CardLink to={`/admin/events/${event.id}`}>{eventLine(event, state === 'DONE')}</CardLink> : eventLine(event, state === 'DONE')
          ) : (
            <>
              {program.description} {project?.canOpen && (
                <span className="whitespace-nowrap">
                  <CardLink to={`/admin/content/projects/${project.id}`}>Xem dự án</CardLink>
                </span>
              )}
            </>
          )
        }
      >
        {state === 'DONE' && <DoneBadge />}
        {state === 'CANCELLED' && <span className="admin-badge !bg-paper">Đã hủy</span>}
        {state === 'PREPARING' && <span className="admin-badge admin-badge-gold">Đang chuẩn bị</span>}
        {state === 'NEEDS_EVENT' &&
          (plan?.canEdit ? (
            <Button type="button" variant="blue" className="!gap-1 !px-2.5" onClick={() => setDialog({ type: 'event', program })}>
              <Icon name="add" className="text-[20px]" />
              Tạo buổi
            </Button>
          ) : (
            <span className="admin-badge">Chưa có buổi</span>
          ))}
      </Card>
    )
  }

  function outsideCard(event: OutsideEvent) {
    const line = eventLine(event.event, event.done)
    const actions: ActionItem[] = [
      { label: 'Mở buổi', icon: 'event', to: `/admin/events/${event.id}` },
      { label: 'Đưa vào kế hoạch', icon: 'event_note', onClick: () => addToPlan(event) },
    ]
    return (
      <Card
        key={event.id}
        title={event.title}
        owner={event.owner}
        look={event.done ? 'done' : 'plain'}
        menu={plan?.canEdit && !event.done && <ActionMenu compact label={`Việc khác với ${event.title}`} items={actions} />}
        line={event.event.canOpen ? <CardLink to={`/admin/events/${event.id}`}>{line}</CardLink> : line}
      >
        {event.done ? <DoneBadge /> : <span className="admin-badge admin-badge-gold">Đang chuẩn bị</span>}
      </Card>
    )
  }

  const [showPast, setShowPast] = useState(false)
  const rows = plan ? groupByMonth(plan) : []
  const empty = !!plan && rows.length === 0
  // Tháng đã qua gấp lại để vào là thấy ngay tháng này; năm cũ thì hiện hết.
  const past = rows.filter((row) => row.month < currentMonthKey())
  const folded = !showPast && past.length > 0 && past.length < rows.length
  const inPlan = plan?.programs.filter((program) => program.kind === 'PROGRAM' && program.inPlan && program.status !== 'CANCELLED').length ?? 0
  const fileHref = plan?.document && documentHref(plan.document)

  return (
    <main>
      <h1 className="sr-only">Kế hoạch năm học{plan && ` ${yearLabel(plan.year)}`}</h1>
      {plan && (
        <ListHead
          extra={
            <div className="flex min-w-0 flex-wrap items-center gap-2 max-sm:[&_.select-pale]:!min-w-[250px]">
              <YearSelect
                value={plan.year}
                options={yearOptions(plan.years)}
                onChange={(year) => {
                  setFailed('')
                  setParams({ year: String(year) })
                }}
              />
              {fileHref ? (
                <a href={fileHref} target="_blank" rel="noreferrer" className={buttonClass('outline', 'max-w-full')} title={plan.document!.title}>
                  <Icon name="description" className="text-[20px]" />
                  <span className="max-w-[220px] truncate leading-normal">{plan.document!.title}</span>
                </a>
              ) : (
                plan.canEdit && (
                  <Button type="button" variant="outline" onClick={() => setDialog({ type: 'file' })}>
                    <Icon name="upload_file" className="text-[20px]" />
                    Thêm tệp kế hoạch
                  </Button>
                )
              )}
            </div>
          }
          action={
            plan.canEdit && (
              <Button type="button" variant={empty ? 'outline' : 'primary'} onClick={() => setDialog({ type: 'program', mode: 'create' })}>
                <Icon name="add" className="text-[20px]" />
                Thêm việc
              </Button>
            )
          }
        />
      )}
      {plan?.locked && (
        <p className="admin-note admin-note-gold flex items-center gap-2">
          <Icon name="lock_clock" />
          Năm học này đã chốt nên bạn chỉ có thể xem lại.
        </p>
      )}
      {failed && (
        <p role="alert" className="admin-note admin-note-red">
          {failed}
        </p>
      )}

      <AsyncState
        loading={loading}
        error={error}
        refreshing={refreshing}
        empty={empty}
        emptyText={`Năm học ${plan ? yearLabel(plan.year) : ''} hiện chưa có việc nào`}
        emptyNote={plan?.canEdit ? 'Bạn có thể chép các buổi lặp lại hằng năm từ năm trước, phần người phụ trách sẽ được để trống. Bạn cũng có thể bấm Thêm việc để tự viết mới.' : 'Khi Ban Chủ nhiệm lên kế hoạch, bạn sẽ thấy từng tháng có việc gì ở đây.'}
        emptyAction={
          plan?.canEdit && (
            <Button type="button" onClick={() => setDialog({ type: 'copy' })}>
              <Icon name="event_repeat" className="text-[20px]" />
              Chép từ {yearLabel(plan.year - 1)}
            </Button>
          )
        }
        onRetry={reload}
      >
        <div className="mb-3 flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
          <p className="text-muted">{inPlan > 0 ? `Kế hoạch này có ${inPlan} việc.` : 'Kế hoạch chưa có việc nào, dưới đây là các buổi CLB đã tổ chức.'} Những tháng không hiện ở đây là tháng chưa có việc.</p>
          {plan && adminPageReady('/admin/reports') && hasRole(user, 'BOARD') && (
            <Link to={`/admin/reports?year=${plan.year}`} className="tap font-bold text-apc-blue underline">
              Xem số liệu ở Sơ kết
            </Link>
          )}
        </div>
        {past.length > 0 && past.length < rows.length && (
          <Button type="button" variant="text" className="mb-1.5" aria-expanded={!folded} onClick={() => setShowPast(folded)}>
            <Icon name={folded ? 'expand_more' : 'expand_less'} className="text-[20px]" />
            {folded ? `Xem ${past.length} tháng đã qua` : 'Gấp các tháng đã qua'}
          </Button>
        )}
        <ol aria-label="Kế hoạch theo tháng" className="grid gap-2.5">
          {(folded ? rows.slice(past.length) : rows).map((row) => (
            <Month key={row.month} row={row} programCard={programCard} outsideCard={outsideCard} menuFor={menuFor} />
          ))}
        </ol>
      </AsyncState>

      {plan && dialog?.type === 'program' && (
        <ProgramDialog
          mode={dialog.mode}
          year={plan.year}
          {...(dialog.program ? { program: dialog.program } : {})}
          onClose={close}
          onDone={done}
          onReload={() => {
            close()
            reload()
          }}
        />
      )}
      {dialog?.type === 'event' && (
        <EventFromProgramDialog
          program={dialog.program}
          onClose={close}
          onReload={() => {
            close()
            reload()
          }}
        />
      )}
      {plan && dialog?.type === 'copy' && <CopyDialog year={plan.year} onClose={close} onDone={done} />}
      {plan && dialog?.type === 'file' && <PlanFileDialog year={plan.year} onClose={close} onDone={done} />}
    </main>
  )
}

const cardGrid = 'grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4'

type MonthProps = { row: MonthRow; programCard: (program: PlanProgram) => ReactNode; outsideCard: (event: OutsideEvent) => ReactNode; menuFor: (program: PlanProgram) => ReactNode }

function Month({ row, programCard, outsideCard, menuFor }: MonthProps) {
  const [year, month] = row.month.split('-')
  const today = vnParts(new Date())
  const now = today.year === Number(year) && today.month === Number(month)
  const hasWork = row.planned.length + row.unplanned.length > 0
  return (
    <li className={`grid gap-x-3 gap-y-2 rounded-2xl sm:grid-cols-[88px_minmax(0,1fr)] ${now ? 'bg-apc-gold p-2.5' : 'px-2.5'}`} aria-current={now ? 'date' : undefined}>
      <h2 className={`leading-tight max-sm:flex max-sm:items-baseline max-sm:gap-1.5 sm:pt-1.5 ${now ? 'text-ink' : 'text-muted'}`}>
        <span className="font-bold">Tháng</span> <span className={`font-display font-extrabold leading-none text-ink sm:block ${now ? 'text-[38px]' : 'text-[26px]'}`}>{Number(month)}</span>{' '}
        <span className="text-[14px] font-bold">{now ? 'Tháng này' : year}</span>
      </h2>
      <div className="grid min-w-0 content-center gap-2.5">
        {row.planned.length > 0 && <ul className={cardGrid}>{row.planned.map(programCard)}</ul>}
        {row.unplanned.length > 0 && (
          <>
            <p className={`flex items-center gap-2 font-bold ${row.planned.length > 0 ? 'border-t-2 border-dashed border-[#8093ad] pt-2' : ''} ${now ? 'text-ink' : 'text-muted'}`}>
              <Icon name="add_circle" className="text-[20px]" />
              Ngoài kế hoạch: các buổi CLB tổ chức thêm trong tháng
            </p>
            <ul className={cardGrid}>
              {row.unplanned.map((item) => ('kind' in item ? programCard(item) : outsideCard(item)))}
            </ul>
          </>
        )}
        {row.markers.map((marker) => (
          <div key={marker.id} className={`flex min-h-11 items-center gap-2 font-bold ${hasWork ? 'border-y-2 border-dashed border-[#8093ad]' : ''} ${now ? 'text-ink' : 'text-muted'}`}>
            <Icon name={markerIcon(marker.title)} className="text-[20px]" />
            <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">{marker.title}</span>
            <span className={MENU}>{menuFor(marker)}</span>
          </div>
        ))}
      </div>
    </li>
  )
}
