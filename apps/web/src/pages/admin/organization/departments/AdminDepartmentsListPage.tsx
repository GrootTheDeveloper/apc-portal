import { useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'

import { type ActionItem, ActionMenu } from '../../../../components/ActionMenu'
import { AsyncState } from '../../../../components/AsyncState'
import { buttonClass } from '../../../../components/buttonClass'
import { ConfirmDialog } from '../../../../components/ConfirmDialog'
import { Icon } from '../../../../components/Icon'
import { ListHead } from '../../../../components/ListHead'
import { PersonAvatar } from '../../../../components/PersonAvatar'
import { YearSelect } from '../../../../components/YearSelect'
import { useApi } from '../../../../hooks/useApi'
import { useToast } from '../../../../hooks/useToast'
import { api, ApiError } from '../../../../lib/api'
import { schoolYearOptions, yearLabel } from '../../../../lib/clubYear'
import { safeHttpUrl } from '../../../../lib/content'
import { departmentLook } from '../../../../lib/departmentLook'
import { departmentLabel } from '../../../../lib/documents'
import type { AdminDepartment, DepartmentYear } from '../types'

const LIST = '/admin/organization/departments'

export function AdminDepartmentsListPage() {
  const [params] = useSearchParams()
  const asked = /^20\d{2}$/.test(params.get('year') ?? '') ? params.get('year') : null
  const { data, loading, refreshing, error, reload } = useApi<DepartmentYear>(`${LIST}${asked ? `?year=${asked}` : ''}`, undefined, { keepPrevious: true })
  const toast = useToast()
  const [archiving, setArchiving] = useState<AdminDepartment>()
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState('')

  async function run(work: () => Promise<unknown>, message: string) {
    if (busy) return
    setBusy(true)
    setFailed('')
    try {
      await work()
      toast(message)
    } catch (caught) {
      setFailed(caught instanceof ApiError ? caught.message : 'Tụi mình chưa lưu được. Bạn thử lại giúp nhé.')
    } finally {
      setBusy(false)
      reload()
    }
  }

  const departments = data?.departments ?? []
  const active = departments.filter((department) => department.status === 'ACTIVE')
  const archived = departments.filter((department) => department.status === 'ARCHIVED')
  const isCurrent = !data || data.year === data.current

  function actionsOf(department: AdminDepartment): ActionItem[] {
    const setStatus = (status: AdminDepartment['status'], message: string) => run(() => api(`${LIST}/${department.id}`, { method: 'PATCH', body: { status } }), message)
    if (department.status === 'ARCHIVED') return [{ label: 'Dùng lại', icon: 'undo', onClick: () => void setStatus('ACTIVE', `${departmentLabel(department.name)} đã hoạt động lại`) }]
    const index = active.indexOf(department)
    const move = (to: number) => () => {
      const next = active.filter((item) => item !== department)
      next.splice(to, 0, department)
      void run(() => api(`${LIST}/order`, { method: 'PUT', body: { departmentIds: [...next, ...archived].map(({ id }) => id) } }), 'Đã đổi thứ tự các ban')
    }
    return [
      ...(index > 0 ? [{ label: 'Chuyển lên', icon: 'arrow_upward', onClick: move(index - 1) }] : []),
      ...(index < active.length - 1 ? [{ label: 'Chuyển xuống', icon: 'arrow_downward', onClick: move(index + 1) }] : []),
      { label: 'Lưu trữ', icon: 'archive', danger: true, onClick: () => setArchiving(department) },
    ]
  }

  return (
    <main>
      <h1 className="sr-only">Các ban{data && ` năm học ${yearLabel(data.year)}`}</h1>
      <ListHead
        extra={
          data && (
            <YearSelect
              value={data.year}
              options={schoolYearOptions(data.year)
                .filter((year) => year <= data.current)
                .map((year) => ({ year }))}
            />
          )
        }
        action={
          isCurrent && (
            <Link className={buttonClass()} to={`${LIST}/new`}>
              <Icon name="add" className="text-[20px]" />
              Thêm ban
            </Link>
          )
        }
      />
      {!isCurrent && (
        <p className="admin-note admin-note-gold flex items-center gap-2">
          <Icon name="history" />
          Đây là các ban của năm học cũ nên bạn chỉ xem lại thôi nhé.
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
        empty={departments.length === 0}
        emptyText={isCurrent ? 'Hiện chưa có ban nào' : `Tụi mình chưa có danh sách ban của năm học ${yearLabel(data.year)}`}
        emptyNote={isCurrent ? 'Bạn thêm ban đầu tiên để xếp các bạn vào nhé.' : undefined}
        onRetry={reload}
      >
        <ul className="grid gap-3 min-[1700px]:grid-cols-2">
          {[...active, ...archived].map((department, index) => (
            <DepartmentRow key={department.id} department={department} index={index} actions={isCurrent ? actionsOf(department) : undefined} />
          ))}
        </ul>
      </AsyncState>
      {data && data.board.length > 0 && <BoardRow people={data.board} canGrant={isCurrent} />}

      <ConfirmDialog
        open={archiving !== undefined}
        danger
        title={`Lưu trữ ${archiving ? departmentLabel(archiving.name) : 'ban'}?`}
        description={
          archiving?.activeMemberCount
            ? `Ban này còn ${archiving.activeMemberCount} bạn đang hoạt động. Bạn chuyển các bạn sang ban khác trước thì tụi mình mới lưu trữ được nhé.`
            : 'Ban sẽ không hiện trên web và không nhận thêm người nữa. Bài viết, sự kiện cũ vẫn còn, và bạn có thể dùng lại ban này bất cứ lúc nào.'
        }
        confirmLabel="Lưu trữ ban"
        reason="none"
        onConfirm={async () => {
          await api(`${LIST}/${archiving!.id}`, { method: 'PATCH', body: { status: 'ARCHIVED' } })
          toast(`Đã lưu trữ ${departmentLabel(archiving!.name)}`)
          reload()
        }}
        onClose={() => setArchiving(undefined)}
        onReload={reload}
      />
    </main>
  )
}

/** `actions` trống là năm cũ, chỉ xem. */
function DepartmentRow({ department, index, actions }: { department: AdminDepartment; index: number; actions: ActionItem[] | undefined }) {
  const { tile, icon } = departmentLook(department.code, index)
  const archived = department.status === 'ARCHIVED'
  return (
    <li className={`flex items-center gap-4 rounded-[14px] border border-[#d5dde8] px-4 py-3 max-sm:flex-wrap ${archived ? 'bg-soft' : 'bg-paper'}`}>
      <span className={`grid h-16 w-16 shrink-0 place-items-center rounded-[14px] max-sm:h-12 max-sm:w-12 max-sm:self-start ${tile}`}>
        <Icon name={icon} className="text-[36px] max-sm:text-[28px]" />
      </span>
      <div className="min-w-0 flex-1">
        <h2 className="flex flex-wrap items-center gap-2 font-display text-[24px] font-bold leading-tight [overflow-wrap:anywhere]">
          {department.name.replace(/^Ban /, '')}
          {archived && <span className="admin-badge !bg-paper font-body">Lưu trữ</span>}
        </h2>
        {department.description && <p className="text-muted [overflow-wrap:anywhere]">{department.description}</p>}
        <div className="mt-1.5 flex flex-wrap items-center gap-x-5 gap-y-1.5">
          {department.leaders.map((leader) => (
            <span key={leader.id} className="flex min-w-0 items-center gap-2 text-muted">
              <PersonAvatar name={leader.fullName} src={leader.avatarUrl} size={30} />
              <span className="min-w-0">
                Trưởng ban <b className="text-ink">{leader.fullName}</b>
              </span>
            </span>
          ))}
          {department.leaders.length === 0 && !archived && <span className="text-muted">{actions ? 'Chưa có trưởng ban' : 'Tụi mình chưa ghi lại trưởng ban năm đó'}</span>}
          <b>{department.activeMemberCount} người</b>
          {actions && department.jobDescriptionUrl && (
            <a href={safeHttpUrl(department.jobDescriptionUrl)} target="_blank" rel="noreferrer" className="tap inline-flex min-h-6 items-center font-bold text-apc-blue underline">
              Mô tả công việc
              <span className="sr-only"> của {departmentLabel(department.name)} (mở tab mới)</span>
            </a>
          )}
          {actions && !archived && (
            <span className={`inline-flex items-center gap-1.5 font-bold ${department.zaloGroupUrl ? 'text-[#0B4A94]' : 'text-[#6B4700]'}`}>
              <Icon name={department.zaloGroupUrl ? 'check_circle' : 'error'} className="text-[20px]" />
              {department.zaloGroupUrl ? 'Có link nhóm Zalo' : 'Chưa có link nhóm Zalo'}
            </span>
          )}
        </div>
      </div>
      {actions && (
        <div className="flex shrink-0 gap-2 max-sm:w-full">
          <Link className={buttonClass('outline', 'max-sm:flex-1')} to={`${LIST}/${department.id}`}>
            <Icon name="edit" className="text-[20px]" />
            Sửa<span className="sr-only"> {departmentLabel(department.name)}</span>
          </Link>
          <ActionMenu compact label={`Việc khác với ${departmentLabel(department.name)}`} items={actions} />
        </div>
      )}
    </li>
  )
}

function BoardRow({ people, canGrant }: { people: DepartmentYear['board']; canGrant: boolean }) {
  return (
    <section className="mt-3 flex flex-wrap items-center gap-x-3.5 gap-y-2 rounded-[14px] bg-soft px-4 py-3">
      <span className="flex -space-x-2.5">
        {people.slice(0, 5).map((person) => (
          <PersonAvatar key={person.id} name={person.fullName} src={person.avatarUrl} size={40} />
        ))}
      </span>
      <div className="min-w-0 flex-1 basis-[240px]">
        <h2 className="font-bold">Ban Chủ nhiệm, {people.length} người</h2>
        <p className="text-[14.5px] text-muted">
          {canGrant ? 'Gồm Chủ nhiệm, Phó thường trực và Phó chuyên môn. Bạn dùng Giao vai khi cần đổi người phụ trách.' : people.map((person) => person.fullName).join(', ')}
        </p>
      </div>
      {canGrant && (
        <Link className={buttonClass('outline', 'max-sm:w-full')} to="/admin/access-control?grant=BOARD">
          <Icon name="swap_horiz" className="text-[20px]" />
          Giao vai
        </Link>
      )}
    </section>
  )
}
