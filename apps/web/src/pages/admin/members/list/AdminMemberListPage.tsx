import { useMemo, useState } from 'react'
import { Link, useLocation, useSearchParams } from 'react-router-dom'

import { ActionMenu } from '../../../../components/ActionMenu'
import { AdminModal } from '../../../../components/AdminModal'
import { AdminPanel } from '../../../../components/AdminPanel'
import { AsyncState } from '../../../../components/AsyncState'
import { Button } from '../../../../components/Button'
import { buttonClass, pillClass } from '../../../../components/buttonClass'
import { CopyMessage } from '../../../../components/CopyMessage'
import { FilterSelect } from '../../../../components/FilterSelect'
import { Icon } from '../../../../components/Icon'
import { ListHead } from '../../../../components/ListHead'
import { Pagination } from '../../../../components/Pagination'
import { PersonAvatar } from '../../../../components/PersonAvatar'
import { SearchField } from '../../../../components/SearchField'
import { SelectBar } from '../../../../components/SelectBar'
import { YearSelect } from '../../../../components/YearSelect'
import { useApi } from '../../../../hooks/useApi'
import { useAuth } from '../../../../hooks/useAuth'
import { useSchoolYear } from '../../../../hooks/useSchoolYear'
import { useSelection } from '../../../../hooks/useSelection'
import { useToast } from '../../../../hooks/useToast'
import { api, ApiError, type Page } from '../../../../lib/api'
import { hasRole } from '../../../../lib/auth'
import { schoolYearOf, yearLabel } from '../../../../lib/clubYear'
import { departmentText, lowerFirst } from '../../events/eventText'
import { MEMBER_STATUS_LABEL, type MemberListItem, memberNotes, type MemberStatus, ROLE_LABEL, type RoleName } from '../members.types'
import { ContactList } from '../contacts/ContactList'
import { GROUPS } from '../contacts/contactText'
import { FollowUps } from '../followUps/FollowUps'
import { STATES } from '../followUps/followUpText'
import { type PeopleCounts, PeopleTabs } from '../PeopleTabs'
import { MoveDepartmentDialog } from './MoveDepartmentDialog'
import type { MoveResult } from './moveMembers'

const PAGE_SIZE = 20
const NO_COUNTS: Partial<PeopleCounts> = {}
const STATUSES = ['ACTIVE', 'PAUSED', 'LEFT'] as const
const ROLE_NAME: Record<RoleName, string> = { ...ROLE_LABEL, DEPARTMENT_MANAGER: 'Trưởng ban', TECH_ADMIN: 'Giữ quyền kỹ thuật' }

/** Số buổi có mặt trên số buổi được tính, kèm vạch để nhìn lướt. */
function Attendance({ value }: { value: MemberListItem['attendance'] }) {
  if (!value) return <span className="text-muted">Chưa có buổi nào</span>
  return (
    <span className="flex items-center gap-2">
      <b className="min-w-[34px]">
        {value.present}/{value.held}
      </b>
      <span aria-hidden className="h-[9px] w-[54px] overflow-hidden rounded-full bg-[#DDE4EE]">
        <span className="block h-full rounded-full bg-apc-blue" style={{ width: `${(value.present / value.held) * 100}%` }} />
      </span>
    </span>
  )
}

/** Trang Thành viên: trong CLB, hoặc một trong ba nhóm người quanh CLB (`?group=`, chỉ Ban Chủ nhiệm). */
export function AdminMemberListPage() {
  const isBoard = hasRole(useAuth().user, 'BOARD')
  const [params] = useSearchParams()
  const group = GROUPS.find(({ key }) => key === params.get('group'))?.key
  return isBoard && group ? <ContactList key={group} group={group} /> : <MemberList />
}

