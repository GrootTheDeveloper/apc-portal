import { type ReactNode, useMemo, useState } from 'react'
import { Link, useLocation, useSearchParams } from 'react-router-dom'

import { AdminModal } from '../../../../components/AdminModal'
import { AdminPanel } from '../../../../components/AdminPanel'
import { AsyncState } from '../../../../components/AsyncState'
import { Button } from '../../../../components/Button'
import { buttonClass, pillClass } from '../../../../components/buttonClass'
import { CopyMessage } from '../../../../components/CopyMessage'
import { Icon } from '../../../../components/Icon'
import { ListHead } from '../../../../components/ListHead'
import { Pagination } from '../../../../components/Pagination'
import { PersonAvatar } from '../../../../components/PersonAvatar'
import { SearchField } from '../../../../components/SearchField'
import { YearSelect } from '../../../../components/YearSelect'
import { useApi } from '../../../../hooks/useApi'
import type { Page } from '../../../../lib/api'
import { parseSchoolYear } from '../../../../lib/clubYear'
import { shortName } from '../../accounts/accountTypes'
import { phoneText } from '../../../portal/members/types'
import { PeopleTabs } from '../PeopleTabs'
import { alumniLine, type Badge, type ContactRow, type GroupKey, GROUPS, guestBadge, type OpenRound, partnerHelp, partnerLine, reachBadge, shortDay, visitText } from './contactText'
import { InviteButton, ReachButton } from './ReachButton'

type ContactPage = Page<ContactRow> & { counts: Record<string, number>; openRound: OpenRound }

const FIRST = 20
const MOST = 100

const PARTNER_ICON = { SPEAKER: 'person', SCHOOL: 'school', OUTSIDE: 'handshake' } as const

const StateBadge = ({ badge: { text, className } }: { badge: Badge }) => <span className={`admin-badge ${className}`}>{text}</span>

function Who({ person, line, media }: { person: ContactRow; line: string; media?: ReactNode }) {
  return (
    <div className="flex items-center gap-3">
      {media ?? <PersonAvatar name={person.fullName} src={person.avatarUrl} size={40} />}
      <div className="min-w-0">
        <Link className="row-link" to={`/admin/members/contacts/${person.id}`}>
          {person.fullName}
        </Link>
        <p className="text-muted">{line}</p>
      </div>
    </div>
  )
}

