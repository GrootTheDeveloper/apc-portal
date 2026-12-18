import { type FormEvent, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'

import { AdminPanel } from '../../../../components/AdminPanel'
import { AsyncState } from '../../../../components/AsyncState'
import { Button } from '../../../../components/Button'
import { pillClass } from '../../../../components/buttonClass'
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
  const skill = searchParams.get('skill') ?? ''
  const page = Math.max(1, Number.parseInt(searchParams.get('page') ?? '1', 10) || 1)

  const [searchDraft, setSearchDraft] = useState(q)
  const [syncedQ, setSyncedQ] = useState(q)
  if (q !== syncedQ) {
    setSyncedQ(q)
    setSearchDraft(q)
  }
  const [skillDraft, setSkillDraft] = useState(skill)
  const [syncedSkill, setSyncedSkill] = useState(skill)
  if (skill !== syncedSkill) {
    setSyncedSkill(skill)
    setSkillDraft(skill)
  }

  const aboutApi = useApi<{ departments: DirectoryDepartment[] }>('/public/about')
  const departments = aboutApi.data?.departments ?? []

  const query = new URLSearchParams()
  query.set('page', String(page))
  query.set('pageSize', String(PAGE_SIZE))
  if (q) query.set('q', q)
  if (departmentId) query.set('departmentId', departmentId)
  if (skill) query.set('skill', skill)

  const members = useApi<Page<DirectoryMember>>(`/portal/members?${query.toString()}`)
  const items = members.data?.items ?? []
  const total = members.data?.total ?? 0
  const isFiltered = q !== '' || departmentId !== '' || skill !== ''
  const listEmpty = !members.loading && !members.error && items.length === 0
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE))
  // Gợi ý lọc nhanh: các kỹ năng gặp nhiều nhất ở trang đang xem.
  const counts = new Map<string, number>()
  for (const member of items) for (const name of member.skills) counts.set(name, (counts.get(name) ?? 0) + 1)
  const popularSkills = [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8).map(([name]) => name)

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
    updateParams({ q: searchDraft.trim() || null, skill: skillDraft.trim() || null })
  }

  function clearFilters() {
    setSearchDraft('')
    setSkillDraft('')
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
            <label className="sr-only" htmlFor="directory-skill">
              Tìm theo kỹ năng
            </label>
            <input
              id="directory-skill"
              type="search"
              maxLength={50}
              value={skillDraft}
              onChange={(event) => setSkillDraft(event.target.value)}
              placeholder="Kỹ năng (Figma, React…)"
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
          {popularSkills.length > 0 && (
            <div className="admin-body flex flex-wrap gap-2 pb-0">
              {popularSkills.map((name) => (
                <button
                  key={name}
                  type="button"
                  aria-pressed={skill.toLowerCase() === name.toLowerCase()}
                  onClick={() => updateParams({ skill: skill.toLowerCase() === name.toLowerCase() ? null : name })}
                  className={pillClass(skill.toLowerCase() === name.toLowerCase())}
                >
                  {name}
                </button>
              ))}
            </div>
          )}
          <ul aria-label="Danh sách thành viên" className="admin-body grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {items.map((member, index) => (
              <li key={member.id} className="grid content-start justify-items-center gap-1.5 rounded-lg bg-soft p-4 text-center">
                <MemberAvatar fullName={member.fullName} avatarUrl={member.avatarUrl} size="xl" tone={index % 4} />
                <Link to={`/portal/members/${member.id}`} className="font-display text-[20px] font-bold leading-tight hover:underline">
                  {member.fullName}
                </Link>
                <p className="text-[14px] text-muted">{member.department?.name ?? 'Chưa phân ban'}</p>
                <DirectoryRoleBadges roles={member.roles} />
                <DirectoryTagList items={member.skills} limit={3} emptyText="Chưa cập nhật kỹ năng" />
              </li>
            ))}
          </ul>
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
