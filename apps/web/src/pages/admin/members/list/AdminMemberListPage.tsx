import { useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'

import { ActionMenu } from '../../../../components/ActionMenu'
import { AdminModal } from '../../../../components/AdminModal'
import { AdminPanel } from '../../../../components/AdminPanel'
import { AsyncState } from '../../../../components/AsyncState'
import { Button } from '../../../../components/Button'
import { buttonClass } from '../../../../components/buttonClass'
import { ConfirmDialog } from '../../../../components/ConfirmDialog'
import { CopyMessage } from '../../../../components/CopyMessage'
import { FilterSelect } from '../../../../components/FilterSelect'
import { inputClass, labelClass } from '../../../../components/formClass'
import { Icon } from '../../../../components/Icon'
import { ListHead } from '../../../../components/ListHead'
import { Pagination } from '../../../../components/Pagination'
import { PersonAvatar } from '../../../../components/PersonAvatar'
import { SearchField } from '../../../../components/SearchField'
import { SelectBar } from '../../../../components/SelectBar'
import { useApi } from '../../../../hooks/useApi'
import { useAuth } from '../../../../hooks/useAuth'
import { useSelection } from '../../../../hooks/useSelection'
import { useToast } from '../../../../hooks/useToast'
import { api, ApiError, type Page } from '../../../../lib/api'
import { hasRole } from '../../../../lib/auth'
import { MEMBER_STATUS_LABEL, type MemberListItem, type MemberStatus, ROLE_LABEL } from '../members.types'

const PAGE_SIZE = 20

/** Chỉ ghi khi có điều cần để ý; đang hoạt động bình thường thì để trống. */
function MemberNote({ member }: { member: MemberListItem }) {
  if (member.memberStatus !== 'ACTIVE') return <span className="admin-badge">{MEMBER_STATUS_LABEL[member.memberStatus]}</span>
  if (member.accountStatus === 'PENDING_ACTIVATION') return <span className="admin-badge admin-badge-gold">Chưa đăng nhập lần nào</span>
  if (member.accountStatus === 'LOCKED') return <span className="admin-badge admin-badge-red">Tài khoản bị khóa</span>
  return null
}

export function AdminMemberListPage() {
  const { user } = useAuth()
  const isBoard = hasRole(user, 'BOARD')
  const toast = useToast()
  const [searchParams, setSearchParams] = useSearchParams()

  const page = Math.max(1, Number.parseInt(searchParams.get('page') ?? '1', 10) || 1)
  const q = searchParams.get('q') ?? ''
  const departmentId = searchParams.get('departmentId') ?? ''
  const status = searchParams.get('status') ?? ''

  const departments = useApi<{ id: string; name: string }[]>(isBoard ? '/admin/accounts/departments' : null)

  // Dùng cho cả danh sách lẫn tệp tải về: thấy ai trên màn thì tải đúng những người đó.
  const filters = Object.fromEntries(Object.entries({ q, departmentId, status }).filter(([, value]) => value))
  const query = new URLSearchParams({ ...filters, page: String(page), pageSize: String(PAGE_SIZE) })
  const members = useApi<Page<MemberListItem>>(`/admin/members?${query}`, undefined, { keepPrevious: true })
  const items = members.data?.items ?? []

  const selection = useSelection(items.map((member) => member.id))
  const chosen = items.filter((member) => selection.has(member.id))
  const [dialog, setDialog] = useState<'move' | 'message' | null>(null)
  const [newDepartment, setNewDepartment] = useState('')
  const [exporting, setExporting] = useState(false)
  const [exportError, setExportError] = useState('')

  function update(changes: Record<string, string>, replace = false) {
    const next = new URLSearchParams(searchParams)
    for (const [key, value] of Object.entries(changes)) {
      if (value) next.set(key, value)
      else next.delete(key)
    }
    if (!('page' in changes)) next.delete('page')
    setSearchParams(next, { replace })
  }

  async function exportCsv() {
    if (exporting) return
    setExporting(true)
    setExportError('')
    try {
      const result = await api<{ id: string }>('/admin/members/export', { body: filters })
      window.location.assign(`/api/portal/exports/${encodeURIComponent(result.id)}/download`)
    } catch (error) {
      setExportError(error instanceof ApiError ? error.message : 'Tụi mình chưa tạo được tệp. Bạn thử lại giúp nhé.')
    } finally {
      setExporting(false)
    }
  }

  /** Đổi lần lượt từng bạn; bạn nào chưa đổi được thì vẫn giữ dấu, bấm lại chỉ chạy tiếp những bạn đó. */
  async function moveDepartment(reason: string) {
    const failed: { member: MemberListItem; message: string }[] = []
    for (const member of chosen) {
      try {
        await api(`/admin/members/${member.id}`, { method: 'PATCH', body: { departmentId: newDepartment, reason, updatedAt: member.updatedAt } })
      } catch (error) {
        failed.push({ member, message: error instanceof ApiError ? error.message : 'Chưa đổi được.' })
      }
    }
    members.reload()
    selection.set(failed.map(({ member }) => member.id))
    const done = chosen.length - failed.length
    if (failed.length === 0) {
      toast(`Đã đổi ban cho ${done} bạn`)
      return
    }
    throw new ApiError(0, 'partial', `Đã đổi ban cho ${done} trên ${chosen.length} bạn. ${failed.map(({ member, message }) => `${member.fullName}: ${message}`).join(' ')}`)
  }

  const departmentName = departments.data?.find((department) => department.id === departmentId)?.name
  const names = new Intl.ListFormat('vi').format(chosen.map((member) => member.fullName))

  return (
    <main>
      <h1 className="sr-only">Danh sách thành viên</h1>
      <ListHead
        tabs={
          <div className="flex flex-wrap items-center gap-2 max-sm:contents">
            <SearchField label="Tên hoặc MSSV" value={q} onSearch={(value) => update({ q: value }, true)} />
            {/* Quản lý ban chỉ thấy ban mình nên không có gì để chọn. */}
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
            <FilterSelect label="Tình trạng" value={status} onChange={(value) => update({ status: value })}>
              <option value="">Mọi tình trạng</option>
              {(Object.keys(MEMBER_STATUS_LABEL) as MemberStatus[]).map((value) => (
                <option key={value} value={value}>
                  {MEMBER_STATUS_LABEL[value]}
                </option>
              ))}
            </FilterSelect>
          </div>
        }
        extra={
          isBoard && (
            <ActionMenu
              compact
              label="Việc khác với danh sách"
              items={[
                { label: 'Tải danh sách', icon: 'download', onClick: exportCsv },
                { label: 'Tạo từng tài khoản', icon: 'manage_accounts', to: '/admin/accounts' },
              ]}
            />
          )
        }
        action={
          isBoard && (
            <Link to="/admin/members/import" className={buttonClass()}>
              <Icon name="person_add" className="text-[20px]" />
              Thêm thành viên
            </Link>
          )
        }
      />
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

      <AsyncState
        loading={members.loading}
        error={members.error}
        refreshing={members.refreshing}
        empty={items.length === 0}
        filtered={Object.keys(filters).length > 0}
        emptyText={q ? `Không thấy ai tên “${q}”` : 'Chưa có bạn nào ở đây'}
        emptyNote={departmentName ? `Bạn đang lọc trong ban ${departmentName}.` : undefined}
        emptyAction={
          Object.keys(filters).length > 0 && (
            <Button variant="blue" onClick={() => setSearchParams(new URLSearchParams())}>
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
                  <th className="max-sm:hidden">Tình trạng</th>
                </tr>
              </thead>
              <tbody>
                {items.map((member) => {
                  const department = member.department?.name ?? 'Chưa có ban'
                  const roles = member.roles.filter(({ role }) => role !== 'MEMBER').map(({ role }) => ROLE_LABEL[role])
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
                            <p className="text-muted">{member.studentId ?? 'Chưa có MSSV'}</p>
                            <p className="flex flex-wrap items-center gap-x-2 gap-y-1 sm:hidden">
                              {[department, ...new Set(roles)].join(', ')}
                              <MemberNote member={member} />
                            </p>
                          </div>
                        </div>
                      </td>
                      <td className="font-bold max-sm:hidden">{department}</td>
                      <td className="max-sm:hidden">{roles.length > 0 ? <b>{[...new Set(roles)].join(', ')}</b> : <span className="text-muted">{ROLE_LABEL.MEMBER}</span>}</td>
                      <td className="max-sm:hidden">
                        <MemberNote member={member} />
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

      {chosen.length > 0 && (
        <SelectBar label={`Đang chọn ${chosen.length} bạn`} onClear={selection.clear}>
          {isBoard && (
            <Button
              variant="blue"
              onClick={() => {
                setNewDepartment('')
                setDialog('move')
              }}
            >
              <Icon name="swap_horiz" className="text-[20px]" />
              Đổi ban
            </Button>
          )}
          <Button variant="outline" onClick={() => setDialog('message')}>
            <Icon name="content_copy" className="text-[20px]" />
            Chép tin cho nhóm
          </Button>
        </SelectBar>
      )}

      <ConfirmDialog
        open={dialog === 'move'}
        title={`Đổi ban cho ${chosen.length} bạn?`}
        description={
          <>
            <p>Bạn nào đang làm quản lý ở ban cũ sẽ thôi giữ vai đó. Vai ở ban mới cần được giao lại.</p>
            <label className={`${labelClass} mt-3`}>
              Ban mới
              <select className={inputClass} value={newDepartment} onChange={(event) => setNewDepartment(event.target.value)}>
                <option value="">Bạn chọn ban giúp nhé</option>
                {departments.data?.map((department) => (
                  <option key={department.id} value={department.id}>
                    {department.name}
                  </option>
                ))}
              </select>
            </label>
          </>
        }
        reasonLabel="Lý do"
        confirmLabel={`Đổi ban cho ${chosen.length} bạn`}
        onConfirm={async ({ reason }) => {
          if (!newDepartment) throw new ApiError(0, 'missing', 'Bạn chọn ban mới trước nhé.')
          await moveDepartment(reason)
        }}
        onClose={() => setDialog(null)}
      />
      {dialog === 'message' && (
        <AdminModal narrow title="Chép tin cho nhóm" onClose={() => setDialog(null)}>
          <CopyMessage text={`Chào ${names}, tụi mình nhắn các bạn một chút nhé:\n`} />
        </AdminModal>
      )}
    </main>
  )
}
