import { type FormEvent, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'

import { AdminPanel } from '../../../../components/AdminPanel'
import { AsyncState } from '../../../../components/AsyncState'
import { Button } from '../../../../components/Button'
import { inputClass } from '../../../../components/formClass'
import { Pagination } from '../../../../components/Pagination'
import { Seo } from '../../../../components/Seo'
import { useApi } from '../../../../hooks/useApi'
import type { Page } from '../../../../lib/api'
import { DirectoryRoleBadges, DirectoryTagList, MemberAvatar } from '../MemberBadges'
import type { DirectoryDepartment, DirectoryMember } from '../types'

const PAGE_SIZE = 20

/** PAGE-MEM-09 — Danh bạ thành viên nội bộ (T6, MEM-10): chỉ hiện họ tên, ảnh đại diện, ban, vai trò, kỹ năng, lĩnh vực quan tâm. */
export function MemberDirectoryListPage() {
  const [searchParams, setSearchParams] = useSearchParams()

  const q = searchParams.get('q') ?? ''
  const departmentId = searchParams.get('departmentId') ?? ''
  const page = Math.max(1, Number.parseInt(searchParams.get('page') ?? '1', 10) || 1)

  const [searchDraft, setSearchDraft] = useState(q)
  const [syncedQ, setSyncedQ] = useState(q)
  if (q !== syncedQ) {
    setSyncedQ(q)
    setSearchDraft(q)
  }

  const aboutApi = useApi<{ departments: DirectoryDepartment[] }>('/public/about')
  const departments = aboutApi.data?.departments ?? []

  const query = new URLSearchParams()
  query.set('page', String(page))
  query.set('pageSize', String(PAGE_SIZE))
  if (q) query.set('q', q)
  if (departmentId) query.set('departmentId', departmentId)

  const members = useApi<Page<DirectoryMember>>(`/portal/members?${query.toString()}`)
  const items = members.data?.items ?? []
  const total = members.data?.total ?? 0
  const isFiltered = q !== '' || departmentId !== ''
  const listEmpty = !members.loading && !members.error && items.length === 0
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE))

  function updateParams(changes: Record<string, string | null>) {
    const next = new URLSearchParams(searchParams)
    for (const [key, value] of Object.entries(changes)) {
      if (value === null || value === '') next.delete(key)
      else next.set(key, value)
    }
    if (!('page' in changes)) next.delete('page')
    setSearchParams(next)
  }

  function handleSearchSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    updateParams({ q: searchDraft.trim() || null })
  }

  function clearFilters() {
    setSearchDraft('')
    setSearchParams(new URLSearchParams())
  }

  return (
    <main>
      <Seo
        title="Danh bạ thành viên"
        description="Danh bạ nội bộ thành viên CLB APC."
        path="/portal/members"
        robots="noindex, nofollow"
      />
      <h1 className="sr-only">Danh bạ thành viên</h1>
      <AdminPanel
        filters={
          <form onSubmit={handleSearchSubmit} role="search" aria-label="Tìm kiếm thành viên" className="flex flex-wrap items-center gap-2">
            <label className="sr-only" htmlFor="directory-q">
              Tìm theo tên
            </label>
            <input
              id="directory-q"
              type="search"
              maxLength={120}
              value={searchDraft}
              onChange={(event) => setSearchDraft(event.target.value)}
              placeholder="Họ tên thành viên"
              className={inputClass}
            />
            <label className="sr-only" htmlFor="directory-department">
              Ban chuyên môn
            </label>
            <select
              id="directory-department"
              value={departmentId}
              onChange={(event) => updateParams({ departmentId: event.target.value || null })}
              className={inputClass}
            >
              <option value="">Tất cả các ban</option>
              {departments.map((dept) => (
                <option key={dept.id} value={dept.id}>
                  {dept.name}
                </option>
              ))}
            </select>
            <Button type="submit" variant="outline">
              Tìm kiếm
            </Button>
            {isFiltered && (
              <Button type="button" variant="outline" onClick={clearFilters}>
                Xóa bộ lọc
              </Button>
            )}
          </form>
        }
      >
        <AsyncState
          loading={members.loading}
          error={members.error}
          empty={listEmpty}
          emptyText={
            total > 0
              ? 'Trang này không có thành viên nào.'
              : isFiltered
                ? 'Không tìm thấy thành viên nào khớp bộ lọc.'
                : 'Chưa có thành viên nào trong danh bạ.'
          }
          emptyAction={
            total > 0 && (
              <Button variant="outline" onClick={() => updateParams({ page: null })}>
                Về trang đầu
              </Button>
            )
          }
          onRetry={members.reload}
        >
          <div className="admin-scroll">
            <table className="admin-table [&_td]:!align-middle">
              <thead>
                <tr>
                  <th>Họ và tên</th>
                  <th>Ban</th>
                  <th>Vai trò</th>
                  <th>Kỹ năng</th>
                  <th>Quan tâm</th>
                </tr>
              </thead>
              <tbody>
                {items.map((member) => (
                  <tr key={member.id}>
                    <td>
                      <div className="flex items-center gap-2">
                        <MemberAvatar fullName={member.fullName} avatarUrl={member.avatarUrl} />
                        <Link to={`/portal/members/${member.id}`}>{member.fullName}</Link>
                      </div>
                    </td>
                    <td className="whitespace-nowrap">{member.department?.name ?? 'Chưa phân ban'}</td>
                    <td>
                      <DirectoryRoleBadges roles={member.roles} />
                    </td>
                    <td>
                      <DirectoryTagList items={member.skills} limit={3} emptyText="—" />
                    </td>
                    <td>
                      <DirectoryTagList items={member.interestAreas} limit={3} emptyText="—" />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {total > PAGE_SIZE && (
            <div className="admin-body">
              <Pagination
                currentPage={page}
                totalPages={totalPages}
                onPageChange={(nextPage) => updateParams({ page: nextPage <= 1 ? null : String(nextPage) })}
              />
            </div>
          )}
        </AsyncState>
      </AdminPanel>
    </main>
  )
}