function MemberList() {
  const { user } = useAuth()
  const isBoard = hasRole(user, 'BOARD')
  const toast = useToast()
  const [searchParams, setSearchParams] = useSearchParams()

  const page = Math.max(1, Number.parseInt(searchParams.get('page') ?? '1', 10) || 1)
  // Tên và MSSV đang tìm đi theo lịch sử của tab chứ không nằm trên URL, vì URL hay bị ghi lại.
  const q = (useLocation().state as { q?: string } | null)?.q ?? ''
  const followUp = searchParams.get('view') === 'followup'
  const year = useSchoolYear()
  const departmentId = searchParams.get('departmentId') ?? ''
  const role = searchParams.get('role') ?? ''
  const status = searchParams.get('status') ?? ''
  /** Cần hỏi thăm: chưa nhắn, đã nhắn hay hẹn xem lại */
  const asked = searchParams.get('asked') ?? ''

  const departments = useApi<{ id: string; name: string }[]>(isBoard ? '/admin/accounts/departments' : null)

  const counts = useApi<PeopleCounts>('/admin/members/counts')

  const request = useMemo(() => {
    // Dùng cho cả danh sách lẫn tệp tải về: thấy ai trên màn thì tải đúng những người đó.
    const filters = { ...(q && { q }), ...(departmentId && { departmentId }), ...(role && { role }), ...(status && { status }), ...(followUp && { followUp }) }
    return { filters, options: { method: 'POST' as const, body: { ...filters, year, page, pageSize: PAGE_SIZE } } }
  }, [q, departmentId, role, status, followUp, year, page])
  const filtered = Object.keys(request.filters).length > 0
  const members = useApi<Page<MemberListItem>>(followUp ? null : '/admin/members/search', request.options, { keepPrevious: true })
  // Đang xem Cần hỏi thăm thì dữ liệu cũ của bảng này còn được giữ, nên bỏ hẳn để không tính là đang chọn ai.
  const items = followUp ? [] : (members.data?.items ?? [])

  const selection = useSelection(items.map((member) => member.id))
  const chosen = items.filter((member) => selection.has(member.id))
  const [writing, setWriting] = useState(false)
  /** các bạn trong hộp đổi ban đang mở */
  const [moving, setMoving] = useState<readonly MemberListItem[] | null>(null)
  /** các bạn chưa đổi được ở lượt vừa rồi */
  const [refused, setRefused] = useState<MoveResult<MemberListItem>['refused']>([])
  const [exporting, setExporting] = useState(false)
  const [exportError, setExportError] = useState('')

  function update(changes: Record<string, string>, { search = q, replace = false } = {}) {
    const next = new URLSearchParams(searchParams)
    for (const [key, value] of Object.entries(changes)) {
      if (value) next.set(key, value)
      else next.delete(key)
    }
    if (!('page' in changes)) next.delete('page')
    setRefused([])
    setSearchParams(next, { replace, state: search ? { q: search } : null })
  }

  async function exportCsv(body: object) {
    if (exporting) return
    setExporting(true)
    setExportError('')
    try {
      const result = await api<{ id: string }>('/admin/members/export', { body })
      window.location.assign(`/api/portal/exports/${encodeURIComponent(result.id)}/download`)
    } catch (error) {
      setExportError(error instanceof ApiError ? error.message : 'Tụi mình chưa tạo được tệp. Bạn thử lại giúp nhé.')
    } finally {
      setExporting(false)
    }
  }

  function handleMoved({ done, refused: failed, left, stopped }: MoveResult<MemberListItem>) {
    members.reload()
    // Bạn bị từ chối thì bỏ dấu, để ai muốn đổi tiếp phải nhìn lại dòng đó trên bảng rồi mới chọn.
    selection.set(left.map(({ id }) => id))
    setRefused((current) => [...current, ...failed])
    if (stopped || failed.length > 0) return
    toast(done > 0 ? `Đã đổi ban cho ${done} bạn` : 'Các bạn này đã ở ban đó sẵn rồi')
  }

  const departmentName = departments.data?.find((department) => department.id === departmentId)?.name
  const filterText = [departmentName && departmentText(departmentName), role && `vai ${ROLE_NAME[role as RoleName] ?? role}`, status && `tình trạng ${MEMBER_STATUS_LABEL[status as MemberStatus] ?? status}`].filter(Boolean).join(', ')
  const names = new Intl.ListFormat('vi').format(chosen.map((member) => member.fullName))

  return (
    <main className={followUp ? 'follow-up-view' : undefined}>
      <h1 className="sr-only">Danh sách thành viên</h1>
      <ListHead
        tabs={<PeopleTabs counts={counts.data ?? NO_COUNTS} />}
        extra={<YearSelect />}
        more={
          isBoard && (
            <ActionMenu
              compact
              label="Việc khác với danh sách"
              items={[
                { label: 'Tải danh sách gửi trường', icon: 'download', onClick: () => exportCsv({ ...request.filters, format: 'school' }) },
                { label: 'Tải danh sách đầy đủ', icon: 'download', onClick: () => exportCsv(request.filters) },
              ]}
            />
          )
        }
        action={
          isBoard && (
            <Link to="/admin/members/new" className={buttonClass()}>
              <Icon name="person_add" className="text-[20px]" />
              Thêm thành viên
            </Link>
          )
        }
        search={<SearchField label="Tên hoặc MSSV" placeholder="Tên, MSSV" value={q} onSearch={(value) => update({}, { search: value, replace: true })} />}
        filters={{
          count: [year !== schoolYearOf(new Date()), departmentId, role, status, asked].filter(Boolean).length,
          onClear: () => update({ year: '', departmentId: '', role: '', status: '', asked: '' }),
          fields: (
            <>
              {/* Trưởng ban chỉ thấy ban mình nên không có gì để chọn. */}
              {isBoard && (
                <FilterSelect label="Ban" value={departmentId} onChange={(value) => update({ departmentId: value })}>
                  <option value="">Mọi ban</option>
                  {departments.data?.map((department) => (
                    <option key={department.id} value={department.id}>
                      {department.name}
                    </option>
                  ))}
                </FilterSelect>
              )}
              {followUp ? (
                <FilterSelect label="Tình trạng" value={asked} onChange={(value) => update({ asked: value })}>
                  <option value="">Mọi tình trạng</option>
                  {STATES.map(({ key, label }) => (
                    <option key={key} value={key}>
                      {label}
                    </option>
                  ))}
                </FilterSelect>
              ) : (
                <>
                  <FilterSelect label="Vai trò" value={role} onChange={(value) => update({ role: value })}>
                    <option value="">Mọi vai trò</option>
                    {(['DEPARTMENT_MANAGER', 'BOARD', 'TECH_ADMIN'] as const).map((value) => (
                      <option key={value} value={value}>
                        {ROLE_NAME[value]}
                      </option>
                    ))}
                  </FilterSelect>
                  <FilterSelect label="Tình trạng" value={status} onChange={(value) => update({ status: value })}>
                    <option value="">Mọi tình trạng</option>
                    {STATUSES.map((value) => (
                      <option key={value} value={value}>
                        {MEMBER_STATUS_LABEL[value]}
                      </option>
                    ))}
                  </FilterSelect>
                </>
              )}
            </>
          ),
        }}
      >
        <div role="group" aria-label="Lọc nhanh" className="flex flex-wrap gap-2">
          <button type="button" className={pillClass(!followUp)} aria-pressed={!followUp} onClick={() => update({ view: '', asked: '' })}>
            Mọi người {counts.data?.inside}
          </button>
          <button type="button" className={pillClass(followUp)} aria-pressed={followUp} title="Đã vắng 3 buổi gần nhất, hoặc đang có người hỏi thăm" onClick={() => update({ view: 'followup', role: '', status: '' })}>
            <Icon name="volunteer_activism" className="text-[20px]" />
            Cần hỏi thăm {counts.data?.followUp}
          </button>
        </div>
      </ListHead>
      {exporting && (
        <p role="status" className="admin-note">
          Tụi mình đang tạo tệp danh sách, bạn chờ một chút nhé.
        </p>
      )}
      {exportError && (
        <p role="alert" className="admin-note admin-note-red">
          {exportError}
        </p>
      )}

      {refused.length > 0 && (
        <div role="alert" className="admin-note admin-note-gold">
          <p>Tụi mình chưa đổi ban được cho {refused.length} bạn dưới đây. Bạn xem lại, nếu vẫn muốn đổi thì chọn lại trên bảng nhé.</p>
          <ul className="mt-1 list-disc pl-5 font-normal">
            {refused.map(({ member, message }) => (
              <li key={member.id}>
                <b>{member.fullName}</b>, đang ở {departmentText((items.find(({ id }) => id === member.id) ?? member).department?.name).replace('Cả CLB', 'không ban nào')}: {message}
              </li>
            ))}
          </ul>
        </div>
      )}

      {followUp ? (
        <FollowUps
          canRecord={isBoard}
          self={user?.id}
          q={q}
          departmentId={departmentId}
          state={asked}
          resetAction={
            <Button variant="blue" onClick={() => setSearchParams({ view: 'followup' }, { state: null })}>
              Bỏ lọc
            </Button>
          }
          onChanged={counts.reload}
        />
      ) : (
        <AsyncState
          loading={members.loading}
          error={members.error}
          refreshing={members.refreshing}
          empty={items.length === 0}
          filtered={filtered}
          emptyText={q ? `Không thấy ai tên “${q}”` : filterText ? 'Không có bạn nào khớp bộ lọc' : 'Chưa có bạn nào ở đây'}
          emptyNote={filterText ? `Bạn đang lọc theo ${filterText}.` : undefined}
          emptyAction={
            filtered && (
              <Button variant="blue" onClick={() => setSearchParams(new URLSearchParams(), { state: null })}>
                {isBoard ? 'Xem cả CLB' : 'Xem cả ban'}
              </Button>
            )
          }
          onRetry={members.reload}
        >
          <AdminPanel>
            <div className="admin-scroll">
              <table className="admin-table">
                <thead>
                  <tr>
                    <th className="tick">
                      <span className="sr-only">Chọn</span>
                    </th>
                    <th>Họ và tên</th>
                    <th className="max-sm:hidden">Ban</th>
                    <th className="max-sm:hidden">Vai trò</th>
                    <th className="max-sm:hidden">{year === schoolYearOf(new Date()) ? 'Có mặt kỳ này' : `Có mặt ${yearLabel(year)}`}</th>
                    <th className="max-sm:hidden">Tình trạng</th>
                  </tr>
                </thead>
                <tbody>
                  {items.map((member) => {
                    const department = member.department?.name ?? 'Chưa có ban'
                    const roles = [...new Set(member.roles.filter((grant) => grant.role !== 'MEMBER').map((grant) => ROLE_NAME[grant.role]))].join(', ')
                    const notes = memberNotes(member)
                    return (
                      <tr key={member.id}>
                        <td className="tick">
                          <label>
                            <input type="checkbox" aria-label={`Chọn ${member.fullName}`} checked={selection.has(member.id)} onChange={() => selection.toggle(member.id)} />
                          </label>
                        </td>
                        <td>
                          <div className="flex items-center gap-3">
                            <PersonAvatar name={member.fullName} src={member.avatarUrl} size={42} />
                            <div className="min-w-0">
                              <Link to={`/admin/members/${member.id}`}>{member.fullName}</Link>
                              <p className="text-muted max-sm:hidden">{[member.studentId ?? 'Chưa có MSSV', member.className].filter(Boolean).join(' · ')}</p>
                              <p className="text-muted sm:hidden">{[member.department ? departmentText(member.department.name) : department, roles, ...notes.map(({ text }) => lowerFirst(text))].filter(Boolean).join(', ')}</p>
                            </div>
                          </div>
                        </td>
                        <td className="font-bold max-sm:hidden">{department}</td>
                        <td className="max-sm:hidden">{roles ? <b>{roles}</b> : <span className="text-muted">{ROLE_NAME.MEMBER}</span>}</td>
                        <td className="whitespace-nowrap max-sm:hidden">
                          <Attendance value={member.attendance} />
                        </td>
                        <td className="max-sm:hidden">
                          <span className="flex flex-wrap gap-1.5">
                            {notes.map(({ text, className }) => (
                              <span key={text} className={`admin-badge ${className}`}>
                                {text}
                              </span>
                            ))}
                          </span>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
            {members.data && members.data.total > PAGE_SIZE && (
              <div className="admin-body">
                <Pagination currentPage={page} totalPages={Math.ceil(members.data.total / PAGE_SIZE)} onPageChange={(next) => update({ page: String(next) })} />
              </div>
            )}
          </AdminPanel>
        </AsyncState>
      )}

      {chosen.length > 0 && (
        <SelectBar label={`Đang chọn ${chosen.length} bạn`} onClear={selection.clear}>
          {isBoard && (
            <Button
              variant="blue"
              onClick={() => {
                setRefused([])
                setMoving(chosen)
              }}
            >
              <Icon name="swap_horiz" className="text-[20px]" />
              Đổi ban
            </Button>
          )}
          <Button variant="outline" onClick={() => setWriting(true)}>
            <Icon name="content_copy" className="text-[20px]" />
            Chép tin cho nhóm
          </Button>
          {isBoard && (
            <Button variant="outline" disabled={exporting} onClick={() => exportCsv({ ...request.filters, ids: chosen.map((member) => member.id) })}>
              <Icon name="download" className="text-[20px]" />
              Tải danh sách
            </Button>
          )}
        </SelectBar>
      )}

      {moving && <MoveDepartmentDialog members={moving} departments={departments.data ?? []} onMoved={handleMoved} onClose={() => setMoving(null)} />}
      {writing && (
        <AdminModal narrow title="Chép tin cho nhóm" onClose={() => setWriting(false)}>
          <CopyMessage text={`Chào ${names}, tụi mình nhắn các bạn một chút nhé:\n`} />
        </AdminModal>
      )}
    </main>
  )
}
