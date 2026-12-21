import { useEffect, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'

import { AsyncState } from '../../../../components/AsyncState'
import { Button } from '../../../../components/Button'
import { PersonAvatar } from '../../../../components/PersonAvatar'
import { Pagination } from '../../../../components/Pagination'
import { Seo } from '../../../../components/Seo'
import { useApi } from '../../../../hooks/useApi'
import type { Page } from '../../../../lib/api'
import type { DirectoryDepartment, DirectoryMember } from '../types'

const PAGE_SIZE = 20

const CHIP = (active: boolean) =>
  `inline-flex min-h-10 items-center rounded-full px-3.5 font-bold ${active ? 'bg-ink text-paper' : 'bg-[#EEF3F9] text-ink hover:bg-apc-blue-pale'}`

/** PAGE-MEM-09 — "Tìm người giúp" (Danh-ba.dc.html, T6, MEM-10): chỉ hiện họ tên, ảnh, ban, kỹ năng; hồ sơ mở trong modal. */
export function MemberDirectoryListPage() {
  const [searchParams, setSearchParams] = useSearchParams()

  const q = searchParams.get('q') ?? ''
  const departmentId = searchParams.get('departmentId') ?? ''
  const skill = searchParams.get('skill') ?? ''
  const page = Math.max(1, Number.parseInt(searchParams.get('page') ?? '1', 10) || 1)

  const departments = useApi<{ departments: DirectoryDepartment[] }>('/public/about').data?.departments ?? []
  // Kỹ năng phổ biến lấy từ toàn danh bạ, không chỉ trang đang xem.
  const popularSkills = useApi<{ items: { name: string; count: number }[] }>('/portal/members/skills').data?.items ?? []

  const query = new URLSearchParams({ page: String(page), pageSize: String(PAGE_SIZE) })
  if (q) query.set('q', q)
  if (departmentId) query.set('departmentId', departmentId)
  if (skill) query.set('skill', skill)

  const members = useApi<Page<DirectoryMember>>(`/portal/members?${query}`)
  const items = members.data?.items ?? []
  const total = members.data?.total ?? 0
  const isFiltered = q !== '' || departmentId !== '' || skill !== ''
  const listEmpty = !members.loading && !members.error && items.length === 0
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE))

  // Ô tìm giữ chữ riêng, ngừng gõ 300ms mới đưa lên URL: gõ dấu tiếng Việt không bị mất chữ, không gọi API từng phím.
  const [text, setText] = useState(q)
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  const sent = useRef(q)
  useEffect(() => () => clearTimeout(timer.current), [])
  // URL đổi từ chỗ khác (bấm lại tab, nút Lùi): ô tìm theo URL.
  useEffect(() => {
    if (q === sent.current) return
    sent.current = q
    setText(q)
  }, [q])
  const search = (value: string) => {
    setText(value)
    clearTimeout(timer.current)
    timer.current = setTimeout(() => updateParams({ q: value.trim() || null }, true), 300)
  }

  function updateParams(changes: Record<string, string | null>, replace = false) {
    // Đổi bộ lọc khi chữ vừa gõ chưa kịp lên URL thì đưa lên cùng lúc.
    clearTimeout(timer.current)
    const all = { q: text.trim() || null, ...changes }
    sent.current = all.q ?? ''
    const next = new URLSearchParams(searchParams)
    for (const [key, value] of Object.entries(all)) {
      if (value === null || value === '') next.delete(key)
      else next.set(key, value)
    }
    if (!('page' in changes)) next.delete('page')
    setSearchParams(next, { replace })
  }

  const isSkill = (name: string) => skill.toLowerCase() === name.toLowerCase()

  return (
    <main>
      <Seo title="Danh bạ thành viên" description="Danh bạ nội bộ thành viên CLB APC." path="/portal/members" robots="noindex, nofollow" />
      <div className="mb-3 flex flex-wrap items-center gap-3">
        <h1 className="font-display text-[28px] font-bold leading-tight">Tìm người giúp</h1>
        <input
          type="search"
          aria-label="Tìm thành viên"
          maxLength={120}
          value={text}
          onChange={(event) => search(event.target.value)}
          placeholder="Tìm theo tên hoặc kỹ năng"
          className="min-h-11 max-w-[360px] flex-[1_1_240px] rounded-lg border border-[#9FB0C6] px-3.5 focus-visible:outline focus-visible:outline-2 focus-visible:outline-apc-blue"
        />
        <select
          aria-label="Ban chuyên môn"
          value={departmentId}
          onChange={(event) => updateParams({ departmentId: event.target.value || null })}
          className="min-h-11 rounded-lg border border-[#9FB0C6] bg-paper px-3 text-[14px]"
        >
          <option value="">Tất cả các ban</option>
          {departments.map((dept) => (
            <option key={dept.id} value={dept.id}>
              {dept.name}
            </option>
          ))}
        </select>
      </div>

      <div role="group" aria-label="Lọc theo kỹ năng" className="mb-4 flex flex-wrap gap-2">
        <button type="button" aria-pressed={skill === ''} onClick={() => updateParams({ skill: null })} className={CHIP(skill === '')}>
          Tất cả
        </button>
        {popularSkills.map(({ name }) => (
          <button key={name} type="button" aria-pressed={isSkill(name)} onClick={() => updateParams({ skill: isSkill(name) ? null : name })} className={CHIP(isSkill(name))}>
            {name}
          </button>
        ))}
      </div>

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
          isFiltered && (
            <Button
              variant="outline"
              onClick={() => {
                clearTimeout(timer.current)
                setSearchParams(new URLSearchParams())
              }}
            >
              Xóa bộ lọc
            </Button>
          )
        }
        onRetry={members.reload}
      >
        <ul aria-label="Danh sách thành viên" className="grid grid-cols-1 gap-4 min-[480px]:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {items.map((member) => (
            <li key={member.id} className="portal-card grid content-start justify-items-center gap-2 p-4 text-center">
              <PersonAvatar name={member.fullName} src={member.avatarUrl} size={64} />
              <p className="font-extrabold">{member.fullName}</p>
              <p className="text-[14px] text-[#4F6178]">{member.department?.name ?? 'Chưa phân ban'}</p>
              <ul className="flex flex-wrap justify-center gap-1">
                {member.skills.slice(0, 3).map((name) => (
                  <li key={name} className="whitespace-nowrap rounded-md bg-apc-blue-pale px-2 text-[13px] font-bold text-apc-blue-deep">
                    {name}
                  </li>
                ))}
              </ul>
              <Link
                to={`/portal/members/${member.id}`}
                aria-label={`Xem hồ sơ ${member.fullName}`}
                className="mt-auto inline-flex min-h-11 w-full items-center justify-center rounded-lg font-bold text-ink shadow-[inset_0_0_0_1px_#9FB0C6] hover:text-apc-blue"
              >
                Xem hồ sơ
              </Link>
            </li>
          ))}
        </ul>
        {total > PAGE_SIZE && (
          <Pagination
            currentPage={page}
            totalPages={totalPages}
            onPageChange={(nextPage) => updateParams({ page: nextPage <= 1 ? null : String(nextPage) })}
          />
        )}
      </AsyncState>
      <p className="mt-4 text-[14px] text-[#4F6178]">Kỹ năng do thành viên tự khai trong hồ sơ.</p>
    </main>
  )
}
