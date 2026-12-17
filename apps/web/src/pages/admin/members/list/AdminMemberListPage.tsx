import { useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'

import { AsyncState } from '../../../../components/AsyncState'
import { Button } from '../../../../components/Button'
import { buttonClass } from '../../../../components/buttonClass'
import { inputClass, labelClass } from '../../../../components/formClass'
import { AdminPanel } from '../../../../components/AdminPanel'
import { Pagination } from '../../../../components/Pagination'
import { useApi } from '../../../../hooks/useApi'
import { useAuth } from '../../../../hooks/useAuth'
import { api, ApiError, type Page } from '../../../../lib/api'
import { hasRole } from '../../../../lib/auth'
import { formatDate } from '../../../../lib/format'
import {
  ACCOUNT_STATUS_LABEL,
  MEMBER_STATUS_LABEL,
  type MemberListItem,
  type MemberStatus,
  ROLE_LABEL,
  type RoleName,
} from '../members.types'

const PAGE_SIZE = 20

export function AdminMemberListPage() {
  const { user } = useAuth()
  const isBoard = hasRole(user, 'BOARD')
  const [searchParams, setSearchParams] = useSearchParams()

  const page = Math.max(1, Number.parseInt(searchParams.get('page') ?? '1', 10) || 1)
  const q = searchParams.get('q') ?? ''
  const departmentId = searchParams.get('departmentId') ?? ''
  const role = (searchParams.get('role') ?? '') as RoleName | ''
  const status = (searchParams.get('status') ?? '') as MemberStatus | ''

  const [searchDraft, setSearchDraft] = useState(q)
  const [exporting, setExporting] = useState(false)
  const [exportError, setExportError] = useState('')

  // Tải danh sách ban cho dropdown lọc
  const departmentsApi = useApi<{ id: string; name: string }[]>(isBoard ? '/admin/accounts/departments' : null)

  const queryParams = new URLSearchParams()
  queryParams.set('page', String(page))
  queryParams.set('pageSize', String(PAGE_SIZE))
  if (q) queryParams.set('q', q)
  if (departmentId) queryParams.set('departmentId', departmentId)
  if (role) queryParams.set('role', role)
  if (status) queryParams.set('status', status)

  const membersApi = useApi<Page<MemberListItem>>(`/admin/members?${queryParams.toString()}`)

  function updateQuery(updates: Record<string, string | null>) {
    const next = new URLSearchParams(searchParams)
    for (const [key, val] of Object.entries(updates)) {
      if (val === null || val === '') {
        next.delete(key)
      } else {
        next.set(key, val)
      }
    }
    // Đổi bộ lọc thì reset về trang 1
    if (!('page' in updates)) {
      next.delete('page')
    }
    setSearchParams(next)
  }

  function handleSearchSubmit(e: React.FormEvent) {
    e.preventDefault()
    updateQuery({ q: searchDraft.trim() || null })
  }

  return (
    <main>
      <h1 className="sr-only">Danh sách thành viên</h1>
      {exportError && <p role="alert" className="admin-note admin-note-red">{exportError}</p>}
      <AdminPanel filters={
        <form onSubmit={handleSearchSubmit} role="search" className="flex flex-wrap items-end gap-2">
          <div>
            <label className={labelClass}>Tìm kiếm</label>
            <div className="flex gap-2">
              <input
                type="text"
                className={inputClass}
                placeholder="Họ tên, MSSV, email..."
                value={searchDraft}
                onChange={(e) => setSearchDraft(e.target.value)}
              />
              <Button type="submit" variant="outline">
                Tìm
              </Button>
            </div>
          </div>

          {/* Ban chuyên môn: BOARD được chọn mọi ban, Quản lý ban bị giới hạn ban của mình */}
          {isBoard ? (
            <div>
              <label className={labelClass}>Ban chuyên môn</label>
              <select
                className={inputClass}
                value={departmentId}
                onChange={(e) => updateQuery({ departmentId: e.target.value || null })}
              >
                <option value="">Tất cả các ban</option>
                {departmentsApi.data?.map((dept) => (
                  <option key={dept.id} value={dept.id}>
                    {dept.name}
                  </option>
                ))}
              </select>
            </div>
          ) : (
            <div>
              <label className={labelClass}>Phạm vi</label>
              <input
                type="text"
                className={inputClass}
                value="Trong ban quản lý"
                disabled
              />
            </div>
          )}

          <div>
            <label className={labelClass}>Trạng thái thành viên</label>
            <select
              className={inputClass}
              value={status}
              onChange={(e) => updateQuery({ status: e.target.value || null })}
            >
              <option value="">Tất cả trạng thái</option>
              <option value="ACTIVE">{MEMBER_STATUS_LABEL.ACTIVE}</option>
              <option value="PAUSED">{MEMBER_STATUS_LABEL.PAUSED}</option>
              <option value="LEFT">{MEMBER_STATUS_LABEL.LEFT}</option>
            </select>
          </div>

          <div>
            <label className={labelClass}>Vai trò</label>
            <select
              className={inputClass}
              value={role}
              onChange={(e) => updateQuery({ role: e.target.value || null })}
            >
              <option value="">Tất cả vai trò</option>
              <option value="MEMBER">{ROLE_LABEL.MEMBER}</option>
              <option value="DEPARTMENT_MANAGER">{ROLE_LABEL.DEPARTMENT_MANAGER}</option>
              <option value="BOARD">{ROLE_LABEL.BOARD}</option>
              <option value="TECH_ADMIN">{ROLE_LABEL.TECH_ADMIN}</option>
            </select>
          </div>
        </form>
      } actions={<>
        {/* Nút Xuất CSV cho D5 — CHỈ HIỂN THỊ VỚI BOARD */}
        {isBoard && (
          <div className="flex-shrink-0">
            <Button
              variant="outline"
              disabled={exporting}
              onClick={async () => {
                setExporting(true)
                setExportError('')
                try {
                  const result = await api<{ id: string }>('/admin/members/export', { method: 'POST' })
                  window.location.assign(`/api/portal/exports/${encodeURIComponent(result.id)}/download`)
                } catch (error) {
                  setExportError(error instanceof ApiError ? error.message : 'Không tạo được file xuất. Vui lòng thử lại.')
                } finally {
                  setExporting(false)
                }
              }}
              title="Xuất danh sách thành viên ra CSV bảo vệ"
            >
              <svg className="w-4 h-4 mr-2" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 10v6m0 0l-3-3m3 3l3-3m2 8H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
              </svg>
              {exporting ? 'Đang tạo CSV…' : 'Xuất CSV'}
            </Button>
            <Link className={`${buttonClass('outline')} ml-2`} to="/admin/members/import">Nhập CSV</Link>
          </div>
        )}
      </>}>
      {/* Danh sách thành viên */}
      <AsyncState
        loading={membersApi.loading}
        error={membersApi.error}
        empty={!membersApi.data || membersApi.data.items.length === 0}
        emptyText="Không tìm thấy thành viên nào phù hợp với bộ lọc hiện tại."
        onRetry={membersApi.reload}
      >
        {membersApi.data && (
          <>
            <div className="admin-scroll">
              <table className="admin-table">
                <thead>
                  <tr>
                    <th>Họ và tên</th>
                    <th>MSSV</th>
                    <th>Ban</th>
                    <th>Vai trò</th>
                    <th>Trạng thái</th>
                    <th>Tài khoản</th>
                    <th>Ngày tham gia</th>
                    <th className="text-right">Thao tác</th>
                  </tr>
                </thead>
                <tbody>
                  {membersApi.data.items.map((member: MemberListItem) => (
                    <tr key={member.id}>
                      <td>
                        <div className="flex items-center gap-2">
                          {member.avatarUrl ? (
                            <img
                              src={member.avatarUrl}
                              alt={member.fullName}
                              className="w-8 h-8 rounded-full object-cover bg-soft"
                            />
                          ) : (
                            <div className="w-8 h-8 rounded-full bg-soft flex items-center justify-center font-bold text-xs text-muted">
                              {member.fullName.charAt(0).toUpperCase()}
                            </div>
                          )}
                          <div>
                            <Link to={`/admin/members/${member.id}`}>{member.fullName}</Link>
                            <div className="text-xs text-muted font-normal">{member.email}</div>
                          </div>
                        </div>
                      </td>
                      <td>
                        {member.studentId || '—'}
                      </td>
                      <td>
                        {member.department?.name || 'Chưa gán'}
                      </td>
                      <td>
                        <div className="flex flex-wrap gap-1">
                          {member.roles.map((r, idx) => (
                            <span
                              key={idx}
                              className="admin-badge"
                            >
                              {ROLE_LABEL[r.role]}
                            </span>
                          ))}
                        </div>
                      </td>
                      <td>
                        <span
                          className={`admin-badge ${
                            member.memberStatus === 'ACTIVE'
                              ? 'admin-badge-blue'
                              : member.memberStatus === 'PAUSED'
                                ? 'admin-badge-gold'
                                : ''
                          }`}
                        >
                          {MEMBER_STATUS_LABEL[member.memberStatus]}
                        </span>
                      </td>
                      <td>
                        <span
                          className={`admin-badge ${
                            member.accountStatus === 'ACTIVE'
                              ? 'admin-badge-blue'
                              : member.accountStatus === 'PENDING_ACTIVATION'
                                ? 'admin-badge-gold'
                                : member.accountStatus === 'LOCKED'
                                  ? 'admin-badge-red'
                                  : ''
                          }`}
                        >
                          {ACCOUNT_STATUS_LABEL[member.accountStatus]}
                        </span>
                      </td>
                      <td className="whitespace-nowrap">
                        {formatDate(member.createdAt)}
                      </td>
                      <td className="whitespace-nowrap text-right">
                        {isBoard && (
                          <Link className="admin-icon" to={`/admin/members/${member.id}/account`} aria-label={`Tài khoản của ${member.fullName}`} title="Tài khoản">
                            <span aria-hidden className="material-symbols-outlined">manage_accounts</span>
                          </Link>
                        )}
                        <Link className="admin-icon" to={`/admin/members/${member.id}`} aria-label={`Hồ sơ của ${member.fullName}`} title="Hồ sơ">
                          <span aria-hidden className="material-symbols-outlined">badge</span>
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {membersApi.data.total > membersApi.data.pageSize && (
              <div className="admin-body">
                <Pagination
                  currentPage={membersApi.data.page}
                  totalPages={Math.ceil(membersApi.data.total / membersApi.data.pageSize)}
                  onPageChange={(p) => updateQuery({ page: String(p) })}
                />
              </div>
            )}
          </>
        )}
      </AsyncState>
      </AdminPanel>
    </main>
  )
}
