import { type ReactNode, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'

import { AdminModal } from '../../../../components/AdminModal'
import { AsyncState } from '../../../../components/AsyncState'
import { Button } from '../../../../components/Button'
import { buttonClass, pillClass } from '../../../../components/buttonClass'
import { Icon } from '../../../../components/Icon'
import { Pagination } from '../../../../components/Pagination'
import { PersonAvatar } from '../../../../components/PersonAvatar'
import { SearchField } from '../../../../components/SearchField'
import { Seo } from '../../../../components/Seo'
import { useApi } from '../../../../hooks/useApi'
import { usePortalMobile } from '../../../../hooks/usePortalMobile'
import type { Page } from '../../../../lib/api'
import { zaloLink } from '../../../../lib/zalo'
import { ClubTabs, TAG_BLUE } from '../MemberBits'
import { type DirectoryFilters, type DirectoryMember, joinedText, memberLine } from '../types'

/** Mở trang hiện hai hàng; bấm "Xem thêm" mới tải phần còn lại. */
const FIRST = 8
const MORE = 100

const SEARCH_LABEL = 'Tìm bạn biết Figma hoặc nhập tên thành viên'

/** Danh bạ (PAGE-MEM-09, MEM-10): tìm theo tên hoặc kỹ năng, lọc theo ban; số Zalo chỉ có khi chính chủ chia sẻ. */
export function MemberDirectoryListPage() {
  const [params, setParams] = useSearchParams()
  const narrow = usePortalMobile()
  const q = params.get('q') ?? ''
  const departmentId = params.get('departmentId') ?? ''
  const board = params.get('board') === '1'
  const skill = params.get('skill') ?? ''
  const more = params.get('more') === '1'
  const page = more ? Math.max(1, Number.parseInt(params.get('page') ?? '1', 10) || 1) : 1
  const pageSize = more ? MORE : FIRST

  const filters = useApi<DirectoryFilters>('/portal/members/skills').data

  const query = new URLSearchParams({ page: String(page), pageSize: String(pageSize) })
  if (q) query.set('q', q)
  if (departmentId) query.set('departmentId', departmentId)
  if (board) query.set('board', '1')
  if (skill) query.set('skill', skill)
  const members = useApi<Page<DirectoryMember>>(`/portal/members?${query}`, undefined, { keepPrevious: true })
  const items = members.data?.items ?? []
  const total = members.data?.total ?? 0
  const filtered = q !== '' || departmentId !== '' || board || skill !== ''

  /** Đổi bộ lọc thì về lại phần đầu danh sách. */
  function update(changes: Record<string, string | null>, replace = false) {
    setParams(
      (current) => {
        const next = new URLSearchParams(current)
        for (const [key, value] of Object.entries({ more: null, page: null, ...changes })) {
          if (value) next.set(key, value)
          else next.delete(key)
        }
        return next
      },
      { replace },
    )
  }
  const isSkill = (name: string) => skill.toLowerCase() === name.toLowerCase()
  const rest = total - items.length

  function skillOptions(close?: () => void) {
    return (
      <div role="group" aria-label="Lọc theo kỹ năng" className="flex flex-wrap gap-2 sm:contents max-sm:[&>button]:min-h-11 max-sm:[&>button]:max-w-full max-sm:[&>button]:whitespace-normal max-sm:[&>button]:[overflow-wrap:anywhere]">
        {filters?.items.map(({ name }) => (
          <button
            key={name}
            type="button"
            aria-pressed={isSkill(name)}
            onClick={() => {
              update({ skill: isSkill(name) ? null : name })
              close?.()
            }}
            className={isSkill(name) ? pillClass(true) : SKILL_CHIP}
          >
            {name}
          </button>
        ))}
      </div>
    )
  }

  return (
    <main>
      <Seo title="Danh bạ thành viên" description="Danh bạ nội bộ thành viên CLB APC." path="/portal/members" robots="noindex, nofollow" />
      <ClubTabs total={filters?.total} />
      <div className="mb-2 mt-3 flex sm:mb-3.5 flex-wrap items-center justify-between gap-x-6 gap-y-3 sm:mt-2">
        <h1 className="font-display text-[46px] font-extrabold leading-[1.05] max-lg:text-[36px] max-sm:sr-only">Tìm bạn hỗ trợ trong CLB</h1>
        <div className="flex w-full sm:w-[430px] [&>.search-field]:!max-w-none [&>.search-field]:!flex-1 [&_.field:not(:focus)]:!shadow-none [&_.field]:!min-h-[52px] [&_.field]:!text-ellipsis [&_.field]:!rounded-[14px] [&_.field]:!bg-soft [&_.field]:!font-semibold [&_.field]:!pl-12 [&_.material-symbols-outlined]:!left-4">
          <SearchField label={SEARCH_LABEL} placeholder={narrow ? 'Tìm bạn biết Figma' : SEARCH_LABEL} value={q} onSearch={(value) => update({ q: value || null }, true)} />
        </div>
      </div>

      {filters && (
        <div className="flex min-w-0 items-center gap-2 max-sm:mb-2 sm:mb-4 sm:flex-wrap">
          <div role="group" aria-label="Lọc theo ban" className={CHIP_ROW}>
            <button type="button" aria-pressed={!departmentId && !board && !skill} onClick={() => update({ departmentId: null, board: null, skill: null })} className={pillClass(!departmentId && !board && !skill)}>
              Tất cả <span className="max-sm:hidden">{filters.total}</span>
            </button>
            {filters.departments.map((department) => {
              const active = department.id === departmentId
              return (
                <button key={department.id} type="button" aria-pressed={active} onClick={() => update({ departmentId: active ? null : department.id, board: null })} className={pillClass(active)}>
                  {department.name.replace(/^Ban /, '')} <span className="max-sm:hidden">{department.count}</span>
                </button>
              )
            })}
            {filters.board > 0 && (
              <button type="button" aria-pressed={board} onClick={() => update({ board: board ? null : '1', departmentId: null })} className={pillClass(board)}>
                Ban Chủ nhiệm <span className="max-sm:hidden">{filters.board}</span>
              </button>
            )}
          </div>
          {filters.items.length > 0 && (
            narrow ? (
              <SkillSheet skill={skill}>{skillOptions}</SkillSheet>
            ) : (
              <>
                <span aria-hidden className="mx-1 h-7 w-0.5 bg-[#D5DDE8] max-sm:hidden" />
                {skillOptions()}
              </>
            )
          )}
        </div>
      )}

      <AsyncState
        loading={members.loading}
        error={members.error}
        refreshing={members.refreshing}
        empty={items.length === 0}
        filtered={filtered}
        emptyText={filtered ? 'Tụi mình chưa tìm thấy bạn nào phù hợp' : 'Danh bạ chưa có ai'}
        emptyNote={filtered ? 'Bạn thử tên hoặc kỹ năng khác, hoặc bỏ bớt bộ lọc nhé.' : undefined}
        emptyAction={
          filtered && (
            <Button type="button" variant="outline" onClick={() => setParams({})}>
              Xem cả CLB
            </Button>
          )
        }
        onRetry={members.reload}
      >
        <ul aria-label="Danh sách thành viên" className="grid sm:grid-cols-2 sm:gap-3.5 md:grid-cols-3 lg:grid-cols-4">
          {items.map((member) => (
            <MemberCard key={member.id} member={member} search={params.toString()} />
          ))}
        </ul>
        {more && (
          <div className="mt-4">
            <Pagination currentPage={page} totalPages={Math.ceil(total / MORE)} onPageChange={(next) => update({ more: '1', page: next > 1 ? String(next) : null })} />
          </div>
        )}
      </AsyncState>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
        <p className="flex items-center gap-2 text-[15px] text-muted">
          <Icon name="lock" className="text-[20px]" />
          Chỉ thành viên trong CLB mới xem được trang này. Các kỹ năng ở đây do mỗi bạn tự cập nhật.
        </p>
        {!more && rest > 0 && !members.error && (
          <Button type="button" variant="outline" disabled={members.refreshing} className="max-sm:w-full" onClick={() => update({ more: '1' }, true)}>
            <Icon name="keyboard_arrow_down" className="text-[20px]" />
            Xem thêm {rest} bạn
          </Button>
        )}
      </div>
    </main>
  )
}

// Hàng ban cuộn riêng để nút kỹ năng luôn trong tầm tay.
const CHIP_ROW = 'flex min-w-0 flex-1 snap-x snap-proximity gap-2 overflow-x-auto overscroll-x-contain py-1 [scrollbar-width:none] motion-safe:scroll-smooth sm:contents [&>button]:shrink-0 max-sm:[&>button]:min-h-11 max-sm:[&>button]:snap-start'
const SKILL_CHIP = 'pill inline-flex items-center bg-apc-blue-pale font-bold text-[#0B4A94] hover:bg-[#C9DEF7]'

function SkillSheet({ skill, children }: { skill: string; children: (close: () => void) => ReactNode }) {
  const [open, setOpen] = useState(false)
  const close = () => setOpen(false)
  return (
    <>
      <button
        type="button"
        aria-label="Kỹ năng"
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => setOpen(true)}
        className={`inline-flex min-h-11 max-w-[42%] shrink-0 items-center gap-1 rounded-xl px-3 py-1.5 text-[15px] font-extrabold ${skill ? 'bg-apc-blue text-paper' : 'bg-apc-blue-pale text-[#0B4A94]'}`}
      >
        <span className="min-w-0 text-left leading-tight">
          Kỹ năng
          {skill && <span className="block truncate text-[13px] font-semibold">{skill}</span>}
        </span>
        <Icon name="expand_more" className="shrink-0 text-[20px]" />
      </button>
      {open && (
        <AdminModal sheet title="Kỹ năng" onClose={close}>
          {children(close)}
        </AdminModal>
      )}
    </>
  )
}