function AlumniTable({ items }: { items: readonly ContactRow[] }) {
  return (
    <table className="admin-table contact-table">
      <thead>
        <tr>
          <th>Ai</th>
          <th className="max-md:hidden">Từng làm ở APC</th>
          <th className="max-lg:hidden">Hiện tại</th>
          <th className="max-sm:hidden">Liên hệ</th>
          <th>
            <span className="sr-only">Nhắn</span>
          </th>
        </tr>
      </thead>
      <tbody>
        {items.map((person) => (
          <tr key={person.id}>
            <td>
              <Who person={person} line={alumniLine(person)} />
              <div className="mt-1 pl-[52px] sm:hidden">
                <StateBadge badge={reachBadge(person)} />
              </div>
            </td>
            <td className="max-md:hidden">{person.pastRole ?? <span className="text-muted">Chưa ghi</span>}</td>
            <td className="max-lg:hidden">{person.currentJob ?? <span className="text-muted">Chưa ghi</span>}</td>
            <td className="max-sm:hidden">
              <StateBadge badge={reachBadge(person)} />
            </td>
            <td className="contact-action">
              <ReachButton person={person} />
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}

/** Cột cuối của khách: mời, xem đơn, hoặc vì sao chưa mời được. */
function GuestAction({ person, round, onInvited }: { person: ContactRow; round: OpenRound; onInvited: () => void }) {
  if (person.application) {
    return (
      <Link className={buttonClass('text')} to={`/admin/recruitment/${person.application.roundId}/applications/${person.application.id}`}>
        Xem đơn
      </Link>
    )
  }
  if (person.canInvite) return <InviteButton person={person} round={round} onInvited={onInvited} />
  if (!person.keepsContact && !person.doNotContact) return <span className="text-muted" title="Bạn ấy chưa đồng ý cho CLB giữ liên hệ nên tụi mình chưa mời được">Chưa hỏi giữ liên hệ</span>
  return null
}

function GuestTable({ items, round, onInvited }: { items: readonly ContactRow[]; round: OpenRound; onInvited: () => void }) {
  return (
    <table className="admin-table contact-table">
      <thead>
        <tr>
          <th>Ai</th>
          <th className="max-sm:hidden">Đã tới</th>
          <th className="max-lg:hidden">Số Zalo</th>
          <th className="max-sm:hidden">Trạng thái</th>
          <th>
            <span className="sr-only">Mời</span>
          </th>
        </tr>
      </thead>
      <tbody>
        {items.map((person) => (
          <tr key={person.id}>
            <td>
              <Who person={person} line={person.place ?? 'Chưa rõ trường'} />
              <div className="mt-1 flex flex-wrap items-center gap-x-2 pl-[52px] text-muted sm:hidden">
                <StateBadge badge={guestBadge(person)} />
                {person.visits} buổi
              </div>
            </td>
            <td className="whitespace-nowrap max-sm:hidden">
              <b className="block">{person.visits} buổi</b>
              {person.lastVisitAt && <span className="text-muted">gần nhất {shortDay(person.lastVisitAt)}</span>}
            </td>
            <td className="whitespace-nowrap font-bold max-lg:hidden">{person.phoneNumber ? phoneText(person.phoneNumber) : <span className="font-normal text-muted">{person.doNotContact ? 'Đã cất đi' : 'Chưa có'}</span>}</td>
            <td className="max-sm:hidden">
              <StateBadge badge={guestBadge(person)} />
            </td>
            <td className="contact-action">
              <GuestAction person={person} round={round} onInvited={onInvited} />
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}

function PartnerTable({ items }: { items: readonly ContactRow[] }) {
  return (
    <table className="admin-table contact-table">
      <thead>
        <tr>
          <th>Ai</th>
          <th className="max-sm:hidden">Hỗ trợ CLB</th>
          <th className="max-md:hidden">Buổi gần nhất</th>
          <th className="max-lg:hidden">Ai giữ liên lạc</th>
        </tr>
      </thead>
      <tbody>
        {items.map((person) => {
          const kind = person.partnerKind ?? 'SPEAKER'
          return (
            <tr key={person.id}>
              <td>
                <Who
                  person={person}
                  line={partnerLine(person)}
                  media={
                    <span aria-hidden className={`grid h-10 w-10 shrink-0 place-items-center rounded-[10px] ${kind === 'SPEAKER' ? 'bg-apc-blue-pale text-apc-blue-deep' : 'bg-apc-gold-pale text-[#6B4700]'}`}>
                      <Icon name={PARTNER_ICON[kind]} className="text-[22px]" />
                    </span>
                  }
                />
                <p className="pl-[52px] sm:hidden">{partnerHelp(person)}</p>
              </td>
              <td className="max-sm:hidden">{partnerHelp(person)}</td>
              <td className="max-md:hidden">{person.lastHelped ? `${person.lastHelped.title}, ${shortDay(person.lastHelped.startAt)}` : <span className="text-muted">Chưa ghi</span>}</td>
              <td className="text-muted max-lg:hidden">{person.keeper ? shortName(person.keeper.fullName) : 'Chưa có ai'}</td>
            </tr>
          )
        })}
      </tbody>
    </table>
  )
}

function footText(group: GroupKey, shown: number, total: number) {
  if (group === 'partners') return shown === total ? `${total} liên hệ` : `Đang hiện ${shown} trên ${total} liên hệ.`
  if (group === 'guests') return `Đang hiện ${shown} trên ${total} khách. Nếu khách chưa đồng ý cho giữ liên hệ, web sẽ tự xóa sau 12 tháng.`
  return `Đang hiện ${shown} trên ${total} người. Với những bạn chưa đồng ý giữ liên hệ, sau 12 tháng web sẽ xóa số Zalo và email.`
}

/** Người quanh CLB: cựu thành viên, khách quen, hoặc diễn giả và đối tác. Chỉ Ban Chủ nhiệm. */
export function ContactList({ group }: { group: GroupKey }) {
  const info = GROUPS.find(({ key }) => key === group)!
  const [searchParams, setSearchParams] = useSearchParams()
  // Tên, số Zalo đang tìm đi theo lịch sử của tab chứ không nằm trên URL.
  const q = (useLocation().state as { q?: string } | null)?.q ?? ''
  const wanted = searchParams.get('filter') ?? ''
  const filter = info.filters.some(({ key }) => key === wanted) ? wanted : ''
  const year = searchParams.has('year') ? parseSchoolYear(searchParams.get('year')) : undefined
  const page = Math.max(1, Number.parseInt(searchParams.get('page') ?? '1', 10) || 1)
  const [all, setAll] = useState(page > 1)
  const pageSize = all ? MOST : FIRST
  const [writing, setWriting] = useState(false)

  const options = useMemo(() => ({ method: 'POST' as const, body: { group, page, pageSize, ...(q && { q }), ...(filter && { filter }), ...(year !== undefined && { year }) } }), [group, page, pageSize, q, filter, year])
  const contacts = useApi<ContactPage>('/admin/contacts/search', options, { keepPrevious: true })
  const { items = [], total = 0, counts, openRound = null } = contacts.data ?? {}

  function update(changes: Record<string, string>, { search = q, replace = false } = {}) {
    const next = new URLSearchParams(searchParams)
    if (!('page' in changes)) next.delete('page')
    for (const [key, value] of Object.entries(changes)) {
      if (value) next.set(key, value)
      else next.delete(key)
    }
    setSearchParams(next, { replace, state: search ? { q: search } : null })
  }

  const filtered = !!q || !!filter || year !== undefined
  return (
    <main>
      <h1 className="sr-only">{info.tab}</h1>
      <ListHead
        tabs={<PeopleTabs />}
        extra={<YearSelect anyYear />}
        action={
          <Link to={`/admin/members/contacts/new?group=${group}`} className={buttonClass()}>
            <Icon name="person_add" className="text-[20px]" />
            {info.add}
          </Link>
        }
      >
        <SearchField label={info.search} value={q} onSearch={(value) => update({}, { search: value, replace: true })} />
        <div role="group" aria-label="Lọc nhanh" className="flex flex-wrap gap-2">
          {[{ key: '', label: 'Tất cả' }, ...info.filters].map(({ key, label }) => (
            <button key={key} type="button" className={pillClass(filter === key)} aria-pressed={filter === key} onClick={() => update({ filter: key })}>
              {label} {counts?.[key || 'all']}
            </button>
          ))}
        </div>
        {group === 'alumni' && (
          <Button variant="outline" className="sm:ml-auto" onClick={() => setWriting(true)}>
            <Icon name="content_copy" className="text-[20px]" />
            Chép tin mời về chơi
          </Button>
        )}
      </ListHead>
      {group === 'guests' && contacts.data && !openRound && <p className="admin-note admin-note-gold">Hiện chưa có đợt tuyển nào đang nhận đơn, nên tụi mình tạm khóa nút Mời nộp đơn.</p>}

      <AsyncState
        loading={contacts.loading}
        error={contacts.error}
        refreshing={contacts.refreshing}
        empty={items.length === 0}
        filtered={filtered}
        emptyText={q ? `Không thấy ai khớp “${q}”` : filtered ? 'Không có ai khớp bộ lọc' : info.empty}
        emptyNote={!filtered && group === 'guests' ? 'Khách tới từ hai buổi trở lên sẽ tự hiện ở đây, bạn cũng có thể thêm tay.' : undefined}
        emptyAction={
          filtered && (
            <Button variant="blue" onClick={() => setSearchParams({ group }, { state: null })}>
              Xem tất cả
            </Button>
          )
        }
        onRetry={contacts.reload}
      >
        <AdminPanel>
          <div className="admin-scroll">
            {group === 'alumni' ? <AlumniTable items={items} /> : group === 'guests' ? <GuestTable items={items} round={openRound} onInvited={contacts.reload} /> : <PartnerTable items={items} />}
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#d5dde8] px-3.5 py-2.5 text-muted">
            <p className="min-w-0 flex-1">{footText(group, items.length, total)}</p>
            {!all && total > items.length && (
              <Button variant="text" onClick={() => setAll(true)}>
                <Icon name="expand_more" className="text-[20px]" />
                Xem tất cả
              </Button>
            )}
          </div>
          {all && total > pageSize && (
            <div className="admin-body">
              <Pagination currentPage={page} totalPages={Math.ceil(total / pageSize)} onPageChange={(next) => update({ page: String(next) })} />
            </div>
          )}
        </AdminPanel>
      </AsyncState>

      {writing && (
        <AdminModal narrow title="Chép tin mời về chơi" onClose={() => setWriting(false)}>
          <CopyMessage text={visitText()} />
        </AdminModal>
      )}
    </main>
  )
}