/** Điện thoại là một dòng có nút Zalo bên phải, màn rộng là thẻ đứng. */
function MemberCard({ member, search }: { member: DirectoryMember; search: string }) {
  const zalo = zaloLink(member.zaloPhone)
  return (
    <li className="flex items-center gap-3 py-3 sm:flex-col sm:gap-0 sm:rounded-[18px] sm:border-0 sm:bg-soft sm:p-4 sm:text-center">
      <PersonAvatar name={member.fullName} src={member.avatarUrl} size={92} className="max-sm:!h-[52px] max-sm:!w-[52px] max-sm:!text-[22px]" />
      <div className="min-w-0 flex-1 sm:mt-2.5 sm:w-full">
        <h2 className="text-[16.5px] font-extrabold leading-tight [overflow-wrap:anywhere] sm:font-display sm:text-[20px] sm:font-bold">
          <Link to={`/portal/members/${member.id}`} state={{ search }} className="tap hover:text-apc-blue hover:underline max-sm:flex max-sm:min-h-11 max-sm:items-center">
            {member.fullName}
          </Link>
        </h2>
        <p className="text-[15px] text-muted">{memberLine(member)}</p>
        {member.skills.length > 0 ? (
          <ul aria-label="Kỹ năng" className="mt-1.5 flex flex-wrap gap-[5px] sm:justify-center">
            {member.skills.slice(0, 3).map((name, index) => (
              <li key={name} className={`${TAG_BLUE} ${index === 2 ? 'max-sm:hidden' : ''}`}>
                {name}
              </li>
            ))}
          </ul>
        ) : (
          member.newSince && <p className="mt-1 text-[14.5px] text-muted">{joinedText(member.newSince)}</p>
        )}
      </div>
      {zalo ? (
        <a
          href={zalo}
          target="_blank"
          rel="noreferrer"
          aria-label={`Nhắn Zalo cho ${member.fullName}, mở tab mới`}
          className={buttonClass('outline', 'shrink-0 max-sm:!min-h-11 max-sm:!bg-apc-blue max-sm:!px-3.5 max-sm:!text-paper max-sm:!shadow-none sm:mt-3.5 sm:w-full')}
        >
          <Icon name="chat" className="text-[20px]" />
          <span>
            <span className="max-sm:hidden">Nhắn </span>Zalo
          </span>
        </a>
      ) : (
        <p className="shrink-0 text-muted max-sm:w-[88px] max-sm:text-right max-sm:text-[14px] max-sm:leading-snug sm:mt-3.5 sm:flex sm:min-h-11 sm:items-center sm:justify-center sm:gap-[7px] sm:text-[15px] sm:font-semibold">
          <span className="sm:hidden">Chưa chia sẻ Zalo</span>
          <Icon name="chat" className="text-[19px] max-sm:hidden" />
          <span className="max-sm:hidden">Bạn ấy chưa chia sẻ Zalo</span>
        </p>
      )}
    </li>
  )
}
